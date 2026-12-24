/** Envia os dois resultados com o token temporário do GitHub. Não executa nada do projeto analisado. */
import { readFileSync } from "node:fs";
import path from "node:path";

const { ANALISE_ID, CONTRAPROVA_API, OIDC_DESTINATARIO, ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN } = process.env;
const pasta = process.argv[2] ?? "resultados";
if (!CONTRAPROVA_API?.startsWith("https://")) throw new Error("CONTRAPROVA_API precisa ser https");

function ler(versao: string): unknown {
  try {
    return JSON.parse(readFileSync(path.join(pasta, `resultado-${versao}`, "resultado.json"), "utf8"));
  } catch {
    return { execucao: "quebrou", detalhe: "a execução não deixou resultado", esperados: [], testes: [] };
  }
}

const pedido = await fetch(`${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent(OIDC_DESTINATARIO!)}`, {
  headers: { authorization: `Bearer ${ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
});
if (!pedido.ok) throw new Error(`token recusado: ${pedido.status}`);
const { value: token } = await pedido.json() as { value: string };

const resposta = await fetch(new URL("/resultados", CONTRAPROVA_API), {
  method: "POST",
  redirect: "error",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({ analise_id: ANALISE_ID, risco: "cobranca_duplicada", base: ler("base"), pr: ler("pr") }),
  signal: AbortSignal.timeout(20_000),
});
console.log(resposta.status, await resposta.text());
if (!resposta.ok) process.exit(1);
