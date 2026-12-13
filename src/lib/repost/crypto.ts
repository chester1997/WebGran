import crypto from "crypto";

/**
 * Criptografia do Repost (api_hash e sessão da conta do Telegram).
 * Usa uma chave só dele (REPOST_ENCRYPTION_KEY), para o motor no Railway não precisar do
 * NEXTAUTH_SECRET (que assina os logins do painel). Sem a variável, cai no NEXTAUTH_SECRET.
 */
function key(): Buffer {
  const secret = process.env.REPOST_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Configure REPOST_ENCRYPTION_KEY.");
  return crypto.createHash("sha256").update(`repost:${secret}`).digest();
}

export function repostEncrypt(text: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), enc.toString("base64")].join(":");
}

export function repostDecrypt(payload: string): string {
  const [v, iv, tag, data] = payload.split(":");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Dado criptografado inválido.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}
