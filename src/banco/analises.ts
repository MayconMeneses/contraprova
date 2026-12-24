import type { Decisao } from "../dominio/decisao.ts";
import { RISCO, type ResultadoEnviado } from "../dominio/resultado.ts";
import { emTransacao, type Banco, type Transacao } from "./conexao.ts";
import { guardarMensagem } from "./saida.ts";

export type Analise = {
  id: string;
  repositorio: string;
  pr: number;
  base_sha: string;
  head_sha: string;
  execucao_id: string | null;
  veredito: Decisao["veredito"] | null;
  motivo: string | null;
};
export type VersaoDoPr = Pick<Analise, "repositorio" | "pr" | "base_sha" | "head_sha">;

const COLUNAS = "id, repositorio, pr, base_sha, head_sha, execucao_id, veredito, motivo";

/** Grava aviso, análise e mensagem juntos. Aviso ou versão repetidos não criam nada novo. */
export async function registrarAviso(banco: Banco, entrega: { id: string; evento: string }, versao: VersaoDoPr | null): Promise<"nova" | "repetida" | "ignorada"> {
  return emTransacao(banco, async tx => {
    const aviso = await tx.query("INSERT INTO entregas (id, evento) VALUES ($1, $2) ON CONFLICT DO NOTHING", [entrega.id, entrega.evento]);
    if (aviso.rowCount === 0) return "repetida";
    if (!versao) return "ignorada";
    const criada = await tx.query<{ id: string }>(
      `INSERT INTO analises (repositorio, pr, base_sha, head_sha, risco) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT DO NOTHING RETURNING id`,
      [versao.repositorio, versao.pr, versao.base_sha, versao.head_sha, RISCO],
    );
    const id = criada.rows[0]?.id;
    if (!id) return "repetida";
    await guardarMensagem(tx, "analise.solicitada", id);
    return "nova";
  });
}

export async function travarAnalise(tx: Transacao, id: string): Promise<Analise | null> {
  return (await tx.query<Analise>(`SELECT ${COLUNAS} FROM analises WHERE id = $1 FOR UPDATE`, [id])).rows[0] ?? null;
}

export async function guardarExecucao(tx: Transacao, id: string, execucao: number): Promise<void> {
  await tx.query("UPDATE analises SET execucao_id = $2 WHERE id = $1", [id, execucao]);
}

/** Uma versão mais nova do mesmo PR torna esta ultrapassada. */
export async function haMaisNova(tx: Transacao, id: string): Promise<boolean> {
  const { rowCount } = await tx.query(
    `SELECT 1 FROM analises atual JOIN analises nova USING (repositorio, pr, risco)
     WHERE atual.id = $1 AND nova.ordem > atual.ordem LIMIT 1`, [id]);
  return (rowCount ?? 0) > 0;
}

/** Aceita um único resultado, e só da execução que a análise disparou. */
export async function guardarDecisao(banco: Banco, resultado: ResultadoEnviado, execucao: string, decisao: Decisao): Promise<"gravado" | "repetido" | "recusado"> {
  return emTransacao(banco, async tx => {
    const analise = await travarAnalise(tx, resultado.analise_id);
    if (!analise || analise.execucao_id !== execucao) return "recusado";
    if (analise.veredito) return "repetido";
    await tx.query("UPDATE analises SET veredito = $2, motivo = $3, prova = $4, decidida_em = now() WHERE id = $1",
      [analise.id, decisao.veredito, decisao.motivo, JSON.stringify({ base: resultado.base, pr: resultado.pr })]);
    await guardarMensagem(tx, "analise.decidida", analise.id);
    return "gravado";
  });
}
