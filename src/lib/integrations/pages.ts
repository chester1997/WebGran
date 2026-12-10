import { sql } from "drizzle-orm";
import { num, rows, str } from "./db-util";
import type { BotOption, EventKind, Provider, TrackingRow, WebhookRow } from "./shared";

export async function listBotOptions(storeId: string): Promise<BotOption[]> {
  const list = await rows(sql`SELECT id, username FROM telegram_bots WHERE store_id = ${storeId} ORDER BY created_at`);
  return list.map((r) => ({ id: String(r.id), label: `@${String(r.username).replace(/^@/, "")}` }));
}

export async function listTracking(storeId: string): Promise<TrackingRow[]> {
  const list = await rows(sql`
    SELECT t.id, t.scope, t.provider, t.external_id, t.active,
      count(d.id) FILTER (WHERE d.status = 'success') AS sent,
      count(d.id) FILTER (WHERE d.status = 'failed') AS failed,
      (array_agg(d.last_error ORDER BY d.updated_at DESC) FILTER (WHERE d.id IS NOT NULL))[1] AS last_error
    FROM tracking_integrations t LEFT JOIN integration_deliveries d ON d.integration_id = t.id
    WHERE t.store_id = ${storeId} GROUP BY t.id`);
  return list.map((r) => ({
    id: String(r.id), scope: String(r.scope), provider: String(r.provider) as Provider, externalId: str(r.external_id),
    active: r.active === true, sent: num(r.sent), failed: num(r.failed), lastError: str(r.last_error),
  }));
}

export async function listWebhooks(storeId: string): Promise<WebhookRow[]> {
  const list = await rows(sql`
    SELECT w.id, w.name, w.url, w.events, w.active,
      count(d.id) FILTER (WHERE d.status = 'success') AS sent,
      count(d.id) FILTER (WHERE d.status = 'failed') AS failed
    FROM seller_webhooks w LEFT JOIN integration_deliveries d ON d.webhook_id = w.id
    WHERE w.store_id = ${storeId} GROUP BY w.id ORDER BY w.created_at DESC`);
  return list.map((r) => ({
    id: String(r.id), name: String(r.name), url: String(r.url), events: (Array.isArray(r.events) ? r.events : []) as EventKind[],
    active: r.active === true, sent: num(r.sent), failed: num(r.failed),
  }));
}
