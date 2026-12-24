import { guardarExecucao, haMaisNova, travarAnalise } from "../banco/analises.ts";
import { emTransacao, type Banco } from "../banco/conexao.ts";
import type { Mensagem } from "../banco/saida.ts";
import type { Github } from "../github/cliente.ts";
import { montarComentario } from "./comentario.ts";

type Dependencias = { banco: Banco; github: Github; verificador: string };

/**
 * Se cair entre o disparo e a gravação, a mensagem volta e dispara outra execução.
 * A primeira fica órfã: a API só aceita o resultado da execução gravada.
 */
async function disparar({ banco, github }: Dependencias, id: string): Promise<void> {
  await emTransacao(banco, async tx => {
    const analise = await travarAnalise(tx, id);
    if (!analise || analise.execucao_id || (await haMaisNova(tx, id))) return;
    const execucao = await github.disparar({
      analise_id: id, repositorio: analise.repositorio, base_sha: analise.base_sha, head_sha: analise.head_sha,
    });
    await guardarExecucao(tx, id, execucao);
  });
}

async function comentar({ banco, github, verificador }: Dependencias, id: string): Promise<void> {
  await emTransacao(banco, async tx => {
    const analise = await travarAnalise(tx, id);
    if (!analise?.veredito || (await haMaisNova(tx, id))) return;
    const { repositorio, pr } = analise;
    await tx.query("INSERT INTO comentarios (repositorio, pr) VALUES ($1, $2) ON CONFLICT DO NOTHING", [repositorio, pr]);
    const { rows } = await tx.query<{ comentario_id: string | null }>(
      "SELECT comentario_id FROM comentarios WHERE repositorio = $1 AND pr = $2 FOR UPDATE", [repositorio, pr]);
    const texto = montarComentario(analise, verificador);
    const existente = rows[0]?.comentario_id;
    if (existente) return github.atualizarComentario(repositorio, Number(existente), texto);
    const novo = await github.criarComentario(repositorio, pr, texto);
    await tx.query("UPDATE comentarios SET comentario_id = $3 WHERE repositorio = $1 AND pr = $2", [repositorio, pr, novo]);
  });
}

export function criarTratador(dependencias: Dependencias) {
  return (mensagem: Mensagem): Promise<void> =>
    mensagem.tipo === "analise.solicitada" ? disparar(dependencias, mensagem.analise_id) : comentar(dependencias, mensagem.analise_id);
}
