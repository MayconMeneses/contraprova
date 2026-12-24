/**
 * Roda o cenário numa versão do projeto e grava o resultado bruto. Não decide nada.
 * O cenário vem sempre da pasta BASE, para o PR não poder enfraquecer a própria verificação.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { VersaoVerificada } from "../src/dominio/resultado.ts";
import { lerCenario } from "./cenario.ts";
import { lerRelatorio } from "./relatorio.ts";

const [base, alvo, saida] = process.argv.slice(2).map(caminho => path.resolve(caminho));
if (!base || !alvo || !saida) throw new Error("uso: rodar.ts <base> <alvo> <saida>");

const semTeste = (execucao: VersaoVerificada["execucao"], detalhe: string): VersaoVerificada =>
  ({ execucao, detalhe: detalhe.slice(0, 500), esperados: [], testes: [] });

function verificar(): VersaoVerificada {
  const cenario = lerCenario(base!);
  if (!cenario) return semTeste("sem_cenario", "contraprova.yml sem cenário para este risco");

  const projeto = path.join(alvo!, cenario.pasta);
  const rodar = (comando: string) => spawnSync(comando, { cwd: projeto, shell: true, stdio: "inherit", timeout: 6 * 60_000 }).status;
  for (const comando of cenario.preparar) {
    if (rodar(comando) !== 0) return semTeste("quebrou", `a preparação falhou: ${comando}`);
  }

  const destino = path.join(projeto, cenario.destino);
  mkdirSync(path.dirname(destino), { recursive: true });
  cpSync(path.join(base!, cenario.cenario), destino);
  const relatorio = path.join(saida!, "vitest.json");
  rodar(`pnpm exec vitest run "${cenario.destino}" --reporter=default --reporter=json --outputFile.json="${relatorio}"`);
  return lerRelatorio(JSON.parse(readFileSync(relatorio, "utf8")), cenario.esperados);
}

mkdirSync(saida, { recursive: true });
let resultado: VersaoVerificada;
try {
  resultado = verificar();
} catch (erro) {
  resultado = semTeste("quebrou", (erro as Error).message);
}
writeFileSync(path.join(saida, "resultado.json"), JSON.stringify(resultado));
console.log(JSON.stringify(resultado, null, 2));
