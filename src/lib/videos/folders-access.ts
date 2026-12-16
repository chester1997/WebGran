import { isOwnerUser } from "@/lib/bots/owner-guard";

/**
 * Pastas na biblioteca e temporadas no produto: liberadas para todos os vendedores.
 * Para voltar a ser só da conta proprietária, troque para false.
 */
export const VIDEO_FOLDERS_RELEASED: boolean = true;

export function videoFoldersAllowed(user?: { id?: string; email?: string | null } | null): boolean {
  if (!user || !user.id) return false;
  return VIDEO_FOLDERS_RELEASED || isOwnerUser(user);
}
