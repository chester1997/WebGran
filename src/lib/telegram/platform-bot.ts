import crypto from "crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { managedBotRequests } from "@/db/schema";
import { encrypt, decrypt } from "@/lib/encryption";
import { telegramFetch } from "./client";
import { validateInitData } from "./validation";

/**
 * Bot da plataforma (ex.: @WebGranBot) com "gerenciar outros bots" ligado no @BotFather.
 * Ele abre o Mini App /criar-bot, onde o vendedor cria o próprio bot pela tela nativa do
 * Telegram (Managed Bots, Bot API 9.6). O Telegram avisa o webhook e entrega o token.
 *
 * Variáveis: PLATFORM_BOT_TOKEN, PLATFORM_BOT_USERNAME, PLATFORM_BOT_WEBHOOK_SECRET.
 */

const REQUEST_TTL_MS = 60 * 60 * 1000; // 1 hora para concluir a criação

export function platformBotConfig() {
  const token = process.env.PLATFORM_BOT_TOKEN || "";
  const username = (process.env.PLATFORM_BOT_USERNAME || "").replace(/^@/, "");
  const webhookSecret = process.env.PLATFORM_BOT_WEBHOOK_SECRET || "";
  return { token, username, webhookSecret, ready: Boolean(token && username && webhookSecret) };
}

export function appBaseUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL || "";
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  let url =
    explicit && !/localhost|127\.0\.0\.1/.test(explicit)
      ? explicit
      : prod
        ? `https://${prod}`
        : "https://www.webgran.online";
  if (!url.startsWith("http")) url = `https://${url}`;
  // webgran.online redireciona (308) para www, e o Telegram não segue redirecionamento de webhook
  url = url.replace(/^https?:\/\/webgran\.online/i, "https://www.webgran.online");
  return url.replace(/\/+$/, "");
}

function api<T>(method: string, payload?: Record<string, unknown>) {
  const { token } = platformBotConfig();
  return telegramFetch<T>(token, method, payload);
}

/** Link que abre o Mini App do bot da plataforma já com o pedido. */
export function managedBotStartLink(code: string): string {
  const { username } = platformBotConfig();
  return `https://t.me/${username}?startapp=${encodeURIComponent(code)}`;
}

export type ManagedRequestRow = typeof managedBotRequests.$inferSelect;

/** Cria um pedido de criação para a loja do vendedor. */
export async function createManagedBotRequest(storeId: string, userId: string): Promise<ManagedRequestRow> {
  const code = crypto.randomBytes(18).toString("base64url");
  const requestId = crypto.randomInt(1, 2_147_483_647);
  const [row] = await db
    .insert(managedBotRequests)
    .values({ code, storeId, userId, requestId, expiresAt: new Date(Date.now() + REQUEST_TTL_MS) })
    .returning();
  return row;
}

/** Usuário do Telegram que abriu o Mini App (initData assinado pelo bot da plataforma). */
export function telegramUserFromInitData(initData: string): { id: string; firstName: string } | null {
  const { token } = platformBotConfig();
  if (!token || !validateInitData(initData, token, { maxAgeSeconds: 86400 })) return null;
  try {
    const user = JSON.parse(new URLSearchParams(initData).get("user") || "null");
    if (!user?.id) return null;
    return { id: String(user.id), firstName: String(user.first_name || "") };
  } catch {
    return null;
  }
}

export async function findRequestByCode(code: string): Promise<ManagedRequestRow | null> {
  if (!code || code.length > 64) return null;
  const [row] = await db.select().from(managedBotRequests).where(eq(managedBotRequests.code, code)).limit(1);
  return row || null;
}

function suggestUsername(name: string): string | undefined {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  if (base.length < 2 || !/^[a-z]/.test(base)) return undefined;
  return `${base}_bot`;
}

/**
 * Liga o pedido ao usuário do Telegram e prepara o botão "criar bot" que o Mini App
 * abre com Telegram.WebApp.requestChat(id).
 */
export async function prepareManagedBotButton(
  request: ManagedRequestRow,
  tgUserId: string,
  suggestedName?: string,
): Promise<{ ok: true; preparedId: string } | { ok: false; error: string }> {
  if (request.status !== "pending") return { ok: false, error: "Este pedido já foi concluído." };
  if (request.expiresAt.getTime() < Date.now()) return { ok: false, error: "O link expirou. Gere outro no painel." };
  if (request.telegramUserId && request.telegramUserId !== tgUserId) {
    return { ok: false, error: "Este link já foi aberto por outra conta do Telegram." };
  }
  if (!request.telegramUserId) {
    await db
      .update(managedBotRequests)
      .set({ telegramUserId: tgUserId, updatedAt: new Date() })
      .where(eq(managedBotRequests.id, request.id));
  }
  const name = (suggestedName || "").trim().slice(0, 64);
  const button: Record<string, unknown> = { request_id: request.requestId };
  if (name) {
    button.suggested_name = name;
    const u = suggestUsername(name);
    if (u) button.suggested_username = u;
  }
  try {
    const prepared = await api<{ id: string }>("savePreparedKeyboardButton", {
      user_id: Number(tgUserId),
      button: { text: "Criar meu bot", request_managed_bot: button },
    });
    if (!prepared?.id) return { ok: false, error: "O Telegram não preparou a criação. Tente de novo." };
    return { ok: true, preparedId: prepared.id };
  } catch (err) {
    console.error("[platform-bot] savePreparedKeyboardButton falhou:", (err as Error)?.message);
    return { ok: false, error: "O Telegram recusou a criação agora. Tente de novo em instantes." };
  }
}

type TgUser = { id: number; first_name?: string; username?: string; is_bot?: boolean };

/**
 * O Telegram avisou que um bot gerenciado foi criado (update managed_bot ou a mensagem
 * managed_bot_created). Busca o token e guarda no pedido pendente mais recente desse usuário.
 */
export async function handleManagedBotCreated(creator: TgUser, bot: TgUser): Promise<boolean> {
  if (!creator?.id || !bot?.id) return false;
  const [request] = await db
    .select()
    .from(managedBotRequests)
    .where(
      and(
        eq(managedBotRequests.telegramUserId, String(creator.id)),
        eq(managedBotRequests.status, "pending"),
        gt(managedBotRequests.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(managedBotRequests.createdAt))
    .limit(1);
  if (!request) {
    // Já processado (o Telegram manda o update e a mensagem de serviço) ou sem pedido
    return false;
  }
  const token = await api<string>("getManagedBotToken", { user_id: bot.id });
  if (!token || !token.includes(":")) throw new Error("Token do bot gerenciado não recebido.");
  await db
    .update(managedBotRequests)
    .set({
      status: "created",
      botTgId: String(bot.id),
      botUsername: bot.username || null,
      botName: bot.first_name || null,
      tokenEnc: encrypt(token),
      updatedAt: new Date(),
    })
    .where(and(eq(managedBotRequests.id, request.id), eq(managedBotRequests.status, "pending")));
  return true;
}

/** Token do bot criado, só para a loja dona do pedido. */
export function managedRequestToken(request: ManagedRequestRow): string | null {
  if (!request.tokenEnc) return null;
  try {
    return decrypt(request.tokenEnc);
  } catch {
    return null;
  }
}

/** Responde /start no bot da plataforma com o botão do Mini App (caminho alternativo). */
export async function replyWithCreateButton(chatId: number, code?: string) {
  const url = `${appBaseUrl()}/criar-bot${code ? `?code=${encodeURIComponent(code)}` : ""}`;
  await api("sendMessage", {
    chat_id: chatId,
    text: code
      ? "Toque no botão abaixo para criar o seu bot de vendas. Você escolhe o nome e o @, e ele já entra conectado ao seu painel do WebGran."
      : "Para criar um bot de vendas, abra o painel do WebGran em Bots → Novo bot → Criar pelo Telegram.",
    reply_markup: code ? { inline_keyboard: [[{ text: "🤖 Criar meu bot", web_app: { url } }]] } : undefined,
  });
}

/** Configura o webhook do bot da plataforma e liga o gerenciamento de bots. */
export async function setupPlatformBot() {
  const { webhookSecret } = platformBotConfig();
  const url = `${appBaseUrl()}/api/telegram/platform-bot/webhook`;
  const webhook = await api<boolean>("setWebhook", {
    url,
    secret_token: webhookSecret,
    allowed_updates: ["message", "managed_bot"],
  });
  let canManage: string = "ok";
  try {
    await api<boolean>("setMySettings", { can_manage_bots: true });
  } catch (err) {
    canManage = `ligue em @BotFather (${(err as Error)?.message})`;
  }
  const me = await api<{ username?: string; can_manage_bots?: boolean }>("getMe");
  return { webhook, url, canManage, username: me?.username, canManageBots: me?.can_manage_bots ?? null };
}
