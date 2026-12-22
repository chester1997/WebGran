import "server-only";
import crypto from "crypto";

/**
 * As três redes do Automações → Redes sociais: login (OAuth), renovação do acesso e publicação de imagens.
 * Cada uma precisa do app criado no painel de desenvolvedor dela, com as chaves no ambiente da Vercel:
 *   X:         X_CLIENT_ID, X_CLIENT_SECRET                (developer.x.com, OAuth 2.0, app "Web App")
 *   Instagram: INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET      (developers.facebook.com, "API do Instagram com login do Instagram")
 *   TikTok:    TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET     (developers.tiktok.com, Login Kit + Content Posting API)
 * Endereço de retorno em cada app: <site>/api/social/callback/<x|instagram|tiktok>
 */

export type Network = "x" | "instagram" | "tiktok";
export const NETWORKS: Network[] = ["x", "instagram", "tiktok"];
export const NETWORK_NAME: Record<Network, string> = { x: "X (Twitter)", instagram: "Instagram", tiktok: "TikTok" };
/** Quantas imagens cada rede aceita num post. O limite do post é o menor entre as redes escolhidas. */
export const MAX_IMAGES: Record<Network, number> = { x: 4, instagram: 10, tiktok: 35 };
/** Tamanho máximo do texto em cada rede (o X conta 280). */
export const MAX_TEXT: Record<Network, number> = { x: 280, instagram: 2200, tiktok: 4000 };

export const isNetwork = (v: unknown): v is Network => NETWORKS.includes(v as Network);

/** Erro com texto feito para o lojista ler. */
export class SocialError extends Error {
  constructor(message: string, readonly reconnect = false) {
    super(message);
  }
}

export function appUrl(): string {
  let raw = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  if (!raw.startsWith("http")) raw = `https://${raw}`;
  if (raw.includes("webgran.online") && !raw.includes("www.webgran.online")) raw = raw.replace("webgran.online", "www.webgran.online");
  return raw.replace(/\/+$/, "");
}
export const callbackUrl = (n: Network) => `${appUrl()}/api/social/callback/${n}`;

const env = (n: Network) =>
  n === "x"
    ? { id: process.env.X_CLIENT_ID, secret: process.env.X_CLIENT_SECRET }
    : n === "instagram"
      ? { id: process.env.INSTAGRAM_APP_ID, secret: process.env.INSTAGRAM_APP_SECRET }
      : { id: process.env.TIKTOK_CLIENT_KEY, secret: process.env.TIKTOK_CLIENT_SECRET };

/** O app da rede está configurado na Vercel? */
export const networkReady = (n: Network) => {
  const e = env(n);
  return !!(e.id && e.secret);
};
function creds(n: Network) {
  const e = env(n);
  if (!e.id || !e.secret) throw new SocialError(`O app do ${NETWORK_NAME[n]} ainda não foi configurado.`);
  return { id: e.id, secret: e.secret };
}

/* ---------------- Login ---------------- */

export interface Tokens {
  access: string;
  refresh: string | null;
  /** quando o acesso vence */
  expiresAt: Date | null;
  refreshExpiresAt: Date | null;
}
export interface Profile { externalId: string; name: string; avatarUrl: string | null }

const X_SCOPES = "tweet.read tweet.write users.read media.write offline.access";
const IG_SCOPES = "instagram_business_basic,instagram_business_content_publish";
const TT_SCOPES = "user.info.basic,video.publish";

export const pkce = () => {
  const verifier = crypto.randomBytes(48).toString("base64url");
  return { verifier, challenge: crypto.createHash("sha256").update(verifier).digest("base64url") };
};

/** Endereço da tela de login da rede. */
export function authorizeUrl(n: Network, state: string, challenge: string): string {
  const { id } = creds(n);
  const u =
    n === "x"
      ? new URL("https://x.com/i/oauth2/authorize")
      : n === "instagram"
        ? new URL("https://www.instagram.com/oauth/authorize")
        : new URL("https://www.tiktok.com/v2/auth/authorize/");
  u.searchParams.set(n === "tiktok" ? "client_key" : "client_id", id);
  u.searchParams.set("redirect_uri", callbackUrl(n));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", n === "x" ? X_SCOPES : n === "instagram" ? IG_SCOPES : TT_SCOPES);
  u.searchParams.set("state", state);
  if (n === "x") {
    u.searchParams.set("code_challenge", challenge);
    u.searchParams.set("code_challenge_method", "S256");
  }
  return u.toString();
}

const after = (seconds: unknown) => (Number(seconds) > 0 ? new Date(Date.now() + Number(seconds) * 1000) : null);

async function json(res: Response, n: Network, what: string): Promise<Record<string, unknown>> {
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    /* resposta sem JSON */
  }
  if (!res.ok) {
    const detail = errorText(body) || `erro ${res.status}`;
    console.warn(`[social] ${n} ${what}: ${res.status} ${detail}`);
    const auth = res.status === 401 || /token|oauth|expired|invalid_grant|access_token_invalid/i.test(detail);
    throw new SocialError(auth ? `O ${NETWORK_NAME[n]} recusou o acesso. Conecte o perfil de novo.` : `O ${NETWORK_NAME[n]} recusou: ${detail}`, auth);
  }
  return body;
}
function errorText(b: Record<string, unknown>): string {
  const e = b.error as Record<string, unknown> | string | undefined;
  if (typeof e === "string") return String(b.error_description || e);
  if (e && typeof e === "object") return String(e.message || e.error_user_msg || e.code || "");
  if (Array.isArray(b.errors) && b.errors[0]) return String((b.errors[0] as Record<string, unknown>).message || "");
  return String(b.detail || b.title || b.error_message || "");
}

/** Troca o código do login pelos tokens e lê o perfil conectado. */
export async function exchangeCode(n: Network, code: string, verifier: string): Promise<{ tokens: Tokens; profile: Profile }> {
  const { id, secret } = creds(n);
  if (n === "x") {
    const t = await json(
      await fetch("https://api.x.com/2/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
        body: new URLSearchParams({ code, grant_type: "authorization_code", redirect_uri: callbackUrl(n), code_verifier: verifier }),
      }),
      n,
      "token",
    );
    const tokens = { access: String(t.access_token), refresh: t.refresh_token ? String(t.refresh_token) : null, expiresAt: after(t.expires_in), refreshExpiresAt: null };
    const me = (await json(await fetch("https://api.x.com/2/users/me?user.fields=profile_image_url", { headers: { Authorization: `Bearer ${tokens.access}` } }), n, "perfil")).data as Record<string, unknown>;
    return { tokens, profile: { externalId: String(me.id), name: `@${me.username}`, avatarUrl: me.profile_image_url ? String(me.profile_image_url) : null } };
  }
  if (n === "instagram") {
    const raw = await json(
      await fetch("https://api.instagram.com/oauth/access_token", {
        method: "POST",
        body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "authorization_code", redirect_uri: callbackUrl(n), code }),
      }),
      n,
      "token",
    );
    const short = (Array.isArray(raw.data) ? raw.data[0] : raw) as Record<string, unknown>;
    // O acesso curto vale 1 hora: troca pelo de 60 dias
    const u = new URL("https://graph.instagram.com/access_token");
    u.search = new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: secret, access_token: String(short.access_token) }).toString();
    const long = await json(await fetch(u), n, "token longo");
    const tokens = { access: String(long.access_token), refresh: null, expiresAt: after(long.expires_in), refreshExpiresAt: null };
    const me = await json(await fetch(`https://graph.instagram.com/me?fields=user_id,username,profile_picture_url&access_token=${encodeURIComponent(tokens.access)}`), n, "perfil");
    return { tokens, profile: { externalId: String(me.user_id || short.user_id), name: `@${me.username}`, avatarUrl: me.profile_picture_url ? String(me.profile_picture_url) : null } };
  }
  const t = await json(
    await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_key: id, client_secret: secret, code, grant_type: "authorization_code", redirect_uri: callbackUrl(n) }),
    }),
    n,
    "token",
  );
  if (!t.access_token) throw new SocialError(`O TikTok recusou o login: ${errorText(t) || "sem acesso"}.`);
  const tokens = { access: String(t.access_token), refresh: t.refresh_token ? String(t.refresh_token) : null, expiresAt: after(t.expires_in), refreshExpiresAt: after(t.refresh_expires_in) };
  const me = await json(await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url", { headers: { Authorization: `Bearer ${tokens.access}` } }), n, "perfil");
  const user = ((me.data as Record<string, unknown>)?.user || {}) as Record<string, unknown>;
  return { tokens, profile: { externalId: String(user.open_id || t.open_id), name: String(user.display_name || "TikTok"), avatarUrl: user.avatar_url ? String(user.avatar_url) : null } };
}

/** Renova o acesso. O X e o TikTok devolvem um refresh novo a cada vez; o Instagram renova o próprio acesso (60 dias). */
export async function refreshTokens(n: Network, t: Tokens): Promise<Tokens> {
  const { id, secret } = creds(n);
  if (n === "instagram") {
    const r = await json(await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(t.access)}`), n, "renovar");
    return { access: String(r.access_token), refresh: null, expiresAt: after(r.expires_in), refreshExpiresAt: null };
  }
  if (!t.refresh) throw new SocialError(`O acesso ao ${NETWORK_NAME[n]} venceu. Conecte o perfil de novo.`, true);
  const r =
    n === "x"
      ? await json(
          await fetch("https://api.x.com/2/oauth2/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
            body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh }),
          }),
          n,
          "renovar",
        )
      : await json(
          await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ client_key: id, client_secret: secret, grant_type: "refresh_token", refresh_token: t.refresh }),
          }),
          n,
          "renovar",
        );
  if (!r.access_token) throw new SocialError(`O acesso ao ${NETWORK_NAME[n]} venceu. Conecte o perfil de novo.`, true);
  return {
    access: String(r.access_token),
    refresh: r.refresh_token ? String(r.refresh_token) : t.refresh,
    expiresAt: after(r.expires_in),
    refreshExpiresAt: after(r.refresh_expires_in) ?? t.refreshExpiresAt,
  };
}

/** Precisa renovar antes de usar? X e TikTok: faltando menos de 5 min. Instagram: faltando menos de 10 dias (e com mais de 1 dia de vida). */
export function needsRefresh(n: Network, t: Tokens, now = Date.now()): boolean {
  if (!t.expiresAt) return false;
  const left = t.expiresAt.getTime() - now;
  return n === "instagram" ? left < 10 * 86_400_000 && left < 59 * 86_400_000 : left < 5 * 60_000;
}

/* ---------------- Publicação ---------------- */

export interface Publish {
  /** Imagens: os endereços públicos (do próprio WebGran) e o arquivo, para o X */
  images: { url: string; load: () => Promise<Buffer> }[];
  caption: string;
}
export interface Published { url: string | null; id: string | null; note?: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function publish(n: Network, access: string, accountId: string, p: Publish): Promise<Published> {
  if (n === "x") return publishX(access, p);
  if (n === "instagram") return publishInstagram(access, accountId, p);
  return publishTikTok(access, p);
}

async function publishX(access: string, p: Publish): Promise<Published> {
  if (p.caption.length > MAX_TEXT.x) throw new SocialError(`O X aceita até ${MAX_TEXT.x} caracteres.`);
  const ids: string[] = [];
  for (const img of p.images.slice(0, MAX_IMAGES.x)) {
    const form = new FormData();
    form.append("media", new Blob([new Uint8Array(await img.load())], { type: "image/jpeg" }), "imagem.jpg");
    form.append("media_category", "tweet_image");
    const r = await json(await fetch("https://api.x.com/2/media/upload", { method: "POST", headers: { Authorization: `Bearer ${access}` }, body: form }), "x", "imagem");
    const id = (r.data as Record<string, unknown>)?.id ?? r.media_id_string ?? r.id;
    if (!id) throw new SocialError("O X não devolveu a imagem enviada.");
    ids.push(String(id));
  }
  const r = await json(
    await fetch("https://api.x.com/2/tweets", {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: p.caption, ...(ids.length ? { media: { media_ids: ids } } : {}) }),
    }),
    "x",
    "post",
  );
  const id = String((r.data as Record<string, unknown>)?.id || "");
  return { id, url: id ? `https://x.com/i/web/status/${id}` : null };
}

const IG = "https://graph.instagram.com/v23.0";
async function igContainer(access: string, accountId: string, params: Record<string, string>): Promise<string> {
  const r = await json(await fetch(`${IG}/${accountId}/media`, { method: "POST", body: new URLSearchParams({ ...params, access_token: access }) }), "instagram", "preparar");
  const id = String(r.id || "");
  // A imagem é baixada pelo Instagram: espera ficar pronta (geralmente poucos segundos)
  for (let i = 0; i < 10; i++) {
    const s = await json(await fetch(`${IG}/${id}?fields=status_code&access_token=${encodeURIComponent(access)}`), "instagram", "situação");
    if (s.status_code === "FINISHED" || !s.status_code) return id;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new SocialError("O Instagram não aceitou a imagem. Use JPEG entre o formato 4:5 e 1,91:1.");
    await sleep(2000);
  }
  throw new SocialError("O Instagram demorou para processar a imagem. Tente de novo.");
}
async function publishInstagram(access: string, accountId: string, p: Publish): Promise<Published> {
  const imgs = p.images.slice(0, MAX_IMAGES.instagram);
  const creation =
    imgs.length === 1
      ? await igContainer(access, accountId, { image_url: imgs[0].url, caption: p.caption })
      : await igContainer(access, accountId, {
          media_type: "CAROUSEL",
          caption: p.caption,
          children: (await Promise.all(imgs.map((img) => igContainer(access, accountId, { image_url: img.url, is_carousel_item: "true" })))).join(","),
        });
  const r = await json(await fetch(`${IG}/${accountId}/media_publish`, { method: "POST", body: new URLSearchParams({ creation_id: creation, access_token: access }) }), "instagram", "publicar");
  const id = String(r.id || "");
  let url: string | null = null;
  try {
    const m = await json(await fetch(`${IG}/${id}?fields=permalink&access_token=${encodeURIComponent(access)}`), "instagram", "link");
    url = m.permalink ? String(m.permalink) : null;
  } catch {
    /* o post saiu; só não veio o link */
  }
  return { id, url };
}

/** Sem a auditoria do TikTok, o post só pode sair como privado. Depois de aprovado, ligue TIKTOK_PUBLIC=1 na Vercel. */
async function publishTikTok(access: string, p: Publish): Promise<Published> {
  const auth = { Authorization: `Bearer ${access}`, "Content-Type": "application/json; charset=UTF-8" };
  const info = await json(await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", { method: "POST", headers: auth }), "tiktok", "perfil");
  const options = ((info.data as Record<string, unknown>)?.privacy_level_options || []) as string[];
  const privacy = process.env.TIKTOK_PUBLIC === "1" && options.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : "SELF_ONLY";
  const [first, ...rest] = p.caption.split("\n");
  const r = await json(
    await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        post_info: { title: first.slice(0, 90), description: (rest.join("\n").trim() || p.caption).slice(0, MAX_TEXT.tiktok), privacy_level: privacy, disable_comment: false, auto_add_music: true },
        source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: p.images.slice(0, MAX_IMAGES.tiktok).map((i) => i.url) },
        post_mode: "DIRECT_POST",
        media_type: "PHOTO",
      }),
    }),
    "tiktok",
    "publicar",
  );
  const publishId = String((r.data as Record<string, unknown>)?.publish_id || "");
  // O TikTok baixa as imagens e publica sozinho: confere por alguns segundos (depois segue sozinho lá)
  for (let i = 0; i < 3 && publishId; i++) {
    await sleep(3000);
    const s = await json(
      await fetch("https://open.tiktokapis.com/v2/post/publish/status/fetch/", { method: "POST", headers: auth, body: JSON.stringify({ publish_id: publishId }) }),
      "tiktok",
      "situação",
    );
    const d = (s.data || {}) as Record<string, unknown>;
    if (d.status === "FAILED") throw new SocialError(`O TikTok não publicou: ${d.fail_reason || "motivo não informado"}.`);
    if (d.status === "PUBLISH_COMPLETE") break;
  }
  return { id: publishId, url: null, note: privacy === "SELF_ONLY" ? "Publicado como privado (o app do TikTok ainda não foi aprovado)." : undefined };
}
