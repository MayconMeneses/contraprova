import { createHmac, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { criarServidor } from "../../src/api/servidor.ts";
import { abrirBanco, type Banco } from "../../src/banco/conexao.ts";
import { migrar } from "../../src/banco/migrar.ts";
import { publicarPendentes } from "../../src/banco/saida.ts";
import { abrirFila, type Fila } from "../../src/fila.ts";
import { EMISSOR } from "../../src/github/identidade.ts";
import type { Github } from "../../src/github/cliente.ts";
import { criarTratador } from "../../src/processador/tratar.ts";

// PostgreSQL e RabbitMQ são reais; só o GitHub é falso. Sem eles o teste falha, não é pulado.
const SEGREDO = "segredo-de-teste-com-tamanho";
const FLUXO = "dono/contraprova/.github/workflows/verificar.yml@refs/heads/main";
const config = {
  DATABASE_URL: process.env.DATABASE_URL ?? "", PORTA: 0, GITHUB_WEBHOOK_SECRET: SEGREDO, REPOS_PERMITIDOS: ["dono/app"],
  VERIFICADOR_REPO_ID: "42", VERIFICADOR_FLUXO: FLUXO, OIDC_DESTINATARIO: "contraprova",
};
const sha = (letra: string) => letra.repeat(40);
const passou = { execucao: "rodou", detalhe: "", esperados: ["t"], testes: [{ nome: "t", estado: "passou", assercao: false, motivo: "" }] };
const falhou = { ...passou, testes: [{ nome: "t", estado: "falhou", assercao: true, motivo: "AssertionError: gravou 2 vezes" }] };

let banco: Banco, fila: Fila, app: FastifyInstance, chave: CryptoKey, execucao = 1000;
const disparos: Record<string, string>[] = [];
const github = {
  disparar: vi.fn(async (entradas: Record<string, string>) => { disparos.push(entradas); return ++execucao; }),
  criarComentario: vi.fn(async (_repositorio: string, _pr: number, _texto: string) => 555),
  atualizarComentario: vi.fn(async (_repositorio: string, _comentario: number, _texto: string) => {}),
} satisfies Github;

beforeAll(async () => {
  banco = abrirBanco(config.DATABASE_URL);
  await migrar(banco);
  fila = await abrirFila(process.env.RABBITMQ_URL ?? "", `teste.${randomUUID()}`);
  await fila.consumir(criarTratador({ banco, github, verificador: "dono/contraprova" }), erro => console.error(erro));
  const par = await generateKeyPair("RS256");
  chave = par.privateKey;
  const chaves = createLocalJWKSet({ keys: [{ ...(await exportJWK(par.publicKey)), kid: "k", alg: "RS256" }] });
  app = criarServidor({ banco, config, chaves });
});
afterAll(async () => { await app?.close(); await fila?.fechar(); await banco?.end(); });
beforeEach(async () => {
  await banco.query("TRUNCATE entregas, analises, mensagens_saida, comentarios");
  disparos.length = 0;
  vi.clearAllMocks();
});

const avisar = (head: string, entrega: string = randomUUID(), segredo = SEGREDO) => {
  const corpo = JSON.stringify({
    action: "synchronize", number: 7, repository: { full_name: "dono/app" },
    pull_request: { base: { sha: sha("a") }, head: { sha: head, repo: { full_name: "dono/app" } } },
  });
  return app.inject({ method: "POST", url: "/avisos/github", payload: corpo, headers: {
    "content-type": "application/json", "x-github-event": "pull_request", "x-github-delivery": entrega,
    "x-hub-signature-256": `sha256=${createHmac("sha256", segredo).update(corpo).digest("hex")}`,
  } });
};
const token = (mudancas: Record<string, unknown> = {}, destinatario = "contraprova") =>
  new SignJWT({ repository_id: "42", job_workflow_ref: FLUXO, workflow_ref: FLUXO, event_name: "workflow_dispatch", run_id: String(execucao), ...mudancas })
    .setProtectedHeader({ alg: "RS256", kid: "k" }).setIssuer(EMISSOR).setAudience(destinatario).setExpirationTime("5m").sign(chave);
const enviar = async (pr: object, jwt?: string) => app.inject({
  method: "POST", url: "/resultados", headers: { authorization: `Bearer ${jwt ?? (await token())}`, "content-type": "application/json" },
  payload: { analise_id: disparos.at(-1)!.analise_id, risco: "cobranca_duplicada", base: passou, pr },
});
const publicar = () => publicarPendentes(banco, fila.publicar);
const ateDisparar = async (vezes = 1) => {
  await publicar();
  await vi.waitFor(async () => {
    const { rows } = await banco.query("SELECT count(*)::int AS n FROM analises WHERE execucao_id IS NOT NULL");
    expect(rows[0].n).toBe(vezes);
  });
};

describe("do aviso ao comentário", () => {
  it.each([["reprovado", falhou, "❌ Reprovado"], ["aprovado", passou, "✅ Aprovado"]])("PR %s", async (veredito, pr, titulo) => {
    expect((await avisar(sha("b"))).json()).toEqual({ aviso: "nova" });
    await ateDisparar();
    expect(disparos[0]).toMatchObject({ repositorio: "dono/app", base_sha: sha("a"), head_sha: sha("b") });
    expect((await enviar(pr)).json()).toEqual({ resultado: "gravado" });
    await publicar();
    await vi.waitFor(() => expect(github.criarComentario).toHaveBeenCalledOnce());
    expect(github.criarComentario.mock.calls[0]![2]).toContain(titulo);
    expect((await banco.query("SELECT veredito FROM analises")).rows).toEqual([{ veredito }]);
  });

  it("aviso repetido, em sequência e ao mesmo tempo, gera uma análise só", async () => {
    const entrega = randomUUID();
    await Promise.all([avisar(sha("b"), entrega), avisar(sha("b"), entrega), avisar(sha("b"))]);
    await avisar(sha("b"), entrega);
    expect((await banco.query("SELECT 1 FROM analises")).rowCount).toBe(1);
    await ateDisparar();
    expect(await publicar()).toBe(0);
    expect(github.disparar).toHaveBeenCalledOnce();
  });

  it("versão nova atualiza o mesmo comentário e a antiga não sobrescreve", async () => {
    await avisar(sha("b"));
    await ateDisparar();
    await enviar(falhou);
    await publicar();
    await vi.waitFor(async () => expect((await banco.query("SELECT comentario_id FROM comentarios")).rows).toEqual([{ comentario_id: "555" }]));

    await avisar(sha("c"));
    await ateDisparar(2);
    const doC = await token();
    const analiseC = disparos.at(-1)!;
    await avisar(sha("d"));
    await ateDisparar(3);
    // O resultado de C chega depois de D existir.
    disparos.push(analiseC);
    expect((await enviar(falhou, doC)).json()).toEqual({ resultado: "gravado" });
    disparos.pop();
    await enviar(passou);
    await publicar();
    await vi.waitFor(() => expect(github.atualizarComentario).toHaveBeenCalled());
    expect(github.atualizarComentario).toHaveBeenCalledOnce();
    expect(github.atualizarComentario.mock.calls[0]).toEqual(["dono/app", 555, expect.stringContaining(sha("d"))]);
    expect(github.criarComentario).toHaveBeenCalledOnce();
  });
});

describe("quem pode falar com a API", () => {
  it("recusa aviso com assinatura errada sem gravar nada", async () => {
    expect((await avisar(sha("b"), randomUUID(), "outro-segredo")).statusCode).toBe(401);
    expect((await banco.query("SELECT 1 FROM entregas")).rowCount).toBe(0);
  });

  it("recusa identidade errada, execução de outra análise e resultado repetido", async () => {
    await avisar(sha("b"));
    await ateDisparar();
    const outro = FLUXO.replace("verificar", "outro");
    const recusados = [
      await token({ repository_id: "43" }), await token({ job_workflow_ref: outro }), await token({ workflow_ref: outro }),
      await token({ event_name: "pull_request" }), await token({}, "outro"), "lixo",
    ];
    for (const jwt of recusados) expect((await enviar(passou, jwt)).statusCode).toBe(401);
    expect((await enviar(passou, await token({ run_id: "1" }))).statusCode).toBe(403);
    expect((await enviar({ inventado: true })).statusCode).toBe(400);
    expect((await banco.query("SELECT veredito FROM analises")).rows).toEqual([{ veredito: null }]);

    expect((await enviar(falhou)).json()).toEqual({ resultado: "gravado" });
    expect((await enviar(passou)).json()).toEqual({ resultado: "repetido" });
    expect((await banco.query("SELECT veredito FROM analises")).rows).toEqual([{ veredito: "reprovado" }]);
  });
});
