import { importPKCS8, SignJWT } from "jose";
import { createPrivateKey } from "node:crypto";

/** Identidade do aplicativo por até 9 minutos. O GitHub entrega a chave em PKCS#1; a biblioteca pede PKCS#8. */
export async function assinarComoApp(appId: string, pem: string): Promise<string> {
  const chave = createPrivateKey(pem).export({ type: "pkcs8", format: "pem" }).toString();
  const agora = Math.floor(Date.now() / 1000);
  return new SignJWT().setProtectedHeader({ alg: "RS256" }).setIssuer(appId)
    .setIssuedAt(agora - 30).setExpirationTime(agora + 540).sign(await importPKCS8(chave, "RS256"));
}
