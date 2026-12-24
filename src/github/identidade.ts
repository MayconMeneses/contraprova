import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export const EMISSOR = "https://token.actions.githubusercontent.com";
export const chavesDoGithub = (): JWTVerifyGetKey => createRemoteJWKSet(new URL(`${EMISSOR}/.well-known/jwks`));

export type Esperado = { destinatario: string; repositorioId: string; fluxo: string };

/** Devolve o número da execução que assinou o token, ou lança se a identidade não for a esperada. */
export async function conferirIdentidade(token: string, chaves: JWTVerifyGetKey, esperado: Esperado): Promise<string> {
  const { payload } = await jwtVerify(token, chaves, {
    issuer: EMISSOR, audience: esperado.destinatario, algorithms: ["RS256"], requiredClaims: ["exp", "run_id"],
  });
  if (payload.repository_id !== esperado.repositorioId) throw new Error("repositório inesperado");
  if (payload.job_workflow_ref !== esperado.fluxo || payload.workflow_ref !== esperado.fluxo) throw new Error("fluxo inesperado");
  if (payload.event_name !== "workflow_dispatch") throw new Error("evento inesperado");
  return String(payload.run_id);
}
