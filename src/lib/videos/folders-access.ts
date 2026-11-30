import { isOwnerUser } from "@/lib/bots/owner-guard";

/**
 * Pastas na biblioteca e temporadas no produto: primeiro só na conta proprietária.
 * Para liberar para todos os vendedores, troque para true.
 */
export const VIDEO_FOLDERS_RELEASED = false;

export function videoFoldersAllowed(user?: { id?: string; email?: string | null } | null): boolean {
  if (!user || !user.id) return false;
  return VIDEO_FOLDERS_RELEASED || isOwnerUser(user);
}
