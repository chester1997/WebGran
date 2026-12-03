import { createHash, createHmac, timingSafeEqual } from "crypto";

/**
 * Upstash QStash: acorda o servidor num horário marcado (ex.: 15 min depois do Pix)
 * chamando /api/qstash/flow-jobs, que processa a fila. Sem QSTASH_TOKEN, não faz nada.
 */

const QSTASH_PATH = "/api/qstash/flow-jobs";

/** Lê a variável sem aspas nem espaços (erro comum ao colar no painel da Vercel). */
function env(name: string): string {
  return (process.env[name] || "").trim().replace(/^["']+|["']+$/g, "").trim();
}

function callbackBase(): string | null {
  const explicit = process.env.QSTASH_CALLBACK_BASE || process.env.NEXT_PUBLIC_APP_URL || "";
  if (explicit && !/localhost|127\.0\.0\.1/.test(explicit)) return explicit.replace(/\/+$/, "");
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return prod ? `https://${prod}` : null;
}

export function qstashEnabled(): boolean {
  return Boolean(env("QSTASH_TOKEN") && callbackBase());
}

/** Agenda uma chamada à fila para o horário `at`. Nunca lança erro. */
export async function scheduleQueueWakeup(at: Date, dedupId?: string): Promise<boolean> {
  const token = env("QSTASH_TOKEN");
  const base = callbackBase();
  if (!token || !base) return false;
  try {
    const api = (env("QSTASH_URL") || "https://qstash.upstash.io").replace(/\/+$/, "");
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "Upstash-Retries": "2",
    };
    // Alguns segundos de folga para o horário do envio já ter chegado quando a fila rodar
    const notBefore = Math.ceil(at.getTime() / 1000) + 5;
    if (notBefore > Date.now() / 1000) headers["Upstash-Not-Before"] = String(notBefore);
    if (dedupId) headers["Upstash-Deduplication-Id"] = dedupId.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 120);
    const res = await fetch(`${api}/v2/publish/${base}${QSTASH_PATH}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ at: at.toISOString() }),
    });
    if (!res.ok) {
      console.error("[qstash] Falha ao agendar:", res.status, (await res.text().catch(() => "")).slice(0, 200));
      return false;
    }
    return true;
  } catch (err) {
    console.error("[qstash] Falha ao agendar:", (err as Error)?.message);
    return false;
  }
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function verifyWithKey(token: string, key: string, body: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [h, p, s] = parts;
  const expected = Buffer.from(b64url(createHmac("sha256", key).update(`${h}.${p}`).digest()));
  const got = Buffer.from(s);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return false;
  let claims: { iss?: string; exp?: number; nbf?: number; body?: string };
  try {
    claims = JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  } catch {
    return false;
  }
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== "Upstash") return false;
  if (typeof claims.exp === "number" && now > claims.exp + 60) return false;
  if (typeof claims.nbf === "number" && now < claims.nbf - 60) return false;
  const bodyHash = b64url(createHash("sha256").update(body).digest());
  return (claims.body || "").replace(/=+$/, "") === bodyHash;
}

/** Confere o cabeçalho Upstash-Signature com a chave atual ou a próxima. */
export function verifyQstashSignature(signature: string | null, body: string): boolean {
  if (!signature) return false;
  const keys = [env("QSTASH_CURRENT_SIGNING_KEY"), env("QSTASH_NEXT_SIGNING_KEY")].filter(Boolean) as string[];
  return keys.some((k) => verifyWithKey(signature, k, body));
}
