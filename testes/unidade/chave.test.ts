import { generateKeyPairSync } from "node:crypto";
import { decodeJwt, jwtVerify } from "jose";
import { expect, it } from "vitest";
import { assinarComoApp } from "../../src/github/chave.ts";

it("assina com a chave no formato entregue pelo GitHub e vale menos de 10 minutos", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwt = await assinarComoApp("123", privateKey.export({ type: "pkcs1", format: "pem" }).toString());
  await jwtVerify(jwt, publicKey, { issuer: "123" });
  const { iat, exp } = decodeJwt(jwt);
  expect(exp! - iat!).toBeLessThanOrEqual(600);
});
