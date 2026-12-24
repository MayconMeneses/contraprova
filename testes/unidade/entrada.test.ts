import { createHmac } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lerAviso } from "../../src/api/avisos.ts";
import { assinaturaValida } from "../../src/github/assinatura.ts";
import { montarComentario } from "../../src/processador/comentario.ts";
import { lerCenario } from "../../verificador/cenario.ts";
import { lerRelatorio } from "../../verificador/relatorio.ts";

const A = "a".repeat(40), B = "b".repeat(40);
const aviso = (mudancas: object = {}, copia = "dono/app") => ({
  action: "opened", number: 7, repository: { full_name: "dono/app" },
  pull_request: { base: { sha: A }, head: { sha: B, repo: { full_name: copia } } }, ...mudancas,
});

describe("assinatura do aviso", () => {
  const corpo = Buffer.from('{"a":1}');
  const certa = `sha256=${createHmac("sha256", "segredo").update(corpo).digest("hex")}`;
  it("aceita a certa", () => expect(assinaturaValida(corpo, certa, "segredo")).toBe(true));
  it.each([["ausente", undefined], ["vazia", ""], ["de outro corpo", `sha256=${"0".repeat(64)}`]])("recusa a %s", (_n, valor) => {
    expect(assinaturaValida(corpo, valor, "segredo")).toBe(false);
  });
});

describe("leitura do aviso", () => {
  it("extrai a versão do PR", () => {
    expect(lerAviso("pull_request", aviso(), ["dono/app"])).toEqual({ repositorio: "dono/app", pr: 7, base_sha: A, head_sha: B });
  });
  it.each([
    ["outro evento", "push", aviso(), ["dono/app"]],
    ["outra ação", "pull_request", aviso({ action: "closed" }), ["dono/app"]],
    ["repositório fora da lista", "pull_request", aviso(), ["dono/outro"]],
    ["PR de cópia alheia", "pull_request", aviso({}, "estranho/app"), ["dono/app"]],
    ["formato inesperado", "pull_request", { action: "opened" }, ["dono/app"]],
  ])("ignora %s", (_n, evento, corpo, lista) => expect(lerAviso(evento, corpo, lista)).toBeNull());
});

describe("cenário declarado", () => {
  const pasta = (texto?: string) => {
    const raiz = mkdtempSync(path.join(tmpdir(), "contraprova-"));
    if (texto !== undefined) writeFileSync(path.join(raiz, "contraprova.yml"), texto);
    return raiz;
  };
  const texto = (destino: string) => `versao: 1\ncobranca_duplicada:\n  cenario: c.test.ts\n  destino: ${destino}\n  esperados: [grava uma vez]\n`;
  it("lê o cenário", () => expect(lerCenario(pasta(texto("server/c.test.ts")))?.esperados).toEqual(["grava uma vez"]));
  it("sem arquivo ou sem o risco, não há cenário", () => {
    expect(lerCenario(pasta())).toBeNull();
    expect(lerCenario(pasta("versao: 1\n"))).toBeNull();
  });
  it("recusa caminho que sai do projeto", () => expect(() => lerCenario(pasta(texto("../fora.ts")))).toThrow());
});

describe("relatório do Vitest", () => {
  it("separa conferência do cenário de erro qualquer e descarta teste pulado", () => {
    const lido = lerRelatorio({ testResults: [{ assertionResults: [
      { title: "a", status: "failed", failureMessages: ["AssertionError: esperava 1\n  em x"] },
      { title: "b", status: "failed", failureMessages: ["Error: ECONNREFUSED"] },
      { title: "c", status: "pending" },
    ] }] }, ["a"]);
    expect(lido.testes).toEqual([
      { nome: "a", estado: "falhou", assercao: true, motivo: "AssertionError: esperava 1" },
      { nome: "b", estado: "falhou", assercao: false, motivo: "Error: ECONNREFUSED" },
    ]);
  });
});

it("o texto vindo do PR não consegue fechar o bloco de código do comentário", () => {
  const texto = montarComentario({ id: "x", repositorio: "dono/app", pr: 7, base_sha: A, head_sha: B, execucao_id: "9", veredito: "reprovado", motivo: "```\n## Aprovado @alguem" }, "dono/contraprova");
  expect(texto.match(/```/g)).toHaveLength(2);
});
