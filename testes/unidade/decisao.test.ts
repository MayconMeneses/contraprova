import { describe, expect, it } from "vitest";
import { decidir } from "../../src/dominio/decisao.ts";
import type { VersaoVerificada } from "../../src/dominio/resultado.ts";

const passou: VersaoVerificada = {
  execucao: "rodou", detalhe: "", esperados: ["grava uma vez"],
  testes: [{ nome: "grava uma vez", estado: "passou", assercao: false, motivo: "" }],
};
const falhou: VersaoVerificada = { ...passou, testes: [{ nome: "grava uma vez", estado: "falhou", assercao: true, motivo: "esperava 1, veio 2" }] };
const quebrou: VersaoVerificada = { execucao: "quebrou", detalhe: "banco fora do ar", esperados: [], testes: [] };

describe("decidir", () => {
  it("aprova quando base e PR passam", () => expect(decidir(passou, passou).veredito).toBe("aprovado"));
  it("reprova quando só o PR falha na conferência, com a prova no motivo", () => {
    const decisao = decidir(passou, falhou);
    expect(decisao.veredito).toBe("reprovado");
    expect(decisao.motivo).toContain("esperava 1, veio 2");
  });
  it.each([
    ["a base já falha", falhou, falhou],
    ["a base quebra", quebrou, passou],
    ["o PR quebra", passou, quebrou],
    ["nenhum teste rodou no PR", passou, { ...passou, testes: [] }],
    ["o teste esperado sumiu do PR", passou, { ...passou, testes: [{ ...passou.testes[0]!, nome: "outro" }] }],
    ["a falha do PR não é do cenário", passou, { ...falhou, testes: [{ ...falhou.testes[0]!, assercao: false }] }],
    ["nenhum teste esperado foi declarado", { ...passou, esperados: [] }, passou],
  ] as [string, VersaoVerificada, VersaoVerificada][])("bloqueia quando %s", (_nome, base, pr) => {
    expect(decidir(base, pr).veredito).toBe("bloqueado");
  });
  it("não executa quando a base não declara cenário, mesmo que o PR passe", () => {
    expect(decidir({ ...quebrou, execucao: "sem_cenario" }, passou).veredito).toBe("nao_executado");
  });
});
