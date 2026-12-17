import { storeLocked } from "@/lib/plans/plan-service";
import { after } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { flowPurchases, orders, storeSessions, telegramBots } from "@/db/schema";
import { decrypt } from "@/lib/encryption";
import type { PlanFeature } from "@/lib/plans/plans";
import { num, rows, str, type Row } from "./db-util";
import { sendToProvider, type EventPayload } from "./senders";
import { cleanParams, RETRY_MINUTES, START_PREFIX, type EventKind, type Provider, type TrackingParams } from "./shared";
import { sendWebhook, type SendResult } from "./webhook-http";

/**
 * Motor das Integrações. Cada evento entra numa fila no banco (uma vez só por pedido/lead) e é
 * enviado depois da resposta; o que falhar volta a ser tentado pelo cron. Nada aqui derruba
 * uma venda: todas as funções públicas engolem o erro e só avisam no log.
 */

function runLater(fn: () => Promise<unknown>) {
  const safe = () => fn().catch((e) => console.warn("[integrations] envio:", (e as Error)?.message));
  try {
    after(safe);
  } catch {
    void safe(); // fora de uma requisição; se o processo acabar, o cron reenvia
  }
}

/** O que esta loja usa. A maioria não usa nada: uma consulta só e acabou. */
async function inUse(storeId: string): Promise<{ targets: boolean; links: boolean }> {
  const [r] = await rows(sql`
    SELECT EXISTS(SELECT 1 FROM seller_webhooks WHERE store_id = ${storeId} AND active)
        OR EXISTS(SELECT 1 FROM tracking_integrations WHERE store_id = ${storeId} AND active) AS targets,
      EXISTS(SELECT 1 FROM tracking_links WHERE store_id = ${storeId}) AS links`);
  return { targets: r?.targets === true, links: r?.links === true };
}

interface Click { id: string; linkId: string; linkName: string; params: TrackingParams; at: number }

/** Último clique rastreado deste cliente, nos 30 dias antes de agora. */
async function lastClick(storeId: string, telegramUserId: string): Promise<Click | null> {
  const [r] = await rows(sql`
    SELECT c.id, c.link_id, c.params, l.name, extract(epoch FROM c.created_at) * 1000 AS at
    FROM tracking_clicks c JOIN tracking_links l ON l.id = c.link_id
    WHERE c.store_id = ${storeId} AND c.telegram_user_id = ${telegramUserId} AND c.started_at > now() - interval '30 days'
    ORDER BY c.started_at DESC LIMIT 1`);
  if (!r) return null;
  const params = (r.params || {}) as Record<string, unknown>;
  return { id: String(r.id), linkId: String(r.link_id), linkName: String(r.name), params: cleanParams((k) => params[k]), at: Math.floor(num(r.at)) };
}

/** UTMs do último clique do cliente (usado também pelo rastreamento do Meus Fluxos). */
export async function trackingParamsFor(storeId: string, telegramUserId: string): Promise<TrackingParams | null> {
  try {
    return (await lastClick(storeId, telegramUserId))?.params ?? null;
  } catch {
    return null;
  }
}

/** Grava o evento e cria uma entrega por destino, tudo numa consulta só. Repetido não entra de novo. */
async function enqueue(storeId: string, kind: EventKind, dedupe: string, scope: string, payload: EventPayload, locked: PlanFeature[]) {
  await rows(sql`
    WITH ev AS (
      INSERT INTO integration_events (store_id, kind, dedupe_key, payload)
      VALUES (${storeId}, ${kind}, ${dedupe}, ${JSON.stringify(payload)}::jsonb)
      ON CONFLICT (store_id, dedupe_key) DO NOTHING RETURNING id
    ), targets AS (
      SELECT id AS webhook_id, NULL::uuid AS integration_id FROM seller_webhooks
      WHERE store_id = ${storeId} AND active AND events @> ${JSON.stringify([kind])}::jsonb AND ${!locked.includes("webhooks")}
      UNION ALL
      SELECT NULL::uuid, id FROM (
        SELECT DISTINCT ON (provider) id, provider FROM tracking_integrations
        WHERE store_id = ${storeId} AND active AND scope IN ('all', ${scope}) AND ${!locked.includes("tracking")}
        ORDER BY provider, (scope = 'all')
      ) t WHERE NOT (${kind}::text = 'lead' AND provider = 'utmify')
    )
    INSERT INTO integration_deliveries (event_id, store_id, webhook_id, integration_id)
    SELECT ev.id, ${storeId}::uuid, targets.webhook_id, targets.integration_id FROM ev, targets`);
}

/** /start de um cliente: liga o clique do anúncio à pessoa e, no primeiro contato, dispara "Novo lead". */
export async function onBotStart(input: {
  storeId: string;
  bot: { id: string; username: string };
  user: { id: string | number; first_name?: string | null; last_name?: string | null; username?: string | null };
  startPayload: string;
  isFirstStart: boolean;
}): Promise<void> {
  try {
    const { storeId, bot } = input;
    const uid = String(input.user.id);
    const code = input.startPayload.startsWith(START_PREFIX) ? input.startPayload.slice(START_PREFIX.length) : "";
    if (!code && !input.isFirstStart) return;
    // Recursos fora do plano do vendedor não registram nem enviam nada
    const locked = await storeLocked(storeId);
    if (code && !locked.includes("links")) {
      await rows(sql`
        UPDATE tracking_clicks SET telegram_user_id = ${uid}, started_at = now()
        WHERE code = ${code} AND store_id = ${storeId} AND (telegram_user_id IS NULL OR telegram_user_id = ${uid})`);
    }
    if (!input.isFirstStart) return;
    const use = await inUse(storeId);
    if (!use.targets) return;
    const click = use.links && !locked.includes("links") ? await lastClick(storeId, uid) : null;
    await enqueue(storeId, "lead", `lead:${bot.id}:${uid}`, bot.id, {
      bot: { id: bot.id, username: bot.username },
      customer: { telegram_id: uid, name: [input.user.first_name, input.user.last_name].filter(Boolean).join(" "), username: input.user.username || null },
      order: null,
      tracking: click?.params || {},
      link: click?.linkName || null,
      clicked_at: click?.at ?? null,
    }, locked);
    runLater(() => processDeliveries({ storeId }));
  } catch (e) {
    console.warn("[integrations] lead:", (e as Error)?.message);
  }
}

/** Pedido gerado (Pix criado) ou pagamento aprovado. Pode ser chamada mais de uma vez para o mesmo pedido. */
export async function onOrderEvent(kind: "order_created" | "payment_approved", orderId: string): Promise<void> {
  try {
    const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId), with: { customer: true, items: { with: { product: true, combo: true } } } });
    if (!order) return;
    const storeId = order.storeId;
    // Reentrega de uma venda antiga não é venda nova
    if (kind === "payment_approved" && order.paidAt && Date.now() - order.paidAt.getTime() > 48 * 3600_000) return;
    const use = await inUse(storeId);
    if (!use.targets && !use.links) return;
    const locked = await storeLocked(storeId);

    const customer = order.customer;
    const uid = customer?.telegramUserId || "";
    const click = use.links && !locked.includes("links") && uid ? await lastClick(storeId, uid) : null;
    const total = Number(order.total) || 0;

    if (click && kind === "payment_approved") {
      await rows(sql`
        INSERT INTO tracking_conversions (order_id, link_id, click_id, amount_cents)
        VALUES (${order.id}, ${click.linkId}, ${click.id}, ${Math.round(total * 100)})
        ON CONFLICT (order_id) DO NOTHING`);
    }
    if (!use.targets) return;

    const isWeb = uid.startsWith("web:");
    const botId = order.originBotId || order.ownerBotId;
    const bot = !isWeb && botId ? await db.query.telegramBots.findFirst({ where: eq(telegramBots.id, botId), columns: { id: true, username: true } }) : null;

    let tracking = click?.params;
    if (!tracking && order.sessionId) {
      // Loja Web e Mini App: UTMs que vieram no endereço da visita
      const s = await db.query.storeSessions.findFirst({ where: eq(storeSessions.id, order.sessionId) });
      if (s && s.storeId === storeId) {
        tracking = cleanParams((k) => ({ utm_source: s.utmSource, utm_medium: s.utmMedium, utm_campaign: s.utmCampaign, utm_content: s.utmContent, utm_term: s.utmTerm })[k]);
      }
    }

    let items = order.items.map((i) => ({
      id: i.productId || i.comboId || i.id,
      name: i.product?.title || i.combo?.title || "Produto",
      quantity: i.quantity,
      price: Number(i.unitPrice) || 0,
    }));
    if (!items.length) {
      const [p] = await db.select({ id: flowPurchases.planId, name: flowPurchases.planName }).from(flowPurchases).where(eq(flowPurchases.orderId, order.id)).limit(1);
      items = [{ id: p?.id || order.id, name: p?.name || "Plano", quantity: 1, price: total }];
    }

    await enqueue(storeId, kind, `${kind}:${order.id}`, isWeb ? "web" : bot?.id || "all", {
      bot: bot ? { id: bot.id, username: bot.username } : null,
      customer: customer ? { telegram_id: uid, name: [customer.firstName, customer.lastName].filter(Boolean).join(" "), username: customer.username } : null,
      order: {
        id: order.id,
        total,
        currency: order.currency,
        payment_method: order.pixQrCode ? "pix" : "credit_card",
        created_at: order.createdAt.toISOString(),
        paid_at: kind === "payment_approved" ? (order.paidAt || new Date()).toISOString() : null,
        items,
      },
      tracking: tracking || {},
      link: click?.linkName || null,
      clicked_at: click?.at ?? null,
    }, locked);
    runLater(() => processDeliveries({ storeId }));
  } catch (e) {
    console.warn(`[integrations] ${kind}:`, (e as Error)?.message);
  }
}

/** Corpo do webhook: o conteúdo do evento, sem o que é só de uso interno. */
export function webhookBody(kind: string, eventId: string, timeMs: number, payload: EventPayload) {
  const { clicked_at: _internal, ...rest } = payload;
  void _internal;
  return { event: kind, id: eventId, time: timeMs, ...rest };
}

async function deliver(r: Row): Promise<SendResult> {
  const kind = String(r.kind) as EventKind;
  const payload = r.payload as EventPayload;
  const at = Math.floor(num(r.at));
  try {
    if (r.webhook_id) {
      if (r.w_active !== true) return { ok: false, status: null, error: "Webhook desligado." };
      return await sendWebhook(String(r.url), decrypt(String(r.secret_encrypted)), kind, String(r.id), webhookBody(kind, String(r.event_id), at * 1000, payload));
    }
    if (r.t_active !== true) return { ok: false, status: null, error: "Conta desligada." };
    return await sendToProvider(String(r.provider) as Provider, decrypt(String(r.token_encrypted)), str(r.external_id), kind, String(r.store_id), payload, at);
  } catch (e) {
    console.warn("[integrations] entrega:", (e as Error)?.message);
    return { ok: false, status: null, error: "Erro interno ao enviar." };
  }
}

/** Envia o que está na fila. A trava no banco impede que dois processos mandem a mesma entrega. */
export async function processDeliveries(opts: { storeId?: string; limit?: number } = {}): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  const claimed = await rows(sql`
    UPDATE integration_deliveries SET status = 'sending', attempts = attempts + 1, next_attempt_at = now() + interval '2 minutes', updated_at = now()
    WHERE id IN (
      SELECT id FROM integration_deliveries
      WHERE status IN ('pending', 'sending') AND next_attempt_at <= now()
      ${opts.storeId ? sql`AND store_id = ${opts.storeId}` : sql``}
      ORDER BY next_attempt_at LIMIT ${opts.limit ?? 20} FOR UPDATE SKIP LOCKED
    ) RETURNING id`);
  if (!claimed.length) return out;
  const list = await rows(sql`
    SELECT d.id, d.event_id, d.store_id, d.webhook_id, d.attempts, e.kind, e.payload, extract(epoch FROM e.created_at) AS at,
      w.url, w.secret_encrypted, w.active AS w_active, t.provider, t.external_id, t.token_encrypted, t.active AS t_active
    FROM integration_deliveries d JOIN integration_events e ON e.id = d.event_id
    LEFT JOIN seller_webhooks w ON w.id = d.webhook_id
    LEFT JOIN tracking_integrations t ON t.id = d.integration_id
    WHERE d.id IN (${sql.join(claimed.map((c) => sql`${String(c.id)}`), sql`, `)})`);
  await Promise.all(
    list.map(async (r) => {
      const res = await deliver(r);
      out[res.ok ? "sent" : "failed"]++;
      const wait = RETRY_MINUTES[num(r.attempts) - 1];
      const status = res.ok ? "success" : wait ? "pending" : "failed";
      await rows(sql`
        UPDATE integration_deliveries SET status = ${status}, last_status = ${res.status}, last_error = ${res.error},
          next_attempt_at = now() + ${wait || 0}::float8 * interval '1 minute', updated_at = now()
        WHERE id = ${String(r.id)}`);
    })
  );
  return out;
}

/** Limpeza diária: eventos com mais de 90 dias saem (o histórico de vendas fica). */
export async function cleanupIntegrationEvents(): Promise<void> {
  await rows(sql`DELETE FROM integration_events WHERE created_at < now() - interval '90 days'`);
  await rows(sql`DELETE FROM tracking_clicks WHERE telegram_user_id IS NULL AND created_at < now() - interval '180 days'`);
}

