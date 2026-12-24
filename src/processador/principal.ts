import { setTimeout as esperar } from "node:timers/promises";
import { abrirBanco } from "../banco/conexao.ts";
import { publicarPendentes } from "../banco/saida.ts";
import { lerConfigProcessador } from "../config.ts";
import { abrirFila } from "../fila.ts";
import { criarGithub } from "../github/cliente.ts";
import { criarTratador } from "./tratar.ts";

const config = lerConfigProcessador();
const banco = abrirBanco(config.DATABASE_URL);
const fila = await abrirFila(config.RABBITMQ_URL);
const github = criarGithub({
  appId: config.GITHUB_APP_ID, chave: config.GITHUB_APP_CHAVE,
  verificador: config.VERIFICADOR_REPO, arquivo: config.VERIFICADOR_ARQUIVO, ref: config.VERIFICADOR_REF, api: config.API_PUBLICA,
});
const avisar = (onde: string) => (erro: unknown) => console.error(onde, (erro as Error).message);

await fila.consumir(criarTratador({ banco, github, verificador: config.VERIFICADOR_REPO }), avisar("mensagem falhou:"));
console.log("processador pronto");

let rodando = true;
for (const sinal of ["SIGINT", "SIGTERM"] as const) process.once(sinal, () => { rodando = false; });
while (rodando) {
  await publicarPendentes(banco, fila.publicar).catch(avisar("publicação falhou:"));
  await esperar(1000);
}
await fila.fechar();
await banco.end();
