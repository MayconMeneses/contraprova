import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const caminho = z.string().min(1).refine(valor => !path.isAbsolute(valor) && !valor.split(/[\\/]/).includes(".."), "caminho fora do projeto");

const cenario = z.strictObject({
  pasta: caminho.default("."),
  preparar: z.array(z.string().min(1)).default([]),
  cenario: caminho,
  destino: caminho,
  esperados: z.array(z.string().min(1).max(300)).min(1).max(50),
});
const arquivo = z.object({ versao: z.literal(1), cobranca_duplicada: cenario.optional() });

export type Cenario = z.infer<typeof cenario>;

/** Lê o cenário declarado pelo projeto. Sem arquivo ou sem o risco, devolve null; arquivo errado lança. */
export function lerCenario(raiz: string): Cenario | null {
  let texto: string;
  try {
    texto = readFileSync(path.join(raiz, "contraprova.yml"), "utf8");
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw erro;
  }
  return arquivo.parse(parse(texto)).cobranca_duplicada ?? null;
}
