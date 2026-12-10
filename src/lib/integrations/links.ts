import crypto from "crypto";
import { sql } from "drizzle-orm";
import { decrypt } from "@/lib/encryption";
import { num, rows, str } from "./db-util";
import { cleanParams, START_PREFIX, UTM_KEYS, type LinkRow, type TrackingParams } from "./shared";

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function randomCode(len: number): string {
  return Array.from(crypto.randomBytes(len), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export async function listLinks(storeId: string): Promise<LinkRow[]> {
  const list = await rows(sql`
    SELECT l.*, c.clicks, c.leads, v.sales, v.revenue
    FROM tracking_links l
    LEFT JOIN (SELECT link_id, count(*) AS clicks, count(DISTINCT telegram_user_id) AS leads FROM tracking_clicks WHERE store_id = ${storeId} GROUP BY link_id) c ON c.link_id = l.id
    LEFT JOIN (SELECT link_id, count(*) AS sales, sum(amount_cents) AS revenue FROM tracking_conversions GROUP BY link_id) v ON v.link_id = l.id
    WHERE l.store_id = ${storeId} ORDER BY l.created_at DESC LIMIT 200`);
  return list.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    code: String(r.code),
    botId: String(r.bot_id),
    backupBotId: str(r.backup_bot_id),
    useBackup: r.use_backup === true,
    utm: cleanParams((k) => (r.utm as Record<string, unknown>)?.[k]),
    active: r.active === true,
    clicks: num(r.clicks),
    leads: num(r.leads),
    sales: num(r.sales),
    revenueCents: num(r.revenue),
  }));
}

const healthCache = new Map<string, { alive: boolean; until: number }>();

/** O Telegram ainda aceita este bot? Só "recusado" conta como fora do ar; lentidão não troca de bot. */
async function botAlive(botId: string, tokenEncrypted: string): Promise<boolean> {
  const cached = healthCache.get(botId);
  if (cached && cached.until > Date.now()) return cached.alive;
  let alive = true;
  try {
    const res = await fetch(`https://api.telegram.org/bot${decrypt(tokenEncrypted)}/getMe`, { signal: AbortSignal.timeout(2500), cache: "no-store" });
    alive = res.status !== 401 && res.status !== 404;
  } catch {
    // sem resposta: segue com o bot principal
  }
  healthCache.set(botId, { alive, until: Date.now() + 5 * 60_000 });
  return alive;
}

/** Robôs que abrem o link só para gerar a prévia do anúncio não contam como clique. */
export const isCrawler = (ua: string) =>
  !ua || /(?<!cu)bot\b|crawl|spider|preview|facebookexternalhit|facebookcatalog|meta-external|bytespider|whatsapp|curl|wget|python|headless/i.test(ua);

/** Registra o clique e devolve o endereço do bot. Null = link não existe ou está desligado. */
export async function resolveLink(code: string, query: URLSearchParams, countClick: boolean): Promise<string | null> {
  if (!/^[a-z0-9]{4,16}$/.test(code)) return null;
  const [l] = await rows(sql`
    SELECT l.id, l.store_id, l.utm, l.use_backup, b.id AS bot_id, b.username, b.status, b.token_encrypted, k.username AS backup_username
    FROM tracking_links l
    JOIN telegram_bots b ON b.id = l.bot_id AND b.store_id = l.store_id
    LEFT JOIN telegram_bots k ON k.id = l.backup_bot_id AND k.store_id = l.store_id
    WHERE l.code = ${code} AND l.active`);
  if (!l) return null;

  let username = String(l.username);
  if (l.backup_username) {
    const down = l.use_backup === true || l.status !== "active" || !(await botAlive(String(l.bot_id), String(l.token_encrypted)));
    if (down) username = String(l.backup_username);
  }
  const target = `https://t.me/${username.replace(/^@/, "")}`;
  if (!countClick) return target;

  const fixed = (l.utm || {}) as TrackingParams;
  const fromAd = cleanParams((k) => query.get(k));
  // O que veio no anúncio vale mais que o padrão do link. "{{...}}" e "__X__" são macros que o anúncio não preencheu.
  for (const k of UTM_KEYS) if (fromAd[k] && /^(\{\{.*\}\}|__[A-Z_]+__|\{[a-z_]+\})$/.test(fromAd[k]!)) delete fromAd[k];
  const params = { ...fixed, ...fromAd };
  const click = randomCode(12);
  try {
    await rows(sql`INSERT INTO tracking_clicks (link_id, store_id, code, params) VALUES (${String(l.id)}, ${String(l.store_id)}, ${click}, ${JSON.stringify(params)}::jsonb)`);
  } catch (e) {
    console.warn("[tracking] clique não registrado:", (e as Error)?.message);
    return target;
  }
  return `${target}?start=${START_PREFIX}${click}`;
}
