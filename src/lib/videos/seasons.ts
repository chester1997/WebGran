/**
 * Regras puras de pastas e temporadas (sem banco): usadas no painel, no servidor e nos testes.
 */

export interface FolderNode {
  id: string;
  parentId: string | null;
  name: string;
  position: number;
}

export interface SeasonEpisode {
  id: string;
  season?: number | null;
  position?: number | null;
}

/** Número do episódio no nome: "EP 03", "Ep.3", "Episódio 12", "T1E05", "S01E05", "Capítulo 7", "- 08". */
export function episodeNumber(title: string): number | null {
  const t = String(title || "");
  const patterns = [
    /\b[st]\s*\d{1,2}\s*e(?:p)?\s*(\d{1,4})\b/i,
    /(?:^|[^a-zà-ú])(?:ep(?:is[oó]dio)?s?|cap(?:[ií]tulo)?|parte|part)\.?\s*#?\s*(\d{1,4})\b/i,
    /(?:^|[\s\-–_#])(\d{1,4})\s*$/,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) return Number(m[1]);
  }
  return null;
}

const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

/** Ordena pelo número do episódio no nome; sem número, pela ordem natural do nome. */
export function sortByEpisode<T extends { title: string; createdAt?: string | Date | null }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const na = episodeNumber(a.title);
    const nb = episodeNumber(b.title);
    if (na !== null && nb !== null && na !== nb) return na - nb;
    if (na !== null && nb === null) return -1;
    if (na === null && nb !== null) return 1;
    return collator.compare(a.title, b.title);
  });
}

/** Ordena pastas: posição e depois nome natural ("Temporada 2" antes de "Temporada 10"). */
export function sortFolders<T extends { name: string; position?: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || collator.compare(a.name, b.name));
}

export function childFolders(folders: FolderNode[], parentId: string | null) {
  return sortFolders(folders.filter((f) => (f.parentId ?? null) === parentId));
}

/** Caminho da raiz até a pasta (para o "Biblioteca › Doramas › Amor em Seul"). */
export function folderPath(folders: FolderNode[], id: string | null): FolderNode[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: FolderNode[] = [];
  let cur = id ? byId.get(id) : undefined;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

/** A pasta e todas as subpastas (ids). */
export function folderAndDescendants(folders: FolderNode[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
      out.add(f.id);
      grew = true;
    }
  }
  return out;
}

/**
 * "Importar pasta da série": cada subpasta (em ordem) vira uma temporada; os vídeos soltos
 * na própria pasta viram uma temporada também (a primeira, se houver). Pasta sem subpastas = 1 temporada.
 * As temporadas começam em `startSeason`.
 */
export function buildSeasonImport<V extends { id: string; title: string; folderId: string | null }>(
  folders: FolderNode[],
  videos: V[],
  folderId: string,
  startSeason = 1
): Array<{ videoId: string; season: number }> {
  const groups: V[][] = [];
  const own = videos.filter((v) => v.folderId === folderId);
  if (own.length) groups.push(own);
  for (const sub of childFolders(folders, folderId)) {
    const ids = folderAndDescendants(folders, sub.id);
    const inSub = videos.filter((v) => v.folderId && ids.has(v.folderId));
    if (inSub.length) groups.push(inSub);
  }
  const out: Array<{ videoId: string; season: number }> = [];
  groups.forEach((g, i) => {
    for (const v of sortByEpisode(g)) out.push({ videoId: v.id, season: startSeason + i });
  });
  return out;
}

/** Temporada válida (1–50). */
export function cleanSeason(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 50 ? n : 1;
}

/** Ordena episódios por temporada e depois pela posição. */
export function sortBySeason<T extends SeasonEpisode>(list: T[]): T[] {
  return [...list]
    .map((v, i) => ({ v, i }))
    .sort((a, b) => cleanSeason(a.v.season) - cleanSeason(b.v.season) || (a.v.position ?? a.i) - (b.v.position ?? b.i) || a.i - b.i)
    .map((x) => x.v);
}

/** Lista de temporadas existentes, em ordem: [1, 2, 3]. */
export function seasonList(list: SeasonEpisode[]): number[] {
  return Array.from(new Set(list.map((v) => cleanSeason(v.season)))).sort((a, b) => a - b);
}

export const seasonLabel = (n: number) => `${n}ª Temporada`;
