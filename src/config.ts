import { readFileSync } from "node:fs";
import { z } from "zod";

const repositorio = z.string().regex(/^[\w.-]+\/[\w.-]+$/);

const comum = z.object({ DATABASE_URL: z.url() });

const api = comum.extend({
  PORTA: z.coerce.number().int().default(3400),
  GITHUB_WEBHOOK_SECRET: z.string().min(20),
  REPOS_PERMITIDOS: z.string().transform(texto => texto.split(",").map(item => item.trim())).pipe(z.array(repositorio).min(1)),
  VERIFICADOR_REPO_ID: z.string().regex(/^\d+$/),
  /** Fluxo completo com a ref, como dono/repo/.github/workflows/verificar.yml@refs/heads/main. */
  VERIFICADOR_FLUXO: z.string().regex(/^[\w.-]+\/[\w.-]+\/\.github\/workflows\/[\w.-]+@refs\/.+$/),
  OIDC_DESTINATARIO: z.string().min(1),
});

const processador = comum.extend({
  RABBITMQ_URL: z.url(),
  GITHUB_APP_ID: z.string().regex(/^\d+$/),
  GITHUB_APP_CHAVE: z.string().transform(caminho => readFileSync(caminho, "utf8")),
  VERIFICADOR_REPO: repositorio,
  /** Endereço pelo qual o GitHub Actions devolve o resultado. */
  API_PUBLICA: z.url({ protocol: /^https$/ }),
  VERIFICADOR_ARQUIVO: z.string().default("verificar.yml"),
  VERIFICADOR_REF: z.string().default("main"),
});

export type ConfigApi = z.infer<typeof api>;
export type ConfigProcessador = z.infer<typeof processador>;
export const lerConfigApi = (ambiente = process.env): ConfigApi => api.parse(ambiente);
export const lerConfigProcessador = (ambiente = process.env): ConfigProcessador => processador.parse(ambiente);
