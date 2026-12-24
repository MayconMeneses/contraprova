/** Aponta os avisos do aplicativo para o endereço informado. Uso: pnpm apontar https://endereco */
import { readFileSync } from "node:fs";
import { assinarComoApp } from "../src/github/chave.ts";

const endereco = new URL("/avisos/github", process.argv[2]);
if (endereco.protocol !== "https:") throw new Error("o endereço precisa ser https");
const resposta = await fetch("https://api.github.com/app/hook/config", {
  method: "PATCH",
  headers: {
    authorization: `Bearer ${await assinarComoApp(process.env.GITHUB_APP_ID!, readFileSync(process.env.GITHUB_APP_CHAVE!, "utf8"))}`,
    accept: "application/vnd.github+json", "user-agent": "contraprova",
  },
  body: JSON.stringify({ url: endereco.href, content_type: "json" }),
});
console.log(resposta.status, endereco.href);
if (!resposta.ok) process.exit(1);
