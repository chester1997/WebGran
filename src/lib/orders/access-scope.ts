import { sql, type SQL } from "drizzle-orm";
import { accesses } from "@/db/schema";

/**
 * Liberação por bot: o acesso vale só no bot onde o pedido foi feito.
 * - Pedido com bot registrado: vale só nesse bot.
 * - Pedido antigo sem bot registrado: vale só nos bots que já existiam quando ele foi pago
 *   (um bot criado depois, mesmo com os produtos copiados, não herda essas compras).
 * - Acesso sem pedido (liberado à mão pelo vendedor) continua valendo em todos os bots.
 * Sem bot (loja web) = sem filtro.
 */
export function accessInBot(botId: string | null | undefined): SQL | undefined {
  if (!botId) return undefined;
  return sql`(${accesses.orderId} IS NULL OR EXISTS (
    SELECT 1 FROM "orders" o WHERE o."id" = ${accesses.orderId} AND (
      o."origin_bot_id" = ${botId}
      OR (o."origin_bot_id" IS NULL AND o."created_at" >= (SELECT b."created_at" FROM "telegram_bots" b WHERE b."id" = ${botId}))
    )
  ))`;
}
