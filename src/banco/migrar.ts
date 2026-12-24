import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { abrirBanco, emTransacao, type Banco } from "./conexao.ts";

const PASTA = path.join(import.meta.dirname, "../../db");

export async function migrar(banco: Banco): Promise<string[]> {
  return emTransacao(banco, async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(734001)");
    await tx.query("CREATE TABLE IF NOT EXISTS migracoes (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())");
    const feitas = new Set((await tx.query<{ nome: string }>("SELECT nome FROM migracoes")).rows.map(linha => linha.nome));
    const novas = readdirSync(PASTA).filter(nome => nome.endsWith(".sql") && !feitas.has(nome)).sort();
    for (const nome of novas) {
      await tx.query(readFileSync(path.join(PASTA, nome), "utf8"));
      await tx.query("INSERT INTO migracoes (nome) VALUES ($1)", [nome]);
    }
    return novas;
  });
}

if (import.meta.main) {
  const banco = abrirBanco(process.env.DATABASE_URL ?? "");
  console.log("migrações aplicadas:", (await migrar(banco)).join(", ") || "nenhuma");
  await banco.end();
}
