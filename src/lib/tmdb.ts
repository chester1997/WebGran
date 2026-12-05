/* eslint-disable @typescript-eslint/no-explicit-any -- JSON externo do TMDB, lido campo a campo */
/**
 * Busca de filmes, séries e doramas no TMDB (themoviedb.org), só no servidor.
 * Chave: TMDB_READ_ACCESS_TOKEN (token v4 "API Read Access Token") ou TMDB_API_KEY (chave v3).
 */

const BASE = "https://api.themoviedb.org/3";
export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

export type TmdbKind = "movie" | "tv";

export type TmdbResult = {
  id: number;
  kind: TmdbKind;
  title: string;
  originalTitle: string;
  year: string | null;
  posterPath: string | null;
  overview: string;
  countries: string[];
};

export function tmdbConfigured(): boolean {
  return Boolean(process.env.TMDB_READ_ACCESS_TOKEN?.trim() || process.env.TMDB_API_KEY?.trim());
}

function clean(v: string | undefined): string {
  return (v || "").trim().replace(/^["']|["']$/g, "").replace(/^Bearer\s+/i, "").trim();
}

/** Aceita o token (eyJ...) ou a chave v3 (32 caracteres) em qualquer uma das duas variáveis */
function credentials(): { token: string | null; key: string | null } {
  const values = [clean(process.env.TMDB_READ_ACCESS_TOKEN), clean(process.env.TMDB_API_KEY)].filter(Boolean);
  const token = values.find((v) => v.startsWith("eyJ")) || null;
  const key = values.find((v) => /^[a-f0-9]{32}$/i.test(v)) || null;
  return { token, key };
}

async function tmdbFetch(path: string, params: Record<string, string>, auth: { token?: string; key?: string }) {
  const qs = new URLSearchParams(params);
  if (auth.key) qs.set("api_key", auth.key);
  return fetch(`${BASE}${path}?${qs.toString()}`, {
    headers: { Accept: "application/json", ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
}

async function tmdbGet(path: string, params: Record<string, string>): Promise<any> {
  const { token, key } = credentials();
  if (!token && !key) {
    const raw = clean(process.env.TMDB_READ_ACCESS_TOKEN) || clean(process.env.TMDB_API_KEY);
    if (!raw) throw new Error("TMDB_NOT_CONFIGURED");
    // Formato desconhecido: tenta como token e depois como chave
    let res = await tmdbFetch(path, params, { token: raw });
    if (res.status === 401) res = await tmdbFetch(path, params, { key: raw });
    if (res.status === 401) throw new Error("TMDB_UNAUTHORIZED");
    if (!res.ok) throw new Error(`TMDB_HTTP_${res.status}`);
    return res.json();
  }
  let res = await tmdbFetch(path, params, token ? { token } : { key: key! });
  if (res.status === 401 && token && key) res = await tmdbFetch(path, params, { key });
  if (res.status === 401) throw new Error("TMDB_UNAUTHORIZED");
  if (!res.ok) throw new Error(`TMDB_HTTP_${res.status}`);
  return res.json();
}

function mapItem(r: any, kind: TmdbKind): TmdbResult {
  const date: string = (kind === "movie" ? r.release_date : r.first_air_date) || "";
  return {
    id: Number(r.id),
    kind,
    title: String((kind === "movie" ? r.title : r.name) || ""),
    originalTitle: String((kind === "movie" ? r.original_title : r.original_name) || ""),
    year: date ? date.slice(0, 4) : null,
    posterPath: r.poster_path || null,
    overview: String(r.overview || ""),
    countries: Array.isArray(r.origin_country) ? r.origin_country.map(String) : [],
  };
}

/** Filmes e séries (doramas são séries no TMDB), em português. */
export async function searchTmdb(query: string): Promise<TmdbResult[]> {
  const q = query.trim().slice(0, 120);
  if (q.length < 2) return [];
  const data = await tmdbGet("/search/multi", { query: q, language: "pt-BR", include_adult: "false", page: "1" });
  const list: any[] = Array.isArray(data?.results) ? data.results : [];
  return list
    .filter((r) => r?.media_type === "movie" || r?.media_type === "tv")
    .map((r) => mapItem(r, r.media_type as TmdbKind))
    .filter((r) => r.title)
    .slice(0, 20);
}

/** Detalhes para preencher o produto: sinopse em português (ou em inglês, se não houver). */
export async function getTmdbDetails(kind: TmdbKind, id: number): Promise<TmdbResult> {
  const path = `/${kind}/${Math.trunc(id)}`;
  const pt = await tmdbGet(path, { language: "pt-BR" });
  const item = mapItem(pt, kind);
  if (kind === "movie" && !item.countries.length && Array.isArray(pt?.production_countries)) {
    item.countries = pt.production_countries.map((c: any) => String(c?.iso_3166_1 || "")).filter(Boolean);
  }
  if (!item.overview.trim()) {
    try {
      const en = await tmdbGet(path, { language: "en-US" });
      item.overview = String(en?.overview || "");
    } catch {}
  }
  if (!item.posterPath) {
    // Sem pôster em português: usa o original
    try {
      const imgs = await tmdbGet(`${path}/images`, { include_image_language: "pt,en,null" });
      const first = Array.isArray(imgs?.posters) ? imgs.posters[0] : null;
      if (first?.file_path) item.posterPath = first.file_path;
    } catch {}
  }
  return item;
}

/** Caminho de imagem do TMDB seguro para repassar ("/abc123.jpg") */
export function isTmdbImagePath(p: unknown): p is string {
  return typeof p === "string" && /^\/[A-Za-z0-9_-]{5,80}\.(jpg|jpeg|png|webp)$/.test(p);
}
