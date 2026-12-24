/**
 * Cria o aplicativo no GitHub com o mínimo de permissões. A pessoa confirma no navegador;
 * a chave e o segredo ficam em segredos/, fora do git, e nos segredos do repositório
 * no GitHub, para a prova rodar lá. Eles não aparecem na tela.
 */
import { randomUUID } from "node:crypto";
import { exec } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { guardarSegredos } from "./segredos.ts";

const PORTA = 3411;
const local = `http://127.0.0.1:${PORTA}`;
const estado = randomUUID();
const manifesto = {
  name: process.argv[2] ?? "contraprova-maycon",
  url: "https://github.com/MayconMeneses/contraprova",
  // Endereço provisório: "pnpm apontar" troca pelo do túnel.
  hook_attributes: { url: "https://example.com/avisos/github", active: true },
  redirect_url: `${local}/retorno`,
  public: false,
  default_permissions: { actions: "write", pull_requests: "write" },
  default_events: ["pull_request"],
};
const pagina = (corpo: string) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Contraprova</title>
<style>body{font:18px/1.5 system-ui;max-width:34rem;margin:4rem auto;padding:0 1rem}button{font:inherit;padding:.6rem 1.2rem}</style>${corpo}</html>`;
const escapar = (texto: string) => texto.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

const servidor = createServer(async (pedido, resposta) => {
  const url = new URL(pedido.url ?? "/", local);
  resposta.setHeader("content-type", "text/html; charset=utf-8");
  if (url.pathname === "/") {
    return resposta.end(pagina(`<h1>Criar o aplicativo</h1><p>Permissões: disparar verificações (Actions) e comentar em PRs. Ele não lê código privado e é visível só para você.</p>
<p>A chave criada será guardada neste computador e, cifrada, nos segredos do repositório <b>contraprova</b> no GitHub.</p>
<form method="post" action="https://github.com/settings/apps/new?state=${estado}"><input type="hidden" name="manifest" value="${escapar(JSON.stringify(manifesto))}"><button>Continuar no GitHub</button></form>`));
  }
  if (url.pathname !== "/retorno" || url.searchParams.get("state") !== estado) return resposta.writeHead(400).end(pagina("<p>Pedido inválido.</p>"));
  const troca = await fetch(`https://api.github.com/app-manifests/${encodeURIComponent(url.searchParams.get("code") ?? "")}/conversions`, {
    method: "POST", headers: { accept: "application/vnd.github+json", "user-agent": "contraprova" },
  });
  if (!troca.ok) return resposta.writeHead(502).end(pagina(`<p>O GitHub respondeu ${troca.status}. Tente de novo.</p>`));
  const app = await troca.json() as { id: number; pem: string; webhook_secret: string; html_url: string };
  mkdirSync("segredos", { recursive: true });
  writeFileSync("segredos/app.pem", app.pem, { mode: 0o600 });
  writeFileSync("segredos/app.env", `GITHUB_APP_ID=${app.id}\nGITHUB_APP_CHAVE=segredos/app.pem\nGITHUB_WEBHOOK_SECRET=${app.webhook_secret}\n`, { mode: 0o600 });
  await guardarSegredos("MayconMeneses/contraprova", { APP_ID: String(app.id), APP_CHAVE: app.pem, APP_SEGREDO_AVISO: app.webhook_secret });
  resposta.end(pagina(`<h1>Aplicativo criado</h1><p>Falta instalar. Escolha "Only select repositories" e marque só <b>contraprova</b> e <b>contraprova-alvo</b>: <a href="${escapar(app.html_url)}/installations/new">abrir a instalação</a>.</p>`));
  console.log("aplicativo criado:", app.id);
  servidor.close();
});
servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`abra ${local}`);
  if (process.platform === "win32") exec(`start "" ${local}`);
});
