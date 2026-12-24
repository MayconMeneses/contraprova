import type { VersaoVerificada } from "../src/dominio/resultado.ts";

type RelatorioVitest = { testResults?: { assertionResults?: { title: string; status: string; failureMessages?: string[] }[] }[] };

/** Traduz o relatório do Vitest. Teste pulado não entra: a decisão nota a ausência e bloqueia. */
export function lerRelatorio(relatorio: RelatorioVitest, esperados: string[]): VersaoVerificada {
  const todos = (relatorio.testResults ?? []).flatMap(arquivo => arquivo.assertionResults ?? []);
  return {
    execucao: "rodou",
    detalhe: "",
    esperados,
    testes: todos.filter(teste => teste.status === "passed" || teste.status === "failed").map(teste => {
      const mensagem = teste.failureMessages?.[0] ?? "";
      return {
        nome: teste.title.slice(0, 300),
        estado: teste.status === "passed" ? "passou" as const : "falhou" as const,
        assercao: mensagem.startsWith("AssertionError"),
        motivo: (mensagem.split("\n")[0] ?? "").slice(0, 500),
      };
    }),
  };
}
