import pg from "pg";

export type Banco = pg.Pool;
export type Transacao = pg.PoolClient;

export const abrirBanco = (url: string): Banco => new pg.Pool({ connectionString: url, max: 5 });

export async function emTransacao<T>(banco: Banco, tarefa: (tx: Transacao) => Promise<T>): Promise<T> {
  const tx = await banco.connect();
  try {
    await tx.query("BEGIN");
    const saida = await tarefa(tx);
    await tx.query("COMMIT");
    return saida;
  } catch (erro) {
    await tx.query("ROLLBACK").catch(() => {});
    throw erro;
  } finally {
    tx.release();
  }
}
