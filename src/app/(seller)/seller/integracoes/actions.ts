"use server";

import crypto from "crypto";
import { sql } from "drizzle-orm";
import { getCurrentStore } from "@/lib/auth";
import { verifyPlatformV2ActionAccess } from "@/lib/bots/owner-guard";
import { decrypt, encrypt } from "@/lib/encryption";
import { LOCKED_MESSAGE, type PlanFeature } from "@/lib/plans/plans";
import { planLocks } from "@/lib/plans/plan-service";
import { num, rows, str } from "@/lib/integrations/db-util";
import { processDeliveries } from "@/lib/integrations/events";
import { randomCode } from "@/lib/integrations/links";
import { cleanParams, isEventKind, PROVIDERS, UTM_KEYS, type DeliveryRow, type Provider } from "@/lib/integrations/shared";
import { parseWebhookUrl, sendWebhook } from "@/lib/integrations/webhook-http";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Erro com texto feito para o vendedor ler. */
class Invalid extends Error {}

/** Vendedor logado (com o recurso no plano), sempre na própria loja. */
async function run<T extends object>(feature: PlanFeature, fn: (storeId: string) => Promise<T>): Promise<Res<T>> {
  try {
    const access = await verifyPlatformV2ActionAccess();
    if (!access.authorized) return { ok: false, error: access.error || "Sem permissão." };
    if (await planLocks(access.user?.id, feature)) return { ok: false, error: LOCKED_MESSAGE };
    const store = await getCurrentStore();
    if (!store) return { ok: false, error: "Loja não encontrada." };
    return { ok: true, ...(await fn(store.id)) };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    console.error("[integracoes]", (e as Error)?.message);
    return { ok: false, error: "Não foi possível concluir. Confira se a migration 0050 já foi rodada." };
  }
}

const id = (v: unknown) => {
  if (!UUID.test(String(v))) throw new Invalid("Item inválido.");
  return String(v);
};
const text = (v: unknown, max: number, label: string) => {
  const s = String(v ?? "").trim().slice(0, max);
  if (!s) throw new Invalid(`Preencha: ${label}.`);
  return s;
};
async function ownBot(storeId: string, botId: unknown) {
  const b = id(botId);
  const [r] = await rows(sql`SELECT 1 FROM telegram_bots WHERE id = ${b} AND store_id = ${storeId}`);
  if (!r) throw new Invalid("Bot não encontrado na sua loja.");
  return b;
}

/* ---------------- Traqueamento ---------------- */

export async function saveTrackingAction(input: { provider: Provider; scope: string; externalId: string; token: string }) {
  return run("tracking", async (storeId) => {
    if (!PROVIDERS.includes(input.provider)) throw new Invalid("Plataforma inválida.");
    const scope = input.scope === "all" || input.scope === "web" ? input.scope : await ownBot(storeId, input.scope);
    const externalId = input.provider === "utmify" ? null : text(input.externalId, 64, "ID do pixel");
    if (externalId && !/^[A-Za-z0-9]+$/.test(externalId)) throw new Invalid("O ID do pixel tem só letras e números.");
    const token = String(input.token || "").trim().slice(0, 1000);
    if (token) {
      await rows(sql`
        INSERT INTO tracking_integrations (store_id, scope, provider, external_id, token_encrypted)
        VALUES (${storeId}, ${scope}, ${input.provider}, ${externalId}, ${encrypt(token)})
        ON CONFLICT (store_id, scope, provider) DO UPDATE SET external_id = EXCLUDED.external_id, token_encrypted = EXCLUDED.token_encrypted, active = true, updated_at = now()`);
    } else {
      const done = await rows(sql`
        UPDATE tracking_integrations SET external_id = ${externalId}, active = true, updated_at = now()
        WHERE store_id = ${storeId} AND scope = ${scope} AND provider = ${input.provider} RETURNING id`);
      if (!done.length) throw new Invalid("Preencha: token de acesso.");
    }
    return {};
  });
}

export async function removeTrackingAction(integrationId: string) {
  return run("tracking", async (storeId) => {
    await rows(sql`DELETE FROM tracking_integrations WHERE id = ${id(integrationId)} AND store_id = ${storeId}`);
    return {};
  });
}

/* ---------------- Links ---------------- */

export async function saveLinkAction(input: { id?: string; name: string; botId: string; utm: Record<string, string> }) {
  return run("links", async (storeId) => {
    const name = text(input.name, 80, "nome do link");
    const bot = await ownBot(storeId, input.botId);
    const all = cleanParams((k) => input.utm?.[k]);
    const utm = JSON.stringify(Object.fromEntries(UTM_KEYS.filter((k) => all[k]).map((k) => [k, all[k]])));
    if (input.id) {
      await rows(sql`
        UPDATE tracking_links SET name = ${name}, bot_id = ${bot}, utm = ${utm}::jsonb,
          use_backup = use_backup AND backup_bot_id IS DISTINCT FROM ${bot}::uuid,
          backup_bot_id = NULLIF(backup_bot_id, ${bot}::uuid)
        WHERE id = ${id(input.id)} AND store_id = ${storeId}`);
      return {};
    }
    const [c] = await rows(sql`SELECT count(*) AS n FROM tracking_links WHERE store_id = ${storeId}`);
    if (num(c?.n) >= 200) throw new Invalid("Limite de 200 links.");
    await rows(sql`INSERT INTO tracking_links (store_id, name, code, bot_id, utm) VALUES (${storeId}, ${name}, ${randomCode(7)}, ${bot}, ${utm}::jsonb)`);
    return {};
  });
}

export async function setLinkActiveAction(linkId: string, active: boolean) {
  return run("links", async (storeId) => {
    await rows(sql`UPDATE tracking_links SET active = ${Boolean(active)} WHERE id = ${id(linkId)} AND store_id = ${storeId}`);
    return {};
  });
}

export async function setLinkBackupAction(linkId: string, backupBotId: string | null, useBackup: boolean) {
  return run("links", async (storeId) => {
    const backup = backupBotId ? await ownBot(storeId, backupBotId) : null;
    const done = await rows(sql`
      UPDATE tracking_links SET backup_bot_id = ${backup}::uuid, use_backup = ${Boolean(backup && useBackup)}
      WHERE id = ${id(linkId)} AND store_id = ${storeId} AND bot_id IS DISTINCT FROM ${backup}::uuid RETURNING id`);
    if (!done.length) throw new Invalid("O bot reserva precisa ser diferente do principal.");
    return {};
  });
}

export async function deleteLinkAction(linkId: string) {
  return run("links", async (storeId) => {
    await rows(sql`DELETE FROM tracking_links WHERE id = ${id(linkId)} AND store_id = ${storeId}`);
    return {};
  });
}

/* ---------------- Webhooks ---------------- */

const health = (url: string, secret: string) => sendWebhook(url, secret, "health_check", crypto.randomUUID(), { event: "health_check", time: Date.now() });

export async function saveWebhookAction(input: { id?: string; name: string; url: string; events: string[] }) {
  return run("webhooks", async (storeId) => {
    const name = text(input.name, 80, "nome do webhook");
    const parsed = parseWebhookUrl(input.url);
    if (!parsed.ok) throw new Invalid(parsed.error);
    const url = parsed.url.href;
    const events = (Array.isArray(input.events) ? input.events : []).filter(isEventKind);
    if (!events.length) throw new Invalid("Escolha pelo menos um evento.");

    const cur = input.id ? (await rows(sql`SELECT url, secret_encrypted FROM seller_webhooks WHERE id = ${id(input.id)} AND store_id = ${storeId}`))[0] : null;
    if (input.id && !cur) throw new Invalid("Webhook não encontrado.");
    const secret = cur ? decrypt(String(cur.secret_encrypted)) : `whsec_${crypto.randomBytes(24).toString("hex")}`;
    if (!cur || cur.url !== url) {
      const h = await health(url, secret);
      if (!h.ok) throw new Invalid(`O teste de conexão falhou: ${h.error}`);
    }
    if (cur) {
      await rows(sql`UPDATE seller_webhooks SET name = ${name}, url = ${url}, events = ${JSON.stringify(events)}::jsonb WHERE id = ${input.id!} AND store_id = ${storeId}`);
    } else {
      const [c] = await rows(sql`SELECT count(*) AS n FROM seller_webhooks WHERE store_id = ${storeId}`);
      if (num(c?.n) >= 20) throw new Invalid("Limite de 20 webhooks.");
      await rows(sql`INSERT INTO seller_webhooks (store_id, name, url, events, secret_encrypted) VALUES (${storeId}, ${name}, ${url}, ${JSON.stringify(events)}::jsonb, ${encrypt(secret)})`);
    }
    return {};
  });
}

export async function setWebhookActiveAction(webhookId: string, active: boolean) {
  return run("webhooks", async (storeId) => {
    await rows(sql`UPDATE seller_webhooks SET active = ${Boolean(active)} WHERE id = ${id(webhookId)} AND store_id = ${storeId}`);
    return {};
  });
}

export async function deleteWebhookAction(webhookId: string) {
  return run("webhooks", async (storeId) => {
    await rows(sql`DELETE FROM seller_webhooks WHERE id = ${id(webhookId)} AND store_id = ${storeId}`);
    return {};
  });
}

export async function testWebhookAction(webhookId: string) {
  return run("webhooks", async (storeId) => {
    const [w] = await rows(sql`SELECT url, secret_encrypted FROM seller_webhooks WHERE id = ${id(webhookId)} AND store_id = ${storeId}`);
    if (!w) throw new Invalid("Webhook não encontrado.");
    const h = await health(String(w.url), decrypt(String(w.secret_encrypted)));
    if (!h.ok) throw new Invalid(`Teste falhou: ${h.error}`);
    return { status: h.status };
  });
}

/** Histórico e chave de assinatura de um webhook. */
export async function webhookDetailsAction(webhookId: string): Promise<Res<{ secret: string; deliveries: DeliveryRow[] }>> {
  return run("webhooks", async (storeId) => {
    const [w] = await rows(sql`SELECT secret_encrypted FROM seller_webhooks WHERE id = ${id(webhookId)} AND store_id = ${storeId}`);
    if (!w) throw new Invalid("Webhook não encontrado.");
    const list = await rows(sql`
      SELECT d.id, d.status, d.attempts, d.last_status, d.last_error, d.created_at, e.kind
      FROM integration_deliveries d JOIN integration_events e ON e.id = d.event_id
      WHERE d.webhook_id = ${webhookId} AND d.store_id = ${storeId} ORDER BY d.created_at DESC LIMIT 50`);
    return {
      secret: decrypt(String(w.secret_encrypted)),
      deliveries: list.map((r) => ({
        id: String(r.id),
        kind: String(r.kind),
        status: String(r.status),
        attempts: num(r.attempts),
        lastStatus: r.last_status === null ? null : num(r.last_status),
        lastError: str(r.last_error),
        createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : null,
      })),
    };
  });
}

export async function retryDeliveryAction(deliveryId: string) {
  return run("webhooks", async (storeId) => {
    await rows(sql`
      UPDATE integration_deliveries SET status = 'pending', attempts = 0, next_attempt_at = now()
      WHERE id = ${id(deliveryId)} AND store_id = ${storeId} AND status IN ('failed', 'pending')`);
    await processDeliveries({ storeId });
    return {};
  });
}
