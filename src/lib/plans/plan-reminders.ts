import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { botSaleNotificationRecipients, stores, telegramBots } from "@/db/schema";
import { decrypt } from "@/lib/encryption";
import { rows } from "@/lib/integrations/db-util";
import { planNotice } from "./plan-notice";
import { isPaidPlan, plansEnabledFor } from "./plans";

const PLANS_URL = "https://www.webgran.online/seller/assinatura";

/** Só das 9h às 21h de Brasília, para ninguém ser acordado pelo aviso. */
export const isDaytime = (now: Date) => {
  const h = (now.getUTCHours() + 21) % 24;
  return h >= 9 && h < 21;
};

/**
 * Avisa 3 dias antes de o plano vencer e de novo quando vence: notificação do painel e mensagem no Telegram,
 * pelo bot do vendedor, para quem já recebe os avisos de venda. Uma vez por vencimento (marca em system_settings).
 */
export async function sendPlanReminders(now = new Date()): Promise<number> {
  if (!isDaytime(now)) return 0;
  const due = await rows(sql`
    SELECT user_id, plan, period_end FROM seller_plans
    WHERE plan IN ('start', 'pro') AND period_end BETWEEN now() - interval '2 days' AND now() + interval '4 days'
    ORDER BY period_end LIMIT 100`);
  let sent = 0;
  for (const r of due) {
    const userId = String(r.user_id);
    if (!isPaidPlan(r.plan) || !plansEnabledFor(userId)) continue;
    const end = new Date(r.period_end as string);
    const notice = planNotice(r.plan, end, now);
    if (!notice) continue;
    // Quem gravar primeiro envia; a mesma marca não é gravada duas vezes
    const [claimed] = await rows(sql`
      INSERT INTO system_settings AS s (key, value) VALUES (${`plan_notice:${userId}`}, ${`${end.toISOString()}|${notice.kind}`})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now() WHERE s.value <> EXCLUDED.value
      RETURNING key`);
    if (!claimed) continue;
    await Promise.all([push(userId, notice.title, notice.text), telegram(userId, `⚠️ ${notice.title}\n\n${notice.text}`)]);
    sent++;
  }
  return sent;
}

async function push(userId: string, title: string, body: string) {
  try {
    const { SellerPushService } = await import("@/lib/push/seller-push-service");
    await SellerPushService.sendToSeller(userId, { title, body, url: "/seller/assinatura", tag: "plan-notice" });
  } catch (e) {
    console.warn("[plans] push do aviso:", (e as Error)?.message);
  }
}

async function telegram(userId: string, text: string) {
  try {
    const { TelegramBotService } = await import("@/lib/telegram/bot");
    const list = await db
      .select({ chat: botSaleNotificationRecipients.telegramChatId, token: telegramBots.tokenEncrypted })
      .from(botSaleNotificationRecipients)
      .innerJoin(telegramBots, eq(telegramBots.id, botSaleNotificationRecipients.botId))
      .innerJoin(stores, eq(stores.id, telegramBots.storeId))
      .where(and(eq(stores.ownerId, userId), eq(botSaleNotificationRecipients.status, "active"), eq(telegramBots.status, "active")));
    // A mesma pessoa pode estar em vários bots: recebe uma vez só
    const done = new Set<string>();
    for (const r of list) {
      if (done.has(r.chat) || !r.token) continue;
      try {
        await new TelegramBotService(decrypt(r.token)).sendMessage(r.chat, text, { inline_keyboard: [[{ text: "Renovar plano", url: PLANS_URL }]] });
        done.add(r.chat);
      } catch (e) {
        console.warn("[plans] Telegram do aviso:", (e as Error)?.message);
      }
    }
  } catch (e) {
    console.warn("[plans] destinatários do aviso:", (e as Error)?.message);
  }
}
