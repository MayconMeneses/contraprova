import { z } from "zod";
import type { VersaoDoPr } from "../banco/analises.ts";

const sha = z.string().regex(/^[0-9a-f]{40}$/);
const avisoDePr = z.object({
  action: z.string(),
  number: z.number().int().positive(),
  repository: z.object({ full_name: z.string() }),
  pull_request: z.object({
    base: z.object({ sha }),
    head: z.object({ sha, repo: z.object({ full_name: z.string() }).nullable() }),
  }),
});
const ACOES = new Set(["opened", "synchronize", "reopened"]);

/** Devolve a versão a analisar, ou null quando o aviso não pede análise. */
export function lerAviso(evento: string, corpo: unknown, permitidos: string[]): VersaoDoPr | null {
  if (evento !== "pull_request") return null;
  const lido = avisoDePr.safeParse(corpo);
  if (!lido.success) return null;
  const { action, number, repository, pull_request: pr } = lido.data;
  if (!ACOES.has(action) || !permitidos.includes(repository.full_name)) return null;
  // PR vindo de cópia de outra pessoa fica fora: a primeira versão só atende autores confiáveis.
  if (pr.head.repo?.full_name !== repository.full_name) return null;
  return { repositorio: repository.full_name, pr: number, base_sha: pr.base.sha, head_sha: pr.head.sha };
}
