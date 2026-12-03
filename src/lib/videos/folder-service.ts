import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { productVideoSeasons, productVideos, products, videoFolderItems, videoFolders } from "@/db/schema";
import { cleanSeason, folderAndDescendants, type FolderNode } from "./seasons";

/**
 * Pastas da Biblioteca de Vídeos e temporadas dos episódios.
 * Enquanto a migration 0043 não roda, tudo devolve "sem pastas / 1ª temporada" e nada quebra.
 */

export const FOLDERS_MIGRATION = "0043_video_folders_seasons.sql";
const MAX_FOLDERS = 300;

export class FolderTablesMissingError extends Error {
  constructor() {
    super(`Falta rodar a migração ${FOLDERS_MIGRATION} no banco para usar pastas e temporadas.`);
  }
}

export function isMissingTable(err: unknown) {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = e?.code || e?.cause?.code;
  const msg = `${e?.message || ""} ${e?.cause?.message || ""}`;
  return code === "42P01" || /relation .*(video_folders|video_folder_items|product_video_seasons).* does not exist/i.test(msg);
}

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (isMissingTable(err)) throw new FolderTablesMissingError();
    throw err;
  }
}

const cleanName = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 60);

export interface LibraryFolders {
  ready: boolean;
  folders: FolderNode[];
  /** videoId → folderId */
  items: Record<string, string>;
}

export async function listLibraryFolders(storeId: string): Promise<LibraryFolders> {
  try {
    const [folders, items] = await Promise.all([
      db
        .select({ id: videoFolders.id, parentId: videoFolders.parentId, name: videoFolders.name, position: videoFolders.position })
        .from(videoFolders)
        .where(eq(videoFolders.storeId, storeId)),
      db.select({ videoId: videoFolderItems.videoId, folderId: videoFolderItems.folderId }).from(videoFolderItems).where(eq(videoFolderItems.storeId, storeId)),
    ]);
    return { ready: true, folders, items: Object.fromEntries(items.map((i) => [i.videoId, i.folderId])) };
  } catch (err) {
    if (!isMissingTable(err)) console.warn("[video-folders] Falha ao listar:", (err as Error)?.message);
    return { ready: !isMissingTable(err), folders: [], items: {} };
  }
}

async function ownFolder(storeId: string, folderId: string) {
  const [f] = await db
    .select({ id: videoFolders.id, parentId: videoFolders.parentId })
    .from(videoFolders)
    .where(and(eq(videoFolders.id, folderId), eq(videoFolders.storeId, storeId)))
    .limit(1);
  if (!f) throw new Error("Pasta não encontrada.");
  return f;
}

export async function createFolder(storeId: string, input: { name: string; parentId?: string | null }) {
  return guard(async () => {
    const name = cleanName(input.name);
    if (!name) throw new Error("Dê um nome à pasta.");
    const parentId = input.parentId || null;
    if (parentId) await ownFolder(storeId, parentId);
    const all = await db.select({ id: videoFolders.id }).from(videoFolders).where(eq(videoFolders.storeId, storeId));
    if (all.length >= MAX_FOLDERS) throw new Error(`Limite de ${MAX_FOLDERS} pastas atingido.`);
    const [row] = await db.insert(videoFolders).values({ storeId, parentId, name, position: all.length }).returning({ id: videoFolders.id });
    return row.id;
  });
}

export async function renameFolder(storeId: string, folderId: string, name: string) {
  return guard(async () => {
    const n = cleanName(name);
    if (!n) throw new Error("O nome não pode ficar vazio.");
    await ownFolder(storeId, folderId);
    await db.update(videoFolders).set({ name: n, updatedAt: new Date() }).where(eq(videoFolders.id, folderId));
  });
}

/** Apaga a pasta e as subpastas. Os vídeos NÃO são apagados: voltam para a raiz da biblioteca. */
export async function deleteFolder(storeId: string, folderId: string) {
  return guard(async () => {
    await ownFolder(storeId, folderId);
    const all = await db.select({ id: videoFolders.id, parentId: videoFolders.parentId, name: videoFolders.name, position: videoFolders.position }).from(videoFolders).where(eq(videoFolders.storeId, storeId));
    const ids = Array.from(folderAndDescendants(all, folderId));
    await db.delete(videoFolderItems).where(and(eq(videoFolderItems.storeId, storeId), inArray(videoFolderItems.folderId, ids)));
    await db.delete(videoFolders).where(and(eq(videoFolders.storeId, storeId), inArray(videoFolders.id, ids)));
  });
}

/** Move vídeos para uma pasta (ou para a raiz com folderId = null). */
export async function moveVideosToFolder(storeId: string, videoIds: string[], folderId: string | null) {
  return guard(async () => {
    const ids = Array.from(new Set(videoIds.filter(Boolean))).slice(0, 500);
    if (!ids.length) return 0;
    if (folderId) await ownFolder(storeId, folderId);
    const own = await db
      .select({ id: productVideos.id })
      .from(productVideos)
      .where(and(eq(productVideos.storeId, storeId), inArray(productVideos.id, ids)));
    const valid = own.map((v) => v.id);
    if (!valid.length) return 0;
    await db.delete(videoFolderItems).where(and(eq(videoFolderItems.storeId, storeId), inArray(videoFolderItems.videoId, valid)));
    if (folderId) await db.insert(videoFolderItems).values(valid.map((videoId) => ({ videoId, storeId, folderId })));
    return valid.length;
  });
}

/**
 * Move pastas (com tudo o que há dentro) para outra pasta, ou para a raiz com parentId = null.
 * Uma pasta não pode ir para dentro dela mesma nem de uma subpasta dela.
 */
export async function moveFoldersToFolder(storeId: string, folderIds: string[], parentId: string | null) {
  return guard(async () => {
    const all = await db
      .select({ id: videoFolders.id, parentId: videoFolders.parentId, name: videoFolders.name, position: videoFolders.position })
      .from(videoFolders)
      .where(eq(videoFolders.storeId, storeId));
    const byId = new Map(all.map((f) => [f.id, f]));
    if (parentId && !byId.has(parentId)) throw new Error("Pasta de destino não encontrada.");
    // Se uma pasta e uma subpasta dela foram escolhidas juntas, basta mover a de cima
    const picked = new Set(Array.from(new Set(folderIds)).filter((id) => byId.has(id)));
    const ids = Array.from(picked).filter((id) => {
      let p = byId.get(id)?.parentId ?? null;
      while (p) {
        if (picked.has(p)) return false;
        p = byId.get(p)?.parentId ?? null;
      }
      return true;
    });
    if (!ids.length) return 0;
    if (parentId) {
      for (const id of ids) {
        if (folderAndDescendants(all, id).has(parentId)) {
          throw new Error(`Não dá para mover “${byId.get(id)?.name}” para dentro dela mesma.`);
        }
      }
    }
    const toMove = ids.filter((id) => (byId.get(id)?.parentId ?? null) !== parentId);
    if (!toMove.length) return 0;
    const siblings = all.filter((f) => (f.parentId ?? null) === parentId).length;
    let pos = siblings;
    for (const id of toMove) {
      await db
        .update(videoFolders)
        .set({ parentId, position: pos++, updatedAt: new Date() })
        .where(and(eq(videoFolders.id, id), eq(videoFolders.storeId, storeId)));
    }
    return toMove.length;
  });
}

/* ---------------- Temporadas ---------------- */

/** videoId → temporada. Sem a tabela (ou sem linha), vale a 1ª. */
export async function getProductSeasons(storeId: string, productId: string): Promise<Map<string, number>> {
  try {
    const rows = await db
      .select({ videoId: productVideoSeasons.videoId, season: productVideoSeasons.season })
      .from(productVideoSeasons)
      .where(and(eq(productVideoSeasons.storeId, storeId), eq(productVideoSeasons.productId, productId)));
    return new Map(rows.map((r) => [r.videoId, cleanSeason(r.season)]));
  } catch (err) {
    if (!isMissingTable(err)) console.warn("[video-seasons] Falha ao ler:", (err as Error)?.message);
    return new Map();
  }
}

/**
 * Grava a temporada de cada episódio do produto. Só a 1ª temporada não precisa de linha,
 * então um produto com tudo na 1ª fica sem nenhuma (igual a antes).
 */
export async function saveProductSeasons(storeId: string, productId: string, seasons: Record<string, unknown>) {
  const entries = Object.entries(seasons || {}).filter(([id]) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 2000);
  try {
    const [p] = await db.select({ id: products.id }).from(products).where(and(eq(products.id, productId), eq(products.storeId, storeId))).limit(1);
    if (!p) throw new Error("Produto não encontrado.");
    await db.delete(productVideoSeasons).where(and(eq(productVideoSeasons.storeId, storeId), eq(productVideoSeasons.productId, productId)));
    const rows = entries
      .map(([videoId, s]) => ({ storeId, productId, videoId, season: cleanSeason(s) }))
      .filter((r) => r.season > 1);
    if (!rows.length) return 0;
    const own = await db
      .select({ id: productVideos.id })
      .from(productVideos)
      .where(and(eq(productVideos.storeId, storeId), inArray(productVideos.id, rows.map((r) => r.videoId))));
    const ok = new Set(own.map((v) => v.id));
    const valid = rows.filter((r) => ok.has(r.videoId));
    if (valid.length) await db.insert(productVideoSeasons).values(valid);
    return valid.length;
  } catch (err) {
    // Sem a migração: o produto salva normalmente, só sem temporadas.
    if (isMissingTable(err)) {
      if (entries.some(([, s]) => cleanSeason(s) > 1)) console.warn("[video-seasons] Migração 0043 pendente: temporadas não salvas.");
      return 0;
    }
    throw err;
  }
}

/**
 * Envio de pasta do computador: garante o caminho de pastas (ex.: ["Amor em Seul", "Temporada 1"])
 * dentro de `parentId`, reaproveitando pastas com o mesmo nome. Devolve caminho → id da pasta final.
 */
export async function ensureFolderPaths(storeId: string, parentId: string | null, paths: string[][]): Promise<Record<string, string>> {
  return guard(async () => {
    if (parentId) await ownFolder(storeId, parentId);
    const all = await db
      .select({ id: videoFolders.id, parentId: videoFolders.parentId, name: videoFolders.name })
      .from(videoFolders)
      .where(eq(videoFolders.storeId, storeId));
    let count = all.length;
    const key = (p: string | null, n: string) => `${p ?? "root"}|${n.toLowerCase()}`;
    const index = new Map(all.map((f) => [key(f.parentId, f.name), f.id]));
    const out: Record<string, string> = {};

    for (const raw of paths.slice(0, 200)) {
      const names = raw.map(cleanName).filter(Boolean).slice(0, 6);
      if (!names.length) continue;
      let cur = parentId;
      for (const name of names) {
        const k = key(cur, name);
        let id = index.get(k);
        if (!id) {
          if (count >= MAX_FOLDERS) throw new Error(`Limite de ${MAX_FOLDERS} pastas atingido.`);
          const [row] = await db.insert(videoFolders).values({ storeId, parentId: cur, name, position: count++ }).returning({ id: videoFolders.id });
          id = row.id;
          index.set(k, id);
        }
        cur = id;
      }
      out[raw.join("/")] = cur as string;
    }
    return out;
  });
}
