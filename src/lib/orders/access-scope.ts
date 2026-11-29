import { sql, type SQL } from "drizzle-orm";
import { accesses } from "@/db/schema";

/**
 * Liberação por bot: o acesso vale no bot onde o pedido foi feito.
 * Acesso sem pedido (liberado à mão) ou de pedido antigo sem bot registrado continua valendo em todos os bots.
 * Sem bot (loja web) = sem filtro.
 */
export function accessInBot(botId: string | null | undefined): SQL | undefined {
  if (!botId) return undefined;
  return sql`(${accesses.orderId} IS NULL OR EXISTS (
    SELECT 1 FROM "orders" o WHERE o."id" = ${accesses.orderId} AND (o."origin_bot_id" IS NULL OR o."origin_bot_id" = ${botId})
  ))`;
}
