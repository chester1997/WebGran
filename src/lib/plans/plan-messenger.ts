import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { botSaleNotificationRecipients, stores, telegramBots } from "@/db/schema";
import { decrypt } from "@/lib/encryption";

export interface AccountMessage { icon: string; title: string; text: string; path: string; tag: string; button: string }

/** Notificação do painel + Telegram (pelos bots da conta, para quem já recebe os avisos de venda). Nunca lança erro. */
export async function notifyAccount(userId: string, m: AccountMessage): Promise<void> {
  await Promise.all([push(userId, m), telegram(userId, m)]);
}

async function push(userId: string, m: AccountMessage) {
  try {
    const { SellerPushService } = await import("@/lib/push/seller-push-service");
    await SellerPushService.sendToSeller(userId, { title: m.title, body: m.text, url: m.path, tag: m.tag });
  } catch (e) {
    console.warn("[plans] push do aviso:", (e as Error)?.message);
  }
}

async function telegram(userId: string, m: AccountMessage) {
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
        await new TelegramBotService(decrypt(r.token)).sendMessage(r.chat, `${m.icon} ${m.title}\n\n${m.text}`, {
          inline_keyboard: [[{ text: m.button, url: `https://www.webgran.online${m.path}` }]],
        });
        done.add(r.chat);
      } catch (e) {
        console.warn("[plans] Telegram do aviso:", (e as Error)?.message);
      }
    }
  } catch (e) {
    console.warn("[plans] destinatários do aviso:", (e as Error)?.message);
  }
}
