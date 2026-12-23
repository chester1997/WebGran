import { sql } from "drizzle-orm";
import { rows } from "@/lib/integrations/db-util";

/**
 * Rede de segurança das vendas. O aviso do gateway (webhook) pode se perder: site fora do ar, gateway instável,
 * erro no meio da entrega. Sem isto, quem pagou e fechou o Mini App ficava sem o acesso até voltar na tela do Pix.
 *
 * - Pedido pendente: pergunta ao gateway se o Pix foi pago. Só o gateway confirma o pagamento, nunca este código.
 * - Pedido pago sem entrega: tenta entregar de novo (a entrega é idempotente e não duplica acesso).
 */
export interface ReconcileResult {
  checked: number;
  recovered: string[];
  redelivered: string[];
  errors: number;
}

async function pool<T>(items: T[], size: number, deadline: number, run: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length && Date.now() < deadline) await run(items[i++]);
    })
  );
}

export async function reconcilePayments(opts: { budgetMs?: number; sweepOld?: boolean } = {}): Promise<ReconcileResult> {
  const deadline = Date.now() + (opts.budgetMs ?? 12_000);
  const result: ReconcileResult = { checked: 0, recovered: [], redelivered: [], errors: 0 };

  // O Pix do Mercado Pago vale 24h: olhamos as últimas 26h. A varredura antiga (até 30 dias) pega um pedaço por hora
  // (os pedidos criados naquela hora do dia), então cada um é conferido uma vez por dia.
  const window = opts.sweepOld
    ? sql`created_at BETWEEN now() - interval '30 days' AND now() - interval '26 hours' AND extract(hour FROM created_at) = extract(hour FROM now())`
    : sql`created_at BETWEEN now() - interval '26 hours' AND now() - interval '2 minutes'`;
  const pending = await rows(sql`
    SELECT id FROM orders
    WHERE status = 'pending' AND payment_id IS NOT NULL AND payment_method IS NOT NULL AND ${window}
    ORDER BY created_at DESC LIMIT 120`);

  const { syncOrderWithMercadoPago } = await import("./order-sync"); // atende Mercado Pago, PushinPay e SyncPay
  await pool(pending.map((r) => String(r.id)), 4, deadline, async (id) => {
    try {
      result.checked++;
      const r = await syncOrderWithMercadoPago(id);
      if (r?.status === "paid") result.recovered.push(id);
    } catch (err) {
      result.errors++;
      console.warn(`[reconcilePayments] Pedido ${id}:`, (err as Error)?.message);
    }
  });

  const stuck = await rows(sql`
    SELECT o.id FROM orders o
    WHERE o.status = 'paid' AND o.payment_id IS NOT NULL AND o.payment_method IS NOT NULL
      AND o.paid_at BETWEEN now() - interval '48 hours' AND now() - interval '3 minutes'
      AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)
      AND (
        NOT EXISTS (SELECT 1 FROM accesses a WHERE a.order_id = o.id)
        OR EXISTS (
          SELECT 1 FROM accesses a WHERE a.order_id = o.id AND (
            a.delivery_status = 'PENDING'
            OR (a.delivery_status LIKE 'PROCESSING%' AND a.updated_at < now() - interval '2 minutes')
            OR (a.delivery_status = 'FAILED' AND a.confirmation_sent_at IS NULL)
          )
        )
      )
    ORDER BY o.paid_at DESC LIMIT 10`);

  if (stuck.length > 0) {
    const { AccessDeliveryService } = await import("@/lib/delivery/access-delivery-service");
    await pool(stuck.map((r) => String(r.id)), 2, deadline, async (id) => {
      try {
        const res = await AccessDeliveryService.processOrderDelivery(id);
        if (AccessDeliveryService.isOrderFullyDelivered(res)) result.redelivered.push(id);
      } catch (err) {
        result.errors++;
        console.warn(`[reconcilePayments] Entrega ${id}:`, (err as Error)?.message);
      }
    });
  }

  if (result.recovered.length || result.redelivered.length || result.errors) {
    console.log("[reconcilePayments]", JSON.stringify(result));
  }
  return result;
}
