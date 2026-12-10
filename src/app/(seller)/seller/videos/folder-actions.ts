"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore, getCurrentUser } from "@/lib/auth";
import { videoFoldersAllowed } from "@/lib/videos/folders-access";
import { LOCKED_MESSAGE } from "@/lib/plans/plans";
import { planLocks } from "@/lib/plans/plan-service";
import * as Folders from "@/lib/videos/folder-service";
import type { LibraryFolders } from "@/lib/videos/folder-service";

type R<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

async function ctx() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Faça login novamente.");
  if (!videoFoldersAllowed(user)) throw new Error("Recurso indisponível.");
  if (await planLocks(user.id)) throw new Error(LOCKED_MESSAGE);
  const store = await getCurrentStore();
  if (!store) throw new Error("Loja não encontrada.");
  return store.id;
}

async function run<T>(fn: (storeId: string) => Promise<T>, revalidate = false): Promise<R<T>> {
  try {
    const data = await fn(await ctx());
    if (revalidate) revalidatePath("/seller/videos");
    return { ok: true, data };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Não foi possível concluir agora.";
    if (!(err instanceof Folders.FolderTablesMissingError)) console.error("[video-folders]", msg);
    return { ok: false, error: msg };
  }
}

const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

/** Mostra pastas e temporadas só para quem pode usar (hoje: a conta proprietária). */
export async function videoFoldersAvailableAction(): Promise<boolean> {
  try {
    return videoFoldersAllowed(await getCurrentUser());
  } catch {
    return false;
  }
}

export async function listFoldersAction(): Promise<R<LibraryFolders>> {
  return run((storeId) => Folders.listLibraryFolders(storeId));
}

export async function createFolderAction(name: string, parentId: string | null): Promise<R<string>> {
  return run((storeId) => Folders.createFolder(storeId, { name: String(name ?? ""), parentId: isId(parentId) ? parentId : null }));
}

export async function renameFolderAction(folderId: string, name: string): Promise<R<void>> {
  if (!isId(folderId)) return { ok: false, error: "Pasta inválida." };
  return run((storeId) => Folders.renameFolder(storeId, folderId, String(name ?? "")));
}

export async function deleteFolderAction(folderId: string): Promise<R<void>> {
  if (!isId(folderId)) return { ok: false, error: "Pasta inválida." };
  return run((storeId) => Folders.deleteFolder(storeId, folderId));
}

export async function moveVideosAction(videoIds: string[], folderId: string | null): Promise<R<number>> {
  const ids = (Array.isArray(videoIds) ? videoIds : []).filter(isId);
  return run((storeId) => Folders.moveVideosToFolder(storeId, ids, isId(folderId) ? folderId : null));
}

export async function moveFoldersAction(folderIds: string[], parentId: string | null): Promise<R<number>> {
  const ids = (Array.isArray(folderIds) ? folderIds : []).filter(isId).slice(0, 300);
  return run((storeId) => Folders.moveFoldersToFolder(storeId, ids, isId(parentId) ? parentId : null));
}

/** Envio de pasta: cria (ou reaproveita) as subpastas e devolve caminho → id. */
export async function ensureFolderPathsAction(parentId: string | null, paths: string[][]): Promise<R<Record<string, string>>> {
  const list = (Array.isArray(paths) ? paths : []).filter((p) => Array.isArray(p)).map((p) => p.map((n) => String(n ?? "")));
  return run((storeId) => Folders.ensureFolderPaths(storeId, isId(parentId) ? parentId : null, list));
}
