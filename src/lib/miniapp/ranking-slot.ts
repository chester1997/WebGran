import { db } from "@/db";
import { productCarousels } from "@/db/schema";
import { and, asc, desc, eq, type SQL } from "drizzle-orm";

/**
 * Posição do Top 15 na tela inicial. `position` do Top 15 = quantos carrosséis (na ordem do painel,
 * contando os ocultos) vêm antes dele; 0 = antes de todos (padrão). Devolve os ids que ficam antes.
 */
export async function carouselIdsBeforeRanking(storeId: string, scope: SQL | undefined, rankingPosition: number | null | undefined): Promise<Set<string>> {
  const k = Math.max(0, Math.floor(rankingPosition || 0));
  if (k === 0) return new Set();
  try {
    const all = await db.query.productCarousels.findMany({
      where: and(eq(productCarousels.storeId, storeId), eq(productCarousels.isRanking, false), scope),
      orderBy: [asc(productCarousels.position), desc(productCarousels.createdAt)],
      columns: { id: true },
    });
    return new Set(all.slice(0, k).map((c) => c.id));
  } catch {
    return new Set();
  }
}
