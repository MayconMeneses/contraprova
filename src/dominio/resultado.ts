import { z } from "zod";

/** Contrato entre a execução no GitHub Actions e a API. Tudo que chega aqui é dado não confiável. */
export const RISCO = "cobranca_duplicada";

const teste = z.object({
  nome: z.string().max(300),
  estado: z.enum(["passou", "falhou"]),
  /** Verdadeiro só quando a falha veio de uma conferência do cenário, e não de um erro qualquer. */
  assercao: z.boolean(),
  motivo: z.string().max(500),
});

export const versaoVerificada = z.object({
  /** `sem_cenario`: o projeto não declarou o cenário. `quebrou`: não deu para rodar. */
  execucao: z.enum(["rodou", "quebrou", "sem_cenario"]),
  detalhe: z.string().max(500),
  esperados: z.array(z.string().max(300)).max(50),
  testes: z.array(teste).max(200),
});

export const resultadoEnviado = z.strictObject({
  analise_id: z.uuid(),
  risco: z.literal(RISCO),
  base: versaoVerificada,
  pr: versaoVerificada,
});

export type VersaoVerificada = z.infer<typeof versaoVerificada>;
export type ResultadoEnviado = z.infer<typeof resultadoEnviado>;
