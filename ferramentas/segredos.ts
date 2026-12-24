import { execFileSync } from "node:child_process";
import sodium from "libsodium-wrappers";

/** Guarda segredos do Actions, cifrados com a chave pública do repositório. Usa o acesso do git já configurado. */
export async function guardarSegredos(repositorio: string, segredos: Record<string, string>): Promise<void> {
  const acesso = execFileSync("git", ["credential", "fill"], { input: "protocol=https\nhost=github.com\n\n", encoding: "utf8" });
  const token = /^password=(.+)$/m.exec(acesso)?.[1]?.trim();
  if (!token) throw new Error("o git não tem acesso ao GitHub configurado");
  const chamar = async (metodo: string, caminho: string, corpo?: unknown) => {
    const resposta = await fetch(`https://api.github.com/repos/${repositorio}/actions/secrets/${caminho}`, {
      method: metodo, headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "contraprova" },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (!resposta.ok) throw new Error(`GitHub respondeu ${resposta.status} ao guardar segredos`);
    return resposta;
  };
  await sodium.ready;
  const chave = await (await chamar("GET", "public-key")).json() as { key_id: string; key: string };
  const publica = sodium.from_base64(chave.key, sodium.base64_variants.ORIGINAL);
  for (const [nome, valor] of Object.entries(segredos)) {
    const cifrado = sodium.to_base64(sodium.crypto_box_seal(valor, publica), sodium.base64_variants.ORIGINAL);
    await chamar("PUT", nome, { encrypted_value: cifrado, key_id: chave.key_id });
  }
}
