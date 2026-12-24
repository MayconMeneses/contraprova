import { abrirBanco } from "../banco/conexao.ts";
import { lerConfigApi } from "../config.ts";
import { chavesDoGithub } from "../github/identidade.ts";
import { criarServidor } from "./servidor.ts";

const config = lerConfigApi();
const banco = abrirBanco(config.DATABASE_URL);
const app = criarServidor({ banco, config, chaves: chavesDoGithub(), registro: true });
await app.listen({ port: config.PORTA, host: "127.0.0.1" });

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.once(sinal, async () => { await app.close(); await banco.end(); process.exit(0); });
}
