import { importPKCS8, SignJWT } from "jose";
import { createPrivateKey } from "node:crypto";

/** O que o processador precisa do GitHub. Nos testes, uma versão falsa ocupa este lugar. */
export type Github = {
  /** Dispara a verificação e devolve o número da execução. */
  disparar(entradas: Record<string, string>): Promise<number>;
  criarComentario(repositorio: string, pr: number, texto: string): Promise<number>;
  atualizarComentario(repositorio: string, comentario: number, texto: string): Promise<void>;
};

type Opcoes = { appId: string; chave: string; verificador: string; arquivo: string; ref: string };

const API = "https://api.github.com";

export function criarGithub(opcoes: Opcoes): Github {
  const tokens = new Map<string, { valor: string; expira: number }>();

  async function chamar(metodo: string, caminho: string, token: string, corpo?: unknown): Promise<any> {
    const resposta = await fetch(API + caminho, {
      method: metodo,
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "contraprova" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(15_000),
    });
    if (!resposta.ok) throw new Error(`GitHub respondeu ${resposta.status} em ${metodo} ${caminho}`);
    const texto = await resposta.text();
    return texto ? JSON.parse(texto) : null;
  }

  async function assinarComoApp(): Promise<string> {
    // O GitHub entrega a chave em PKCS#1; a biblioteca pede PKCS#8.
    const chave = createPrivateKey(opcoes.chave).export({ type: "pkcs8", format: "pem" }).toString();
    const agora = Math.floor(Date.now() / 1000);
    return new SignJWT().setProtectedHeader({ alg: "RS256" }).setIssuer(opcoes.appId)
      .setIssuedAt(agora - 30).setExpirationTime(agora + 540).sign(await importPKCS8(chave, "RS256"));
  }

  /** Token de curta duração, limitado a um repositório e a uma permissão. */
  async function tokenPara(repositorio: string, permissoes: Record<string, string>): Promise<string> {
    const guardado = tokens.get(repositorio);
    if (guardado && guardado.expira > Date.now() + 60_000) return guardado.valor;
    const app = await assinarComoApp();
    const instalacao = await chamar("GET", `/repos/${repositorio}/installation`, app);
    const novo = await chamar("POST", `/app/installations/${instalacao.id}/access_tokens`, app,
      { repositories: [repositorio.split("/")[1]], permissions: permissoes });
    tokens.set(repositorio, { valor: novo.token, expira: Date.parse(novo.expires_at) });
    return novo.token;
  }
  const paraComentar = (repositorio: string) => tokenPara(repositorio, { pull_requests: "write" });

  return {
    async disparar(entradas) {
      const token = await tokenPara(opcoes.verificador, { actions: "write" });
      const saida = await chamar("POST", `/repos/${opcoes.verificador}/actions/workflows/${opcoes.arquivo}/dispatches`, token,
        { ref: opcoes.ref, inputs: entradas, return_run_details: true });
      if (!Number.isSafeInteger(saida?.workflow_run_id)) throw new Error("o GitHub não devolveu o número da execução");
      return saida.workflow_run_id;
    },
    async criarComentario(repositorio, pr, texto) {
      return (await chamar("POST", `/repos/${repositorio}/issues/${pr}/comments`, await paraComentar(repositorio), { body: texto })).id;
    },
    async atualizarComentario(repositorio, comentario, texto) {
      await chamar("PATCH", `/repos/${repositorio}/issues/comments/${comentario}`, await paraComentar(repositorio), { body: texto });
    },
  };
}
