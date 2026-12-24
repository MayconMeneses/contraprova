import { createHmac, timingSafeEqual } from "node:crypto";

/** Confere a assinatura sobre os bytes recebidos, em tempo constante. */
export function assinaturaValida(corpo: Buffer, assinatura: string | undefined, segredo: string): boolean {
  if (!assinatura) return false;
  const esperada = Buffer.from(`sha256=${createHmac("sha256", segredo).update(corpo).digest("hex")}`);
  const recebida = Buffer.from(assinatura);
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}
