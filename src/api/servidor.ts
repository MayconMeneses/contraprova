import Fastify, { type FastifyInstance } from "fastify";
import type { JWTVerifyGetKey } from "jose";
import { guardarDecisao, registrarAviso } from "../banco/analises.ts";
import type { Banco } from "../banco/conexao.ts";
import type { ConfigApi } from "../config.ts";
import { decidir } from "../dominio/decisao.ts";
import { resultadoEnviado } from "../dominio/resultado.ts";
import { assinaturaValida } from "../github/assinatura.ts";
import { conferirIdentidade } from "../github/identidade.ts";
import { lerAviso } from "./avisos.ts";

type Dependencias = { banco: Banco; config: ConfigApi; chaves: JWTVerifyGetKey; registro?: boolean };

function lerJson(corpo: Buffer): unknown {
  try { return JSON.parse(corpo.toString("utf8")); } catch { return undefined; }
}

export function criarServidor({ banco, config, chaves, registro = false }: Dependencias): FastifyInstance {
  const app = Fastify({ logger: registro, bodyLimit: 5 * 1024 * 1024 });
  // A assinatura vale para os bytes originais, então o corpo chega cru e só é lido depois de conferido.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_pedido, corpo, pronto) => pronto(null, corpo));

  app.get("/saude", async (_pedido, resposta) => {
    try { await banco.query("SELECT 1"); return { estado: "ok" }; } catch { return resposta.code(503).send({ estado: "sem banco" }); }
  });

  app.post("/avisos/github", async (pedido, resposta) => {
    const corpo = pedido.body;
    const { "x-hub-signature-256": assinatura, "x-github-delivery": entrega, "x-github-event": evento } = pedido.headers;
    if (!Buffer.isBuffer(corpo) || !assinaturaValida(corpo, assinatura as string | undefined, config.GITHUB_WEBHOOK_SECRET)) {
      return resposta.code(401).send({ erro: "assinatura inválida" });
    }
    if (typeof entrega !== "string" || typeof evento !== "string") return resposta.code(400).send({ erro: "cabeçalhos ausentes" });
    const versao = lerAviso(evento, lerJson(corpo), config.REPOS_PERMITIDOS);
    return resposta.code(202).send({ aviso: await registrarAviso(banco, { id: entrega, evento }, versao) });
  });

  app.post("/resultados", { bodyLimit: 512 * 1024 }, async (pedido, resposta) => {
    const token = /^Bearer (\S+)$/.exec(pedido.headers.authorization ?? "")?.[1];
    let execucao: string;
    try {
      execucao = await conferirIdentidade(token ?? "", chaves, {
        destinatario: config.OIDC_DESTINATARIO, repositorioId: config.VERIFICADOR_REPO_ID, fluxo: config.VERIFICADOR_FLUXO,
      });
    } catch (erro) {
      pedido.log.warn({ motivo: (erro as Error).message }, "identidade recusada");
      return resposta.code(401).send({ erro: "identidade recusada" });
    }
    const lido = resultadoEnviado.safeParse(Buffer.isBuffer(pedido.body) ? lerJson(pedido.body) : undefined);
    if (!lido.success) return resposta.code(400).send({ erro: "resultado fora do formato" });
    const estado = await guardarDecisao(banco, lido.data, execucao, decidir(lido.data.base, lido.data.pr));
    return resposta.code(estado === "recusado" ? 403 : 200).send({ resultado: estado });
  });

  return app;
}
