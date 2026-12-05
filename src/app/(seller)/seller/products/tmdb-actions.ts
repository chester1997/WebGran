"use server";

import { getCurrentUser } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { getTmdbDetails, searchTmdb, tmdbConfigured, type TmdbKind, type TmdbResult } from "@/lib/tmdb";

/** "Buscar no TMDB" — em teste: só a conta proprietária. */
async function allowed(): Promise<boolean> {
  try {
    return isOwnerUser(await getCurrentUser());
  } catch {
    return false;
  }
}

function friendly(err: unknown): string {
  const m = (err as Error)?.message || "";
  if (m === "TMDB_NOT_CONFIGURED") return "Falta a chave do TMDB (TMDB_READ_ACCESS_TOKEN) nas variáveis de ambiente.";
  if (m === "TMDB_UNAUTHORIZED") return "O TMDB recusou a chave. Copie de novo o Token de Leitura (eyJ...) ou a Chave da API no TMDB, cole na Vercel sem espaços e faça o Redeploy.";
  return "Não foi possível falar com o TMDB agora. Tente de novo.";
}

export async function tmdbAvailableAction(): Promise<{ available: boolean; configured: boolean }> {
  const ok = await allowed();
  return { available: ok, configured: ok && tmdbConfigured() };
}

export async function tmdbSearchAction(query: string): Promise<{ ok: true; results: TmdbResult[] } | { ok: false; error: string }> {
  if (!(await allowed())) return { ok: false, error: "Recurso indisponível." };
  try {
    return { ok: true, results: await searchTmdb(String(query || "")) };
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }
}

export async function tmdbDetailsAction(
  kind: TmdbKind,
  id: number
): Promise<{ ok: true; item: TmdbResult } | { ok: false; error: string }> {
  if (!(await allowed())) return { ok: false, error: "Recurso indisponível." };
  if ((kind !== "movie" && kind !== "tv") || !Number.isFinite(Number(id))) return { ok: false, error: "Título inválido." };
  try {
    return { ok: true, item: await getTmdbDetails(kind, Number(id)) };
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }
}
