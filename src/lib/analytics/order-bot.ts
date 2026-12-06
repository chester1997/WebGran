import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { orderItems, orders, products } from "@/db/schema";

/**
 * De qual bot é uma venda — regra única para a dashboard, o filtro por bot e a página do bot.
 *
 * A venda é do bot onde ela aconteceu, mesmo que o produto (ou o carrossel) seja de outro bot:
 * 1. origin_bot_id: bot onde o cliente comprou (todo pedido novo grava);
 * 2. owner_bot_id: pedidos antigos que só gravaram o bot dono;
 * 3. bot do produto: pedidos bem antigos, sem nenhum dos dois.
 */
export type BotAttributableOrder = {
  originBotId?: string | null;
  ownerBotId?: string | null;
  items?: Array<{ product?: { botId?: string | null } | null } | null> | null;
};

export function orderBotId(o: BotAttributableOrder): string | null {
  if (o.originBotId) return o.originBotId;
  if (o.ownerBotId) return o.ownerBotId;
  for (const it of o.items || []) if (it?.product?.botId) return it.product.botId;
  return null;
}

export function orderBelongsToBot(o: BotAttributableOrder, botId: string): boolean {
  return orderBotId(o) === botId;
}

/** Mesma regra em SQL, para filtrar a tabela orders por bot. */
export function orderBotSql(botId: string): SQL {
  return or(
    eq(orders.originBotId, botId),
    and(isNull(orders.originBotId), eq(orders.ownerBotId, botId)),
    and(
      isNull(orders.originBotId),
      isNull(orders.ownerBotId),
      sql`EXISTS (
        SELECT 1 FROM ${orderItems} oi
        JOIN ${products} p ON oi.product_id = p.id
        WHERE oi.order_id = ${orders.id} AND p.bot_id = ${botId}
      )`
    )
  )!;
}
