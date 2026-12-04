import { db } from "@/db";
import { orderItems, orders, products, stores } from "@/db/schema";
import { and, desc, gte, inArray, lt, sql, type SQL } from "drizzle-orm";

import { TOP_PRODUCTS_PERIODS, type TopProductRow, type TopProductsPeriod } from "./top-products-shared";

export { TOP_PRODUCTS_PERIODS, type TopProductRow, type TopProductsPeriod };

const PAID = ["paid", "fulfilled"];
const DAY = 24 * 60 * 60 * 1000;

export function parseTopProductsPeriod(v: unknown): TopProductsPeriod {
  return TOP_PRODUCTS_PERIODS.some((p) => p.value === v) ? (v as TopProductsPeriod) : "30d";
}

/** Início do período; "Hoje" começa à meia-noite de Brasília. */
function periodRange(period: TopProductsPeriod): { start: Date | null; prevStart: Date | null } {
  const now = Date.now();
  if (period === "all") return { start: null, prevStart: null };
  if (period === "today") {
    const brNow = new Date(now - 3 * 60 * 60 * 1000);
    const start = new Date(Date.UTC(brNow.getUTCFullYear(), brNow.getUTCMonth(), brNow.getUTCDate()) + 3 * 60 * 60 * 1000);
    return { start, prevStart: new Date(start.getTime() - DAY) };
  }
  const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  const start = new Date(now - days * DAY);
  return { start, prevStart: new Date(start.getTime() - days * DAY) };
}

/** Produtos mais vendidos de todas as lojas (pedidos pagos), agrupados por produto. */
export async function getTopProducts(period: TopProductsPeriod, limit = 500): Promise<TopProductRow[]> {
  const { start, prevStart } = periodRange(period);
  const saleAt = sql`coalesce(${orders.paidAt}, ${orders.createdAt})`;

  const conds: SQL[] = [inArray(orders.status, PAID)];
  if (start) conds.push(gte(saleAt, start.toISOString()));

  const qty = sql<number>`coalesce(sum(${orderItems.quantity}), 0)`;
  const rows = await db
    .select({
      productId: products.id,
      title: products.title,
      coverUrl: products.coverUrl,
      price: products.price,
      status: products.status,
      storeId: stores.id,
      storeName: stores.name,
      quantity: qty,
      orders: sql<number>`count(distinct ${orders.id})`,
      buyers: sql<number>`count(distinct ${orders.customerId})`,
      revenue: sql<number>`coalesce(sum(cast(${orderItems.total} as numeric)), 0)`,
      lastSaleAt: sql<Date | string | null>`max(${saleAt})`,
    })
    .from(orderItems)
    .innerJoin(orders, sql`${orders.id} = ${orderItems.orderId}`)
    .innerJoin(products, sql`${products.id} = ${orderItems.productId}`)
    .innerJoin(stores, sql`${stores.id} = ${products.storeId}`)
    .where(and(...conds))
    .groupBy(products.id, stores.id)
    .orderBy(desc(qty))
    .limit(limit);

  const prev = new Map<string, number>();
  if (start && prevStart && rows.length) {
    const prevRows = await db
      .select({ productId: orderItems.productId, quantity: qty })
      .from(orderItems)
      .innerJoin(orders, sql`${orders.id} = ${orderItems.orderId}`)
      .where(
        and(
          inArray(orders.status, PAID),
          gte(saleAt, prevStart.toISOString()),
          lt(saleAt, start.toISOString()),
          inArray(
            orderItems.productId,
            rows.map((r) => r.productId)
          )
        )
      )
      .groupBy(orderItems.productId);
    for (const r of prevRows) if (r.productId) prev.set(r.productId, Number(r.quantity) || 0);
  }

  return rows.map((r) => ({
    productId: r.productId,
    title: r.title,
    coverUrl: r.coverUrl,
    price: Number(r.price) || 0,
    status: r.status,
    storeId: r.storeId,
    storeName: r.storeName,
    quantity: Number(r.quantity) || 0,
    orders: Number(r.orders) || 0,
    buyers: Number(r.buyers) || 0,
    revenue: Number(r.revenue) || 0,
    lastSaleAt: r.lastSaleAt ? new Date(r.lastSaleAt).toISOString() : null,
    previousQuantity: start ? prev.get(r.productId) ?? 0 : null,
  }));
}
