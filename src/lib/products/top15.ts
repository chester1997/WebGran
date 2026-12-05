import { db } from "@/db";
import { carouselProducts, productBotVisibility, productCarousels } from "@/db/schema";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

const MAX = 15;

/**
 * Top 15 que o Mini App mostra em cada bot onde o produto aparece:
 * o do próprio bot, se existir; senão o da loja toda (criado se ainda não houver).
 */
async function rankingCarouselsForProduct(storeId: string, productId: string, create: boolean): Promise<string[]> {
  const [vis, rankings] = await Promise.all([
    db.query.productBotVisibility.findMany({
      where: and(eq(productBotVisibility.productId, productId), eq(productBotVisibility.storeId, storeId)),
      columns: { botId: true },
    }),
    db.query.productCarousels.findMany({
      where: and(eq(productCarousels.storeId, storeId), eq(productCarousels.isRanking, true)),
      columns: { id: true, botId: true },
      orderBy: [asc(productCarousels.createdAt)],
    }),
  ]);
  const byBot = new Map<string, string>();
  let storeWide: string | null = null;
  for (const r of rankings) {
    if (r.botId) {
      if (!byBot.has(r.botId)) byBot.set(r.botId, r.id);
    } else if (!storeWide) storeWide = r.id;
  }

  const ids = new Set<string>();
  let needsStoreWide = vis.length === 0;
  for (const v of vis) {
    const own = byBot.get(v.botId);
    if (own) ids.add(own);
    else needsStoreWide = true;
  }
  if (needsStoreWide) {
    if (!storeWide && create) {
      const [created] = await db
        .insert(productCarousels)
        .values({
          storeId,
          name: "Top 15 Hoje",
          isRanking: true,
          botId: null,
          indicatorType: "ICON",
          iconName: "Trophy",
          iconColor: "#FFD700",
          position: 0,
          status: "active",
        })
        .returning({ id: productCarousels.id });
      storeWide = created.id;
    }
    if (storeWide) ids.add(storeWide);
  }
  return Array.from(ids);
}

/** O produto está em algum Top 15 da loja? */
export async function isProductInTop15(storeId: string, productId: string): Promise<boolean> {
  const rows = await db
    .select({ id: carouselProducts.id })
    .from(carouselProducts)
    .innerJoin(productCarousels, eq(productCarousels.id, carouselProducts.carouselId))
    .where(and(eq(carouselProducts.productId, productId), eq(productCarousels.storeId, storeId), eq(productCarousels.isRanking, true)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Liga/desliga o produto no Top 15 dos bots onde ele aparece.
 * Ao entrar: vira o nº 1; se passar de 15, o último sai.
 */
export async function setProductInTop15(storeId: string, productId: string, on: boolean): Promise<void> {
  if (!on) {
    const rankings = await db.query.productCarousels.findMany({
      where: and(eq(productCarousels.storeId, storeId), eq(productCarousels.isRanking, true)),
      columns: { id: true },
    });
    if (rankings.length === 0) return;
    await db
      .delete(carouselProducts)
      .where(and(eq(carouselProducts.productId, productId), inArray(carouselProducts.carouselId, rankings.map((r) => r.id))));
    return;
  }

  const carouselIds = await rankingCarouselsForProduct(storeId, productId, true);
  for (const carouselId of carouselIds) {
    const already = await db.query.carouselProducts.findFirst({
      where: and(eq(carouselProducts.carouselId, carouselId), eq(carouselProducts.productId, productId)),
      columns: { id: true },
    });
    if (already) continue;

    await db
      .update(carouselProducts)
      .set({ position: sql`${carouselProducts.position} + 1` })
      .where(eq(carouselProducts.carouselId, carouselId));
    await db.insert(carouselProducts).values({ carouselId, productId, position: 0 });

    const items = await db.query.carouselProducts.findMany({
      where: eq(carouselProducts.carouselId, carouselId),
      columns: { id: true },
      orderBy: [asc(carouselProducts.position), desc(carouselProducts.createdAt)],
    });
    const extra = items.slice(MAX).map((i) => i.id);
    if (extra.length > 0) await db.delete(carouselProducts).where(inArray(carouselProducts.id, extra));
  }
}

/** Ids dos produtos da loja que estão em algum Top 15 */
export async function top15ProductIds(storeId: string): Promise<Set<string>> {
  const rows = await db
    .select({ productId: carouselProducts.productId })
    .from(carouselProducts)
    .innerJoin(productCarousels, eq(productCarousels.id, carouselProducts.carouselId))
    .where(and(eq(productCarousels.storeId, storeId), eq(productCarousels.isRanking, true)));
  return new Set(rows.map((r) => r.productId));
}

