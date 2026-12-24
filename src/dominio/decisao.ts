import type { VersaoVerificada } from "./resultado.ts";

export type Veredito = "aprovado" | "reprovado" | "bloqueado" | "nao_executado";
export type Decisao = { veredito: Veredito; motivo: string };

type Leitura = { situacao: "passou" | "falhou" | "inconclusivo"; motivo: string };

/** Só conclui algo quando todos os testes esperados rodaram e as falhas são conferências do cenário. */
function ler(versao: VersaoVerificada): Leitura {
  if (versao.execucao !== "rodou") return { situacao: "inconclusivo", motivo: versao.detalhe || "a execução não terminou" };
  if (versao.esperados.length === 0) return { situacao: "inconclusivo", motivo: "nenhum teste esperado foi declarado" };

  const falhas: string[] = [];
  for (const nome of versao.esperados) {
    const achados = versao.testes.filter(teste => teste.nome === nome);
    if (achados.length !== 1) return { situacao: "inconclusivo", motivo: `o teste "${nome}" não rodou exatamente uma vez` };
    const teste = achados[0]!;
    if (teste.estado === "passou") continue;
    if (!teste.assercao) return { situacao: "inconclusivo", motivo: `o teste "${nome}" parou por um erro que não é do cenário: ${teste.motivo}` };
    falhas.push(`${nome}: ${teste.motivo}`);
  }
  return falhas.length > 0 ? { situacao: "falhou", motivo: falhas.join("; ") } : { situacao: "passou", motivo: "" };
}

/**
 * A base é o controle: se o cenário não passa no código que já existe, ele não prova nada sobre o PR.
 */
export function decidir(base: VersaoVerificada, pr: VersaoVerificada): Decisao {
  if (base.execucao === "sem_cenario") return { veredito: "nao_executado", motivo: "O projeto não declarou um cenário para este risco." };

  const leituraBase = ler(base);
  if (leituraBase.situacao === "inconclusivo") return { veredito: "bloqueado", motivo: `Versão base: ${leituraBase.motivo}` };
  if (leituraBase.situacao === "falhou") return { veredito: "bloqueado", motivo: `O cenário já falha na versão base: ${leituraBase.motivo}` };

  const leituraPr = ler(pr);
  if (leituraPr.situacao === "inconclusivo") return { veredito: "bloqueado", motivo: `Versão do PR: ${leituraPr.motivo}` };
  if (leituraPr.situacao === "falhou") return { veredito: "reprovado", motivo: leituraPr.motivo };
  return { veredito: "aprovado", motivo: "O cenário passou na versão base e na versão do PR." };
}
