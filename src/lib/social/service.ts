import "server-only";
import { sql } from "drizzle-orm";
import { decrypt, encrypt } from "@/lib/encryption";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { rows, str, type Row } from "@/lib/integrations/db-util";
import { getStorageProvider } from "@/lib/storage/provider";
import {
  appUrl, isNetwork, MAX_IMAGES, MAX_TEXT, NETWORK_NAME, needsRefresh, publish, readyNetworks, refreshTokens, SocialError,
  type Network, type Profile, type Tokens,
} from "./networks";
import { getSocialConfig } from "./settings";

/* ---------------- Contas ---------------- */

export interface SocialAccountView { network: Network; name: string; avatarUrl: string | null; status: "active" | "expired"; lastError: string | null }

export async function saveAccount(storeId: string, n: Network, profile: Profile, t: Tokens): Promise<void> {
  await rows(sql`
    INSERT INTO social_accounts (store_id, network, external_id, name, avatar_url, access_enc, refresh_enc, expires_at, refresh_expires_at)
    VALUES (${storeId}, ${n}, ${profile.externalId}, ${profile.name}, ${profile.avatarUrl}, ${encrypt(t.access)}, ${t.refresh ? encrypt(t.refresh) : null}, ${t.expiresAt}, ${t.refreshExpiresAt})
    ON CONFLICT (store_id, network) DO UPDATE SET external_id = EXCLUDED.external_id, name = EXCLUDED.name, avatar_url = EXCLUDED.avatar_url,
      access_enc = EXCLUDED.access_enc, refresh_enc = EXCLUDED.refresh_enc, expires_at = EXCLUDED.expires_at, refresh_expires_at = EXCLUDED.refresh_expires_at,
      status = 'active', last_error = NULL, updated_at = now()`);
}

export async function disconnectAccount(storeId: string, n: Network): Promise<void> {
  await rows(sql`DELETE FROM social_accounts WHERE store_id = ${storeId} AND network = ${n}`);
}

const date = (v: unknown) => (v ? new Date(v as string) : null);

/** Tokens válidos da conta, renovando antes se precisar. */
async function accessFor(storeId: string, n: Network): Promise<{ access: string; externalId: string }> {
  const [a] = await rows(sql`SELECT * FROM social_accounts WHERE store_id = ${storeId} AND network = ${n}`);
  if (!a) throw new SocialError(`O ${NETWORK_NAME[n]} não está conectado.`, true);
  if (a.status !== "active") throw new SocialError(`O acesso ao ${NETWORK_NAME[n]} venceu. Conecte o perfil de novo.`, true);
  let t: Tokens = { access: decrypt(String(a.access_enc)), refresh: a.refresh_enc ? decrypt(String(a.refresh_enc)) : null, expiresAt: date(a.expires_at), refreshExpiresAt: date(a.refresh_expires_at) };
  if (needsRefresh(n, t)) {
    t = await refreshTokens(n, t);
    await rows(sql`
      UPDATE social_accounts SET access_enc = ${encrypt(t.access)}, refresh_enc = ${t.refresh ? encrypt(t.refresh) : null}, expires_at = ${t.expiresAt},
        refresh_expires_at = ${t.refreshExpiresAt}, updated_at = now() WHERE id = ${a.id}`);
  }
  return { access: t.access, externalId: String(a.external_id) };
}

/* ---------------- Posts ---------------- */

export type PostStatus = "pending" | "sending" | "done" | "partial" | "failed" | "canceled";
export interface NetworkResult { status: "done" | "failed"; url?: string | null; error?: string; note?: string }
export interface SocialPostView {
  id: string;
  images: string[];
  caption: string;
  networks: Network[];
  runAt: string;
  status: PostStatus;
  /** Por rede; "_" guarda um aviso do post inteiro */
  results: Partial<Record<Network | "_", NetworkResult>>;
}

const toPost = (r: Row): SocialPostView => ({
  id: String(r.id),
  images: jsonArr(r.images),
  caption: String(r.caption ?? ""),
  networks: jsonArr(r.networks).filter(isNetwork),
  runAt: new Date(r.run_at as string).toISOString(),
  status: String(r.status) as PostStatus,
  results: (typeof r.results === "string" ? JSON.parse(r.results) : r.results || {}) as SocialPostView["results"],
});
function jsonArr(v: unknown): string[] {
  const x = typeof v === "string" ? JSON.parse(v) : v;
  return Array.isArray(x) ? x.map(String) : [];
}

/** Horários da fila (horário de Brasília). Padrão: 3 posts por dia. */
export const DEFAULT_SLOTS = ["09:00", "14:00", "20:00"];
const slotsKey = (storeId: string) => `social_slots:${storeId}`;
export const cleanSlots = (v: unknown): string[] =>
  [...new Set((Array.isArray(v) ? v : []).map(String).filter((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)))].sort().slice(0, 12);

export interface SocialState {
  ready: boolean;
  accounts: SocialAccountView[];
  /** Redes com o app configurado na Vercel */
  available: Network[];
  slots: string[];
  posts: SocialPostView[];
  /** Posts no X este mês: o X cobra cada post do crédito do WebGran, então cada plano tem um limite */
  x: XQuota;
}

/* ---------------- Limite do X por plano ---------------- */

export interface XQuota { limit: number | null; used: number }
const BRT_MS = -3 * 3_600_000;
/** Começo e fim do mês (horário de Brasília) de uma data */
function monthOf(d: Date): [Date, Date] {
  const l = new Date(d.getTime() + BRT_MS);
  return [new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), 1) - BRT_MS), new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth() + 1, 1) - BRT_MS)];
}
/** Limite do plano do dono da loja (null = sem limite: a conta proprietária) e quantos posts no X já há no mês da data. */
export async function xQuota(storeId: string, at = new Date()): Promise<XQuota> {
  const [s] = await rows(sql`SELECT owner_id FROM stores WHERE id = ${storeId}`);
  const owner = s?.owner_id ? String(s.owner_id) : "";
  const [from, to] = monthOf(at);
  // Conta o que está na fila e o que saiu no X; post que falhou no X não conta
  const [u] = await rows(sql`
    SELECT count(*) AS n FROM social_posts
    WHERE store_id = ${storeId} AND networks @> '["x"]'::jsonb AND run_at >= ${from} AND run_at < ${to}
      AND (status IN ('pending', 'sending') OR results -> 'x' ->> 'status' = 'done')`);
  const used = Number(u?.n ?? 0) || 0;
  if (!owner || isOwnerUser({ id: owner })) return { limit: null, used };
  const { currentPlan } = await import("@/lib/plans/plan-service");
  const plan = (await currentPlan(owner)).plan;
  return { limit: (await getSocialConfig()).xLimits[plan] ?? 0, used };
}

export async function getSocialState(storeId: string): Promise<SocialState> {
  const available = await readyNetworks();
  try {
    const [accounts, posts, [s], x] = await Promise.all([
      rows(sql`SELECT network, name, avatar_url, status, last_error FROM social_accounts WHERE store_id = ${storeId}`),
      rows(sql`
        (SELECT * FROM social_posts WHERE store_id = ${storeId} AND status IN ('pending', 'sending') ORDER BY run_at LIMIT 100)
        UNION ALL
        (SELECT * FROM social_posts WHERE store_id = ${storeId} AND status NOT IN ('pending', 'sending') ORDER BY run_at DESC LIMIT 30)`),
      rows(sql`SELECT value FROM system_settings WHERE key = ${slotsKey(storeId)}`),
      xQuota(storeId),
    ]);
    const slots = s ? cleanSlots(JSON.parse(String(s.value))) : DEFAULT_SLOTS;
    return {
      ready: true,
      available,
      slots: slots.length ? slots : DEFAULT_SLOTS,
      accounts: accounts.filter((a) => isNetwork(a.network)).map((a) => ({ network: a.network as Network, name: String(a.name), avatarUrl: str(a.avatar_url), status: a.status === "active" ? "active" : "expired", lastError: str(a.last_error) })),
      posts: posts.map(toPost),
      x,
    };
  } catch (e) {
    if (!/does not exist/i.test((e as Error)?.message || "")) console.error("[social] estado:", (e as Error)?.message);
    return { ready: false, available, accounts: [], slots: DEFAULT_SLOTS, posts: [], x: { limit: 0, used: 0 } };
  }
}

export async function saveSlots(storeId: string, slots: string[]): Promise<string[]> {
  const clean = cleanSlots(slots);
  if (!clean.length) throw new SocialError("Deixe pelo menos um horário na fila.");
  await rows(sql`
    INSERT INTO system_settings (key, value) VALUES (${slotsKey(storeId)}, ${JSON.stringify(clean)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`);
  return clean;
}

const BRT = -3 * 3_600_000;
/** Próximo horário livre da fila: o primeiro slot depois de agora (+2 min) que ainda não tem post marcado. */
export function nextFreeSlot(slots: string[], taken: Date[], now = new Date()): Date {
  const busy = new Set(taken.map((d) => Math.floor(d.getTime() / 60_000)));
  const localToday = new Date(now.getTime() + BRT);
  for (let day = 0; day < 120; day++) {
    for (const s of slots) {
      const [h, m] = s.split(":").map(Number);
      const at = new Date(Date.UTC(localToday.getUTCFullYear(), localToday.getUTCMonth(), localToday.getUTCDate() + day, h, m) - BRT);
      if (at.getTime() > now.getTime() + 120_000 && !busy.has(Math.floor(at.getTime() / 60_000))) return at;
    }
  }
  throw new SocialError("A fila está cheia.");
}

export interface PostInput { images: string[]; caption: string; networks: Network[]; when: "now" | "queue" | string }

export function postError(p: PostInput, connected: Network[]): string | null {
  if (!p.networks.length) return "Escolha pelo menos uma rede.";
  const off = p.networks.find((n) => !connected.includes(n));
  if (off) return `Conecte o ${NETWORK_NAME[off]} antes.`;
  if (!p.images.length) return "Adicione pelo menos uma imagem.";
  const max = Math.min(...p.networks.map((n) => MAX_IMAGES[n]));
  if (p.images.length > max) return `Com essas redes, cabem até ${max} imagens por post.`;
  const tooLong = p.networks.find((n) => p.caption.length > MAX_TEXT[n]);
  if (tooLong) return `O texto passou do limite do ${NETWORK_NAME[tooLong]} (${MAX_TEXT[tooLong]} caracteres).`;
  if (p.when !== "now" && p.when !== "queue" && !(new Date(p.when).getTime() > Date.now() - 60_000)) return "Escolha uma data e hora que ainda não passaram.";
  return null;
}

export async function createPost(storeId: string, p: PostInput): Promise<SocialPostView> {
  const accounts = await rows(sql`SELECT network FROM social_accounts WHERE store_id = ${storeId} AND status = 'active'`);
  const problem = postError(p, accounts.map((a) => a.network as Network));
  if (problem) throw new SocialError(problem);
  let runAt: Date;
  if (p.when === "now") runAt = new Date();
  else if (p.when === "queue") {
    const { slots } = await getSocialState(storeId);
    const taken = await rows(sql`SELECT run_at FROM social_posts WHERE store_id = ${storeId} AND status IN ('pending', 'sending') AND run_at > now()`);
    runAt = nextFreeSlot(slots, taken.map((t) => new Date(t.run_at as string)));
  } else runAt = new Date(p.when);
  if (p.networks.includes("x")) {
    const q = await xQuota(storeId, runAt);
    if (q.limit !== null && q.used >= q.limit)
      throw new SocialError(q.limit ? `Seu plano inclui ${q.limit} posts no X por mês, e esse mês já está completo. Tire o X deste post.` : "Seu plano não inclui posts no X. Tire o X deste post.");
  }
  const [r] = await rows(sql`
    INSERT INTO social_posts (store_id, images, caption, networks, run_at)
    VALUES (${storeId}, ${JSON.stringify(p.images)}::jsonb, ${p.caption.trim()}, ${JSON.stringify(p.networks)}::jsonb, ${runAt}) RETURNING *`);
  return toPost(r);
}

export async function cancelPost(storeId: string, id: string): Promise<void> {
  const done = await rows(sql`UPDATE social_posts SET status = 'canceled', updated_at = now() WHERE id = ${id} AND store_id = ${storeId} AND status = 'pending' RETURNING id`);
  if (!done.length) throw new SocialError("Este post já saiu ou está saindo agora.");
}

/** Endereço público da imagem, servido pelo próprio WebGran (o TikTok exige um domínio verificado). */
export const imageUrl = (postId: string, i: number) => `${appUrl()}/api/social/image/${postId}/${i}.jpg`;

/** Envia os posts que chegaram na hora. Chamado pela fila a cada minuto. */
export async function processSocialPosts(opts: { budgetMs?: number } = {}): Promise<{ sent: number; failed: number }> {
  const until = Date.now() + (opts.budgetMs ?? 25_000);
  let sent = 0;
  let failed = 0;
  try {
    // Post preso em "enviando" (função caiu no meio): não reenvia sozinho, para não postar duas vezes
    await rows(sql`
      UPDATE social_posts SET status = 'failed', updated_at = now(),
        results = results || jsonb_build_object('_', jsonb_build_object('status', 'failed', 'error', 'O envio foi interrompido. Confira nas redes antes de postar de novo.'))
      WHERE status = 'sending' AND updated_at < now() - interval '15 minutes'`);
  } catch (e) {
    if (/does not exist/i.test((e as Error)?.message || "")) return { sent, failed };
    throw e;
  }
  while (Date.now() < until) {
    const [post] = await rows(sql`
      UPDATE social_posts SET status = 'sending', updated_at = now()
      WHERE id = (SELECT id FROM social_posts WHERE status = 'pending' AND run_at <= now() ORDER BY run_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING *`);
    if (!post) break;
    const ok = await sendPost(toPost(post), String(post.store_id));
    if (ok) sent++;
    else failed++;
  }
  return { sent, failed };
}

async function sendPost(post: SocialPostView, storeId: string): Promise<boolean> {
  const results: Partial<Record<Network, NetworkResult>> = {};
  const images = post.images.map((src, i) => ({ url: imageUrl(post.id, i), load: () => loadImage(src) }));
  for (const n of post.networks) {
    try {
      const { access, externalId } = await accessFor(storeId, n);
      const r = await publish(n, access, externalId, { images, caption: post.caption });
      results[n] = { status: "done", url: r.url, ...(r.note ? { note: r.note } : {}) };
    } catch (e) {
      const err = e instanceof SocialError ? e : new SocialError(`O ${NETWORK_NAME[n]} não respondeu. Tente de novo.`);
      if (!(e instanceof SocialError)) console.error(`[social] ${n}:`, (e as Error)?.message);
      results[n] = { status: "failed", error: err.message };
      if (err.reconnect) await rows(sql`UPDATE social_accounts SET status = 'expired', last_error = ${err.message}, updated_at = now() WHERE store_id = ${storeId} AND network = ${n}`).catch(() => null);
    }
  }
  const okCount = Object.values(results).filter((r) => r?.status === "done").length;
  const status: PostStatus = okCount === post.networks.length ? "done" : okCount ? "partial" : "failed";
  await rows(sql`UPDATE social_posts SET status = ${status}, results = ${JSON.stringify(results)}::jsonb, sent_at = now(), updated_at = now() WHERE id = ${post.id}`);
  return okCount > 0;
}

async function loadImage(src: string): Promise<Buffer> {
  const res = await fetch(src);
  if (!res.ok) throw new SocialError("A imagem do post não foi encontrada.");
  return Buffer.from(await res.arrayBuffer());
}

/** Imagem de um post (para a rota pública /api/social/image). null se não existe ou já foi apagada. */
export async function postImageSource(postId: string, i: number): Promise<string | null> {
  const [r] = await rows(sql`SELECT images FROM social_posts WHERE id = ${postId} AND status <> 'canceled'`);
  return r ? jsonArr(r.images)[i] ?? null : null;
}

/* ---------------- Imagem enviada pelo lojista ---------------- */

/**
 * Guarda a imagem em JPEG, no tamanho que as três redes aceitam: lado maior até 1440 px e proporção entre 4:5 e 1,91:1
 * (o Instagram recusa fora disso). Fora dessa faixa, completa com fundo preto em vez de cortar.
 */
export async function storeImage(storeId: string, file: Buffer): Promise<string> {
  const sharp = (await import("sharp")).default;
  const img = sharp(file, { failOn: "none" }).rotate();
  const meta = await img.metadata();
  const w0 = meta.width || 0;
  const h0 = meta.height || 0;
  if (!w0 || !h0) throw new SocialError("Não consegui ler esta imagem. Envie JPG, PNG ou WebP.");
  const ratio = w0 / h0;
  const target = Math.min(1.91, Math.max(0.8, ratio));
  let w = w0;
  let h = h0;
  if (ratio > target) h = Math.round(w0 / target);
  else if (ratio < target) w = Math.round(h0 * target);
  const scale = Math.min(1, 1440 / Math.max(w, h));
  const W = Math.round(w * scale);
  const H = Math.round(h * scale);
  const jpeg = await img
    .resize(W, H, { fit: "contain", background: { r: 0, g: 0, b: 0 } })
    .flatten({ background: { r: 0, g: 0, b: 0 } })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
  if (jpeg.length > 8 * 1024 * 1024) throw new SocialError("A imagem ficou grande demais. Envie uma menor.");
  const path = `stores/${storeId.replace(/[^a-zA-Z0-9_-]/g, "")}/social/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const r = await getStorageProvider().upload(jpeg, path, "image/jpeg");
  if (!/^https:\/\//.test(r.url)) throw new SocialError("O armazenamento de imagens não está configurado.");
  return r.url;
}

