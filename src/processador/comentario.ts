import type { Analise } from "../banco/analises.ts";
import type { Veredito } from "../dominio/decisao.ts";

const TITULO: Record<Veredito, string> = {
  aprovado: "✅ Aprovado", reprovado: "❌ Reprovado", bloqueado: "⚠️ Bloqueado", nao_executado: "➖ Não executado",
};

/** O motivo pode conter texto vindo do PR: entra em bloco de código, sem poder fechar o bloco nem marcar pessoas. */
const comoDado = (texto: string) => texto.replaceAll("`", "'").slice(0, 1500);

export function montarComentario(analise: Analise, verificador: string): string {
  return [
    "## Contraprova",
    "",
    `**Cobrança duplicada: ${TITULO[analise.veredito!]}**`,
    "",
    "```text",
    comoDado(analise.motivo ?? ""),
    "```",
    "",
    `Versão analisada: ${analise.head_sha}`,
    `[Ver a execução](https://github.com/${verificador}/actions/runs/${analise.execucao_id})`,
    "",
    "_Bloqueado e não executado não contam como aprovado. A decisão de mesclar é sempre de uma pessoa._",
  ].join("\n");
}
