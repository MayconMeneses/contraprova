import { emTransacao, type Banco, type Transacao } from "./conexao.ts";

export type TipoMensagem = "analise.solicitada" | "analise.decidida";
export type Mensagem = { tipo: TipoMensagem; analise_id: string };

export async function guardarMensagem(tx: Transacao, tipo: TipoMensagem, analiseId: string): Promise<void> {
  await tx.query("INSERT INTO mensagens_saida (tipo, analise_id) VALUES ($1, $2)", [tipo, analiseId]);
}

/**
 * Publica as pendentes e só então marca. Se cair no meio, a mensagem sai de novo:
 * quem consome precisa aceitar repetição.
 */
export async function publicarPendentes(banco: Banco, publicar: (mensagem: Mensagem) => Promise<void>, limite = 20): Promise<number> {
  return emTransacao(banco, async tx => {
    const { rows } = await tx.query<Mensagem & { id: string }>(
      `SELECT id, tipo, analise_id FROM mensagens_saida WHERE publicada_em IS NULL
       ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`, [limite]);
    for (const { id, tipo, analise_id } of rows) {
      await publicar({ tipo, analise_id });
      await tx.query("UPDATE mensagens_saida SET publicada_em = now() WHERE id = $1", [id]);
    }
    return rows.length;
  });
}
