import "server-only";
import { sql } from "drizzle-orm";
import { decrypt, encrypt } from "@/lib/encryption";
import { rows } from "@/lib/integrations/db-util";

/**
 * Configuração das Redes sociais feita pelo dono no admin (admin → Redes sociais), em system_settings:
 * - as chaves do app do WebGran em cada rede, criptografadas (valem para todos os lojistas; eles só fazem login);
 * - quantos posts no X cada plano pode fazer por mês (o X cobra cada post do crédito do dono).
 * Se a chave não estiver no admin, vale a da Vercel (X_CLIENT_ID etc.), como reserva.
 */

export type AppNetwork = "x" | "instagram" | "tiktok";
export interface AppKey { id: string; secret: string }
export interface SocialAppConfig {
  keys: Partial<Record<AppNetwork, AppKey>>;
  /** O TikTok aprovou o app: posts saem públicos (antes disso, só privados) */
  tiktokPublic: boolean;
  /** Posts no X por mês, por plano ("free" ou o id do plano). Sem número = 0. */
  xLimits: Record<string, number>;
}

const KEYS_KEY = "social_app_keys";
const LIMITS_KEY = "social_x_limits";

const ENV: Record<AppNetwork, [string, string]> = {
  x: ["X_CLIENT_ID", "X_CLIENT_SECRET"],
  instagram: ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET"],
  tiktok: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
};

let cache: { until: number; value: Promise<SocialAppConfig> } | null = null;

async function load(): Promise<SocialAppConfig> {
  const list = await rows(sql`SELECT key, value FROM system_settings WHERE key IN (${KEYS_KEY}, ${LIMITS_KEY})`).catch(() => []);
  const raw = Object.fromEntries(list.map((r) => [String(r.key), String(r.value)]));
  let saved: { keys?: Partial<Record<AppNetwork, AppKey>>; tiktokPublic?: boolean } = {};
  try {
    saved = raw[KEYS_KEY] ? JSON.parse(decrypt(raw[KEYS_KEY])) : {};
  } catch {
    console.warn("[social] chaves do admin ilegíveis (o NEXTAUTH_SECRET mudou?)");
  }
  const keys: Partial<Record<AppNetwork, AppKey>> = {};
  for (const n of Object.keys(ENV) as AppNetwork[]) {
    const s = saved.keys?.[n];
    const [idVar, secretVar] = ENV[n];
    if (s?.id && s.secret) keys[n] = s;
    else if (process.env[idVar] && process.env[secretVar]) keys[n] = { id: process.env[idVar]!, secret: process.env[secretVar]! };
  }
  let xLimits: Record<string, number> = {};
  try {
    xLimits = raw[LIMITS_KEY] ? JSON.parse(raw[LIMITS_KEY]) : {};
  } catch {
    xLimits = {};
  }
  return { keys, tiktokPublic: saved.tiktokPublic === true || process.env.TIKTOK_PUBLIC === "1", xLimits };
}

/** Lido no máximo a cada 30 s (o cron e as telas chamam bastante). */
export function getSocialConfig(): Promise<SocialAppConfig> {
  if (cache && cache.until > Date.now()) return cache.value;
  const value = load();
  cache = { until: Date.now() + 30_000, value };
  return value;
}

/** Para a tela do admin: nunca devolve o segredo, só o final. */
export async function socialConfigForAdmin() {
  cache = null;
  const c = await getSocialConfig();
  const view = (n: AppNetwork) => {
    const k = c.keys[n];
    return k ? { id: k.id, secretHint: `••••${k.secret.slice(-4)}` } : null;
  };
  return { keys: { x: view("x"), instagram: view("instagram"), tiktok: view("tiktok") }, tiktokPublic: c.tiktokPublic, xLimits: c.xLimits };
}

/** Salva as chaves. Segredo vazio mantém o que estava; remove=true apaga a chave da rede. */
export async function saveSocialKeys(input: { network: AppNetwork; id: string; secret: string; remove?: boolean } | { tiktokPublic: boolean }): Promise<void> {
  const [r] = await rows(sql`SELECT value FROM system_settings WHERE key = ${KEYS_KEY}`);
  let saved: { keys?: Partial<Record<AppNetwork, AppKey>>; tiktokPublic?: boolean } = {};
  try {
    saved = r ? JSON.parse(decrypt(String(r.value))) : {};
  } catch {
    saved = {};
  }
  const keys = { ...(saved.keys || {}) };
  if ("network" in input) {
    if (input.remove) delete keys[input.network];
    else {
      const secret = input.secret || keys[input.network]?.secret || "";
      keys[input.network] = { id: input.id, secret };
    }
  }
  const next = { keys, tiktokPublic: "tiktokPublic" in input ? input.tiktokPublic : saved.tiktokPublic === true };
  await rows(sql`
    INSERT INTO system_settings (key, value) VALUES (${KEYS_KEY}, ${encrypt(JSON.stringify(next))})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`);
  cache = null;
}

export async function saveXLimits(limits: Record<string, number>): Promise<void> {
  const clean = Object.fromEntries(Object.entries(limits).filter(([k, v]) => /^[a-z0-9-]{1,40}$/.test(k) && Number.isInteger(v) && v >= 0 && v <= 100_000));
  await rows(sql`
    INSERT INTO system_settings (key, value) VALUES (${LIMITS_KEY}, ${JSON.stringify(clean)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`);
  cache = null;
}
