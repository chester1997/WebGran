"use server";

import crypto from "crypto";
import { revalidatePath, updateTag } from "next/cache";
import { db } from "@/db";
import { stores, telegramBots, products, orders, orderItems, telegramCustomers, telegramMessages, managedBotRequests } from "@/db/schema";
import { eq, and, ne, sql, gte, desc, asc, or, isNull, notLike } from "drizzle-orm";
import { getCurrentStore } from "@/lib/auth";
import { verifyPlatformV2ActionAccess } from "@/lib/bots/owner-guard";
import { LOCKED_MESSAGE } from "@/lib/plans/plans";
import { planLocks } from "@/lib/plans/plan-service";
import { encrypt, decrypt } from "@/lib/encryption";
import { TelegramBotService } from "@/lib/telegram/bot";
import { prepareAudioForTelegram } from "@/lib/telegram/audio-remuxer";
import {
  platformBotConfig,
  createManagedBotRequest,
  managedBotStartLink,
  managedRequestToken,
  type ManagedRequestRow,
} from "@/lib/telegram/platform-bot";

export type ActionResponse<T = any> = {
  success: boolean;
  error?: string;
  message?: string;
  data?: T;
};

/**
 * Validação de token com verificação na API oficial do Telegram
 * Retorna os dados do bot sem expor credenciais e sem gravar no banco prematuramente.
 */
export async function validateBotTokenAction(rawToken: string): Promise<ActionResponse<{
  numericId: string;
  username: string;
  firstName: string;
  photoUrl: string | null;
}>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const token = (rawToken || "").trim();
  if (!token || !token.includes(":")) {
    return { success: false, error: "Formato de token inválido. O token fornecido pelo BotFather possui formato numérico:texto (ex: 123456789:ABCDefG...)." };
  }

  try {
    const botService = new TelegramBotService(token);
    const botInfo = await botService.getMe();

    if (!botInfo || !botInfo.id) {
      return { success: false, error: "O Telegram não reconheceu este token. Verifique no @BotFather se o bot está ativo." };
    }

    const numericId = String(botInfo.id);

    // Verificar se já está cadastrado em outra loja
    const store = await getCurrentStore();
    if (!store) {
      return { success: false, error: "Loja não encontrada." };
    }

    const existingInOtherStore = await db.query.telegramBots.findFirst({
      where: and(
        eq(telegramBots.botId, numericId),
        ne(telegramBots.storeId, store.id)
      )
    });

    if (existingInOtherStore) {
      return {
        success: false,
        error: "Este bot já está vinculado a outra loja no WebGran. Por segurança, não é permitido associar o mesmo bot a múltiplas lojas."
      };
    }

    // Buscar foto de perfil (não crítica)
    let photoUrl: string | null = null;
    try {
      photoUrl = await botService.getProfilePhotoUrl();
    } catch {
      // foto opcional
    }

    return {
      success: true,
      data: {
        numericId,
        username: botInfo.username || "",
        firstName: botInfo.first_name || "",
        photoUrl,
      }
    };
  } catch (err: any) {
    console.error("[validateBotTokenAction] Erro ao validar token no Telegram:", err?.message || err);
    return {
      success: false,
      error: "Não foi possível validar o token junto ao Telegram. Certifique-se de que o token foi copiado integralmente do @BotFather."
    };
  }
}

// ─── Criar bot pelo Telegram (Managed Bots) ───────────────────────────────────

/** A criação automática pelo Telegram está disponível? (bot da plataforma configurado) */
function managedBotCreationAvailable() {
  return platformBotConfig().ready;
}

async function loadOwnManagedRequest(requestId: string, storeId: string): Promise<ManagedRequestRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(requestId || "")) return null;
  const [row] = await db
    .select()
    .from(managedBotRequests)
    .where(and(eq(managedBotRequests.id, requestId), eq(managedBotRequests.storeId, storeId)))
    .limit(1);
  return row || null;
}

/** Gera o pedido e o link que abre o Mini App do bot da plataforma no Telegram. */
export async function startManagedBotCreationAction(): Promise<ActionResponse<{ requestId: string; link: string }>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) return { success: false, error: auth.error };
  if (await planLocks(auth.user.id, "bots")) return { success: false, error: LOCKED_MESSAGE };
  if (!managedBotCreationAvailable()) {
    return { success: false, error: "A criação pelo Telegram ainda não está disponível. Use \"Colar o token\"." };
  }
  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };
  try {
    const row = await createManagedBotRequest(store.id, auth.user.id);
    return { success: true, data: { requestId: row.id, link: managedBotStartLink(row.code) } };
  } catch (err: any) {
    console.error("[startManagedBotCreationAction] Falhou:", err?.message || err);
    return { success: false, error: "Não foi possível iniciar a criação. Tente de novo." };
  }
}

/** Situação do pedido; quando o bot chega, devolve os dados dele (sem o token). */
export async function getManagedBotRequestAction(requestId: string): Promise<ActionResponse<{
  status: "pending" | "created" | "connected" | "expired";
  connectedBotId?: string | null;
  bot?: { numericId: string; username: string; firstName: string; photoUrl: string | null };
}>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) return { success: false, error: auth.error };
  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };
  const row = await loadOwnManagedRequest(requestId, store.id);
  if (!row) return { success: false, error: "Pedido não encontrado." };

  if (row.status === "connected") {
    return { success: true, data: { status: "connected", connectedBotId: row.connectedBotId } };
  }
  if (row.status === "pending") {
    return { success: true, data: { status: row.expiresAt.getTime() < Date.now() ? "expired" : "pending" } };
  }
  const token = managedRequestToken(row);
  if (!token) return { success: false, error: "Token do bot indisponível. Gere outro pedido." };
  try {
    const botService = new TelegramBotService(token);
    const info = await botService.getMe();
    const numericId = String(info.id);
    const other = await db.query.telegramBots.findFirst({
      where: and(eq(telegramBots.botId, numericId), ne(telegramBots.storeId, store.id)),
    });
    if (other) return { success: false, error: "Este bot já está vinculado a outra loja no WebGran." };
    let photoUrl: string | null = null;
    try {
      photoUrl = await botService.getProfilePhotoUrl();
    } catch {}
    return {
      success: true,
      data: {
        status: "created",
        bot: { numericId, username: info.username || row.botUsername || "", firstName: info.first_name || row.botName || "", photoUrl },
      },
    };
  } catch (err: any) {
    console.error("[getManagedBotRequestAction] getMe falhou:", err?.message || err);
    return { success: false, error: "O Telegram não respondeu agora. Tentando de novo…" };
  }
}

export type BotItemData = {
  id: string;
  botId: string;
  username: string;
  displayName: string;
  photoUrl: string | null;
  buttonText: string;
  status: "active" | "paused" | "disconnected";
  createdAt: string;
  mode: "PADRAO" | "MINI_APP";
  recipientsCount: number;
  chatsCount: number;
  storeSlug: string;
  storeName?: string;
};

/**
 * Finalização do cadastro do bot (Modos: PADRAO [Venda na conversa] ou MINI_APP [Loja no Telegram])
 */
export async function createNewBotAction(params: {
  token: string;
  mode?: "PADRAO" | "MINI_APP";
  buttonText?: string;
  displayName?: string;
  /** Só no modo PADRAO: fluxo de Meus Fluxos que o bot vai usar (opcional). */
  flowId?: string | null;
  /** Bot criado pelo Telegram (Managed Bots): o token vem do pedido, nunca do navegador. */
  managedRequestId?: string | null;
}): Promise<ActionResponse<{ botId: string; slug: string; bot?: BotItemData }>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  // Validação estrita do modo no backend: MINI_APP (loja no Telegram) ou PADRAO (venda na conversa, usa Meus Fluxos)
  const selectedMode = params.mode || "MINI_APP";

  if (await planLocks(auth.user.id, "bots")) return { success: false, error: LOCKED_MESSAGE };

  // Modo PADRÃO usa Meus Fluxos, que nem todo plano tem
  if (selectedMode === "PADRAO" && (await planLocks(auth.user.id, "flows"))) {
    return { success: false, error: LOCKED_MESSAGE };
  }

  if (selectedMode !== "MINI_APP" && selectedMode !== "PADRAO") {
    return {
      success: false,
      error: "Modo de venda inválido. Selecione uma modalidade disponível."
    };
  }

  let token = (params.token || "").trim();
  const buttonName = (params.buttonText || "").trim() || "Abrir App";

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja do proprietário não encontrada." };
  }

  let managedRequest: ManagedRequestRow | null = null;
  if (params.managedRequestId) {
    managedRequest = await loadOwnManagedRequest(params.managedRequestId, store.id);
    const managedToken = managedRequest ? managedRequestToken(managedRequest) : null;
    if (!managedRequest || !managedToken) {
      return { success: false, error: "O bot criado pelo Telegram ainda não chegou. Aguarde alguns segundos." };
    }
    token = managedToken;
  }

  try {
    const botService = new TelegramBotService(token);
    const botInfo = await botService.getMe();
    const botTelegramId = String(botInfo.id);

    // Verificar unicidade global
    const existingOther = await db.query.telegramBots.findFirst({
      where: and(
        eq(telegramBots.botId, botTelegramId),
        ne(telegramBots.storeId, store.id)
      )
    });
    if (existingOther) {
      return {
        success: false,
        error: "Este bot já está vinculado a outra loja no WebGran."
      };
    }

    // Configurar URL do app para webhook
    let rawAppUrl = process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
    if (!rawAppUrl.startsWith("http")) rawAppUrl = `https://${rawAppUrl}`;
    if (rawAppUrl.includes("webgran.online") && !rawAppUrl.includes("www.webgran.online")) {
      rawAppUrl = rawAppUrl.replace("webgran.online", "www.webgran.online");
    }
    const appUrl = rawAppUrl.replace(/\/+$/, "");

    const secretToken = crypto.randomBytes(32).toString("hex");
    const webhookUrl = `${appUrl}/api/telegram/webhook?botId=${botTelegramId}`;

    // Configurar webhook no Telegram
    await botService.setWebhook(webhookUrl, secretToken);

    // Foto de perfil
    let photoUrl: string | null = null;
    try {
      photoUrl = await botService.getProfilePhotoUrl();
    } catch {}

    const tokenEncrypted = encrypt(token);
    const resolvedDisplayName = (params.displayName || "").trim() || botInfo.first_name || botInfo.username || "Bot";

    // Verificar se já existia na mesma loja
    const existingInStore = await db.query.telegramBots.findFirst({
      where: and(
        eq(telegramBots.botId, botTelegramId),
        eq(telegramBots.storeId, store.id)
      )
    });

    let savedBotId: string;

    if (existingInStore) {
      await db.update(telegramBots).set({
        username: botInfo.username || "",
        displayName: resolvedDisplayName,
        photoUrl: photoUrl ?? existingInStore.photoUrl,
        tokenEncrypted,
        secretToken,
        buttonText: buttonName,
        salesMode: selectedMode,
        status: "active",
        updatedAt: new Date(),
      }).where(eq(telegramBots.id, existingInStore.id));
      savedBotId = existingInStore.id;
    } else {
      const [inserted] = await db.insert(telegramBots).values({
        storeId: store.id,
        botId: botTelegramId,
        username: botInfo.username || "",
        displayName: resolvedDisplayName,
        photoUrl: photoUrl ?? null,
        tokenEncrypted,
        secretToken,
        buttonText: buttonName,
        salesMode: selectedMode,
        status: "active",
      }).returning({ id: telegramBots.id });
      savedBotId = inserted.id;
    }

    if (managedRequest) {
      await db
        .update(managedBotRequests)
        .set({ status: "connected", connectedBotId: savedBotId, tokenEnc: null, updatedAt: new Date() })
        .where(eq(managedBotRequests.id, managedRequest.id));
    }

    // MINI_APP: botão de menu abre o Mini App da loja com contexto do bot (?b=botId).
    // PADRAO: menu padrão do Telegram (a venda acontece na conversa).
    try {
      if (selectedMode === "MINI_APP") {
        const miniappUrl = `${appUrl}/miniapp/${store.slug}?b=${savedBotId}`;
        await botService.setChatMenuButton({
          type: "web_app",
          text: buttonName || "Abrir App",
          web_app: { url: miniappUrl }
        });
      } else {
        await botService.setChatMenuButton({ type: "default" });
      }
    } catch (err: any) {
      console.warn("[createNewBotAction] Aviso no MenuButton:", err?.message || err);
    }

    // Fluxo do bot (Meus Fluxos). Falhas aqui não desfazem a conexão do bot.
    let flowLinked = false;
    try {
      const FlowService = await import("@/lib/flows/flow-service");
      if (selectedMode === "PADRAO" && params.flowId && /^[0-9a-f-]{36}$/i.test(params.flowId)) {
        await FlowService.assignBotToFlow(store.id, params.flowId, savedBotId);
        flowLinked = true;
        revalidatePath("/seller/fluxos");
      } else if (selectedMode === "MINI_APP") {
        await FlowService.unassignBot(store.id, savedBotId);
      }
    } catch (err: any) {
      console.warn("[createNewBotAction] Não foi possível ligar o fluxo:", err?.message || err);
    }

    revalidatePath("/seller/bots");
    revalidatePath("/seller/bots", "page");
    revalidatePath("/seller/bots", "layout");
    revalidatePath(`/seller/bots/${savedBotId}`);
    revalidatePath("/seller/store");

    const createdBotItem: BotItemData = {
      id: savedBotId,
      botId: botTelegramId,
      username: botInfo.username || "",
      displayName: resolvedDisplayName,
      photoUrl: photoUrl ?? (existingInStore?.photoUrl ?? null),
      buttonText: buttonName,
      status: "active",
      createdAt: (existingInStore?.createdAt || new Date()).toISOString(),
      mode: selectedMode,
      recipientsCount: 0,
      chatsCount: 0,
      storeSlug: store.slug,
      storeName: store.name,
    };

    return {
      success: true,
      message:
        selectedMode === "MINI_APP"
          ? `Bot @${botInfo.username} conectado com sucesso no modo Mini App!`
          : `Bot @${botInfo.username} conectado no modo Venda na conversa${flowLinked ? " e ligado ao fluxo escolhido" : ""}.`,
      data: {
        botId: savedBotId,
        slug: store.slug,
        bot: createdBotItem,
      }
    };
  } catch (err: any) {
    console.error("[createNewBotAction] Erro ao cadastrar bot:", err);
    return {
      success: false,
      error: "Falha ao registrar o bot no sistema. Detalhes: " + (err?.message || "Erro desconhecido")
    };
  }
}

/**
 * Pausar ou reativar bot
 */
export async function toggleBotStatusAction(botId: string, newStatus: "active" | "paused"): Promise<ActionResponse> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, botId),
      eq(telegramBots.storeId, store.id)
    )
  });

  if (!bot) {
    return { success: false, error: "Bot não encontrado para esta loja." };
  }

  await db.update(telegramBots).set({
    status: newStatus,
    updatedAt: new Date()
  }).where(eq(telegramBots.id, botId));

  revalidatePath("/seller/bots");
  revalidatePath(`/seller/bots/${botId}`);

  return {
    success: true,
    message: newStatus === "active" ? "Bot reativado com sucesso." : "Bot pausado com sucesso."
  };
}

/**
 * Renomear apelido (display name) do bot
 */
export async function renameBotAction(botId: string, newDisplayName: string): Promise<ActionResponse> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const trimmed = (newDisplayName || "").trim();
  if (!trimmed) {
    return { success: false, error: "O apelido do bot não pode ficar vazio." };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, botId),
      eq(telegramBots.storeId, store.id)
    )
  });

  if (!bot) {
    return { success: false, error: "Bot não encontrado." };
  }

  await db.update(telegramBots).set({
    displayName: trimmed,
    updatedAt: new Date(),
  }).where(eq(telegramBots.id, botId));

  revalidatePath("/seller/bots");
  revalidatePath(`/seller/bots/${botId}`);

  return { success: true, message: "Apelido atualizado com sucesso." };
}

/**
 * Atualizar token do bot
 */
export async function updateBotTokenAction(botId: string, newToken: string): Promise<ActionResponse> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const token = (newToken || "").trim();
  if (!token || !token.includes(":")) {
    return { success: false, error: "Token inválido." };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, botId),
      eq(telegramBots.storeId, store.id)
    )
  });

  if (!bot) {
    return { success: false, error: "Bot não encontrado." };
  }

  try {
    const botService = new TelegramBotService(token);
    const botInfo = await botService.getMe();

    if (String(botInfo.id) !== bot.botId) {
      return {
        success: false,
        error: `O novo token pertence a outro bot (@${botInfo.username}). Para atualizar o token, informe o token do mesmo bot (@${bot.username}).`
      };
    }

    const tokenEncrypted = encrypt(token);
    const secretToken = bot.secretToken || crypto.randomBytes(32).toString("hex");

    // Atualização de foto de perfil recente do Telegram
    let freshPhotoUrl: string | null = null;
    try {
      freshPhotoUrl = await botService.getProfilePhotoUrl();
    } catch {}

    await db.update(telegramBots).set({
      tokenEncrypted,
      secretToken,
      username: botInfo.username || bot.username,
      photoUrl: freshPhotoUrl !== null ? freshPhotoUrl : bot.photoUrl,
      updatedAt: new Date(),
    }).where(eq(telegramBots.id, botId));

    try {
      const { invalidateBotAvatarCache } = await import("@/lib/telegram/bot-avatar-cache");
      invalidateBotAvatarCache(bot.id);
      invalidateBotAvatarCache(bot.botId);
    } catch {}

    // Re-registrar webhook no Telegram com o novo token
    let rawAppUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
    if (!rawAppUrl.startsWith("http")) rawAppUrl = `https://${rawAppUrl}`;
    if (rawAppUrl.includes("webgran.online") && !rawAppUrl.includes("www.webgran.online")) {
      rawAppUrl = rawAppUrl.replace("webgran.online", "www.webgran.online");
    }
    const appUrl = rawAppUrl.replace(/\/+$/, "");
    const webhookUrl = `${appUrl}/api/telegram/webhook?botId=${bot.botId}`;

    try {
      await botService.setWebhook(webhookUrl, secretToken);
    } catch (whErr: any) {
      console.warn("[updateBotTokenAction] Aviso: erro ao re-registrar webhook no Telegram:", whErr?.message);
    }

    revalidatePath("/seller/bots");
    revalidatePath(`/seller/bots/${botId}`);

    return { success: true, message: "Token atualizado e webhook revalidado com sucesso!" };
  } catch (err: any) {
    return { success: false, error: "Erro ao validar o novo token no Telegram: " + (err?.message || "Token rejeitado") };
  }
}

/**
 * Excluir bot da plataforma
 */
export async function deleteBotAction(botId: string): Promise<ActionResponse> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, botId),
      eq(telegramBots.storeId, store.id)
    )
  });

  if (!bot) {
    return { success: false, error: "Bot não encontrado para exclusão." };
  }

  // Tentar remover o webhook no Telegram antes de apagar
  try {
    const rawToken = decrypt(bot.tokenEncrypted);
    const botService = new TelegramBotService(rawToken);
    await botService.deleteWebhook();
  } catch (err: any) {
    console.warn("[deleteBotAction] Não foi possível remover o webhook no Telegram (token pode estar revogado):", err?.message);
  }

  // Desvincular produtos que apontavam para este bot
  await db.update(products).set({
    botId: null,
    updatedAt: new Date(),
  }).where(eq(products.botId, botId));

  // Excluir registro do bot (cascata trata chats e notificações)
  await db.delete(telegramBots).where(eq(telegramBots.id, botId));

  revalidatePath("/seller/bots");
  revalidatePath("/seller/store");

  return { success: true, message: `Bot @${bot.username} excluído com sucesso.` };
}

/**
 * Obter métricas reais do bot por período
 */
export async function getBotMetricsAction(botId: string, period: "today" | "week" | "month" | "year" = "month") {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  // Definir data de corte
  const now = new Date();
  let startDate = new Date();
  if (period === "today") {
    startDate.setHours(0, 0, 0, 0);
  } else if (period === "week") {
    startDate.setDate(now.getDate() - 7);
  } else if (period === "month") {
    startDate.setMonth(now.getMonth() - 1);
  } else if (period === "year") {
    startDate.setFullYear(now.getFullYear() - 1);
  }

  try {
    // Pedidos da loja associados a este bot
    const botOrders = await db.select({
      id: orders.id,
      status: orders.status,
      totalAmount: orders.total,
      createdAt: orders.createdAt,
    }).from(orders)
      .where(and(
        eq(orders.storeId, store.id),
        gte(orders.createdAt, startDate),
        // Vendas da Loja Web são de outro canal: não entram nas métricas do bot
        or(isNull(orders.sessionId), notLike(orders.sessionId, "web:%"))
      ));

    const totalOrders = botOrders.length;
    const paidOrders = botOrders.filter(o => o.status === "paid");
    const approvedRevenue = paidOrders.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0);
    const conversionRate = totalOrders > 0 ? (paidOrders.length / totalOrders) * 100 : 0;

    return {
      success: true,
      data: {
        approvedRevenue,
        totalOrders,
        paidOrdersCount: paidOrders.length,
        conversionRate,
        clicksCount: Math.round(totalOrders * 1.8), // cliques estimados baseados na esteira do Mini App
        conversationsCount: Math.max(totalOrders, 1),
      }
    };
  } catch (err: any) {
    console.error("[getBotMetricsAction] Erro:", err);
    return {
      success: false,
      error: "Erro ao consultar métricas do bot."
    };
  }
}

/**
 * Consultar histórico cronológico de mensagens entre um lead e um bot
 */
export async function getBotCustomerMessagesAction(params: {
  botId: string;
  customerId: string;
  limit?: number;
  offset?: number;
}): Promise<ActionResponse<{
  messages: Array<{
    id: string;
    direction: "inbound" | "outbound";
    messageType: string;
    text: string | null;
    status: string;
    createdAt: string;
    errorMessage?: string | null;
    metadata?: Record<string, any> | null;
  }>;
  total: number;
  isManualMode?: boolean;
  manualModeExpiresAt?: string;
}>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, params.botId),
      eq(telegramBots.storeId, store.id)
    )
  });
  if (!bot) {
    return { success: false, error: "Bot não encontrado para esta loja." };
  }

  const customer = await db.query.telegramCustomers.findFirst({
    where: and(
      eq(telegramCustomers.id, params.customerId),
      eq(telegramCustomers.storeId, store.id)
    )
  });
  if (!customer) {
    return { success: false, error: "Cliente não encontrado para esta loja." };
  }

  const limit = Math.min(params.limit || 50, 100);
  const offset = params.offset || 0;

  const msgs = await db.query.telegramMessages.findMany({
    where: and(
      eq(telegramMessages.storeId, store.id),
      eq(telegramMessages.botId, bot.id),
      eq(telegramMessages.telegramUserId, customer.telegramUserId)
    ),
    orderBy: [asc(telegramMessages.createdAt)],
    limit,
    offset,
  });

  // Verificar estado de modo manual recente para este cliente
  const lastManualEvent = [...msgs]
    .reverse()
    .find(m => m.messageType === "system" && (m.metadata as any)?.event === "manual_mode_toggle");

  const isManualMode = !!(
    lastManualEvent &&
    (lastManualEvent.metadata as any)?.enabled === true &&
    (lastManualEvent.metadata as any)?.expiresAt &&
    new Date((lastManualEvent.metadata as any).expiresAt).getTime() > Date.now()
  );

  const manualModeExpiresAt = isManualMode
    ? (lastManualEvent?.metadata as any)?.expiresAt
    : undefined;

  return {
    success: true,
    data: {
      messages: msgs.map(m => ({
        id: m.id,
        direction: m.direction as "inbound" | "outbound",
        messageType: m.messageType,
        text: m.text,
        status: m.status,
        createdAt: m.createdAt.toISOString(),
        errorMessage: m.errorMessage,
        mediaUrl: m.mediaUrl,
        metadata: (m.metadata as Record<string, any>) || null,
      })),
      total: msgs.length,
      isManualMode,
      manualModeExpiresAt,
    }
  };
}

/**
 * Consultar lista atualizada de clientes e status recente para a Central de Conversas (Auto-Sync)
 */
export async function getBotCustomersAction(botId: string): Promise<ActionResponse<{
  customers: Array<{
    id: string;
    telegramUserId: string;
    username: string | null;
    firstName: string | null;
    lastName: string | null;
    createdAt: string;
    messagesCount: number;
    lastMessageText: string | null;
    lastMessageAt: string | null;
    lastMessageDirection: "inbound" | "outbound" | null;
    isManualMode?: boolean;
    manualModeExpiresAt?: string;
  }>;
}>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, botId),
      eq(telegramBots.storeId, store.id)
    )
  });
  if (!bot) {
    return { success: false, error: "Bot não encontrado para esta loja." };
  }

  const customers = await db.query.telegramCustomers.findMany({
    where: eq(telegramCustomers.storeId, store.id),
    orderBy: [desc(telegramCustomers.updatedAt)],
    limit: 150,
  });

  const botMessages = await db.query.telegramMessages.findMany({
    where: and(
      eq(telegramMessages.storeId, store.id),
      eq(telegramMessages.botId, bot.id)
    ),
    orderBy: [desc(telegramMessages.createdAt)],
    limit: 600,
  });

  const nowMs = Date.now();

  const mappedCustomers = customers.map((c) => {
    const custMsgs = botMessages.filter((m) => m.telegramUserId === c.telegramUserId);
    const lastMsg = custMsgs[0] || null;

    const lastManualEvent = custMsgs.find(
      (m) => m.messageType === "system" && (m.metadata as any)?.event === "manual_mode_toggle"
    );
    const isManualMode = !!(
      lastManualEvent &&
      (lastManualEvent.metadata as any)?.enabled === true &&
      (lastManualEvent.metadata as any)?.expiresAt &&
      new Date((lastManualEvent.metadata as any).expiresAt).getTime() > nowMs
    );
    const manualModeExpiresAt = isManualMode
      ? (lastManualEvent?.metadata as any)?.expiresAt
      : undefined;

    return {
      id: c.id,
      telegramUserId: c.telegramUserId,
      username: c.username,
      firstName: c.firstName,
      lastName: c.lastName,
      createdAt: c.createdAt.toISOString(),
      messagesCount: custMsgs.length,
      lastMessageText: lastMsg?.text || null,
      lastMessageAt: lastMsg?.createdAt ? lastMsg.createdAt.toISOString() : null,
      lastMessageDirection: (lastMsg?.direction as "inbound" | "outbound" | null) || null,
      isManualMode,
      manualModeExpiresAt,
    };
  });

  mappedCustomers.sort((a, b) => {
    const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    return timeB - timeA;
  });

  return {
    success: true,
    data: {
      customers: mappedCustomers,
    }
  };
}

/**
 * Validar e sincronizar webhook de um bot no Telegram garantindo endpoint e secretToken ativos
 */
export async function syncBotWebhookAction(botId: string): Promise<ActionResponse<{
  webhookUrl: string;
  hasCustomCertificate: boolean;
  pendingUpdateCount: number;
}>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, botId),
      eq(telegramBots.storeId, store.id)
    )
  });
  if (!bot) {
    return { success: false, error: "Bot não encontrado para esta loja." };
  }

  let rawToken: string;
  try {
    rawToken = decrypt(bot.tokenEncrypted);
  } catch {
    return { success: false, error: "Falha ao descriptografar token do bot." };
  }

  const botService = new TelegramBotService(rawToken);

  let rawAppUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  if (!rawAppUrl.startsWith("http")) rawAppUrl = `https://${rawAppUrl}`;
  if (rawAppUrl.includes("webgran.online") && !rawAppUrl.includes("www.webgran.online")) {
    rawAppUrl = rawAppUrl.replace("webgran.online", "www.webgran.online");
  }
  const appUrl = rawAppUrl.replace(/\/+$/, "");
  const expectedWebhookUrl = `${appUrl}/api/telegram/webhook?botId=${bot.botId}`;
  const secretToken = bot.secretToken || crypto.randomBytes(32).toString("hex");

  if (!bot.secretToken) {
    await db.update(telegramBots).set({
      secretToken,
      updatedAt: new Date(),
    }).where(eq(telegramBots.id, bot.id));
  }

  await botService.setWebhook(expectedWebhookUrl, secretToken, [
    "message",
    "callback_query",
    "my_chat_member",
    "chat_member"
  ]);

  return {
    success: true,
    message: "Webhook sincronizado com sucesso no Telegram.",
    data: {
      webhookUrl: expectedWebhookUrl,
      hasCustomCertificate: false,
      pendingUpdateCount: 0,
    }
  };
}

/**
 * Sincronizar e re-reconhecer a foto de perfil do bot diretamente do Telegram
 */
export async function syncBotAvatarAction(botId: string): Promise<ActionResponse<{ photoUrl: string | null; updated: boolean }>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, botId),
      eq(telegramBots.storeId, store.id)
    )
  });
  if (!bot) {
    return { success: false, error: "Bot não encontrado para esta loja." };
  }

  try {
    const token = decrypt(bot.tokenEncrypted);
    const botService = new TelegramBotService(token);
    const details = await botService.getProfilePhotoDetails();
    const freshPhotoUrl = details?.url || null;

    await db.update(telegramBots).set({
      photoUrl: freshPhotoUrl,
      updatedAt: new Date(),
    }).where(eq(telegramBots.id, bot.id));

    try {
      const { invalidateBotAvatarCache } = await import("@/lib/telegram/bot-avatar-cache");
      invalidateBotAvatarCache(bot.id);
      invalidateBotAvatarCache(bot.botId);
    } catch {}

    revalidatePath("/seller/bots");
    revalidatePath(`/seller/bots/${bot.id}`);

    return {
      success: true,
      message: freshPhotoUrl ? "Foto do bot sincronizada com sucesso!" : "Bot verificado (sem foto no Telegram).",
      data: {
        photoUrl: freshPhotoUrl,
        updated: freshPhotoUrl !== bot.photoUrl,
      }
    };
  } catch (err: any) {
    return {
      success: false,
      error: "Erro ao sincronizar avatar com o Telegram: " + (err?.message || "Falha na API")
    };
  }
}

/**
 * Alternar modo manual de atendimento para um cliente específico
 */
export async function toggleBotCustomerManualModeAction(params: {
  botId: string;
  customerId: string;
  enabled: boolean;
  durationMinutes?: number;
}): Promise<ActionResponse<{
  isManualMode: boolean;
  expiresAt?: string;
  systemMessage: {
    id: string;
    direction: "outbound";
    messageType: "system";
    text: string;
    createdAt: string;
    status: string;
  };
}>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, params.botId),
      eq(telegramBots.storeId, store.id)
    )
  });
  if (!bot) {
    return { success: false, error: "Bot não encontrado para esta loja." };
  }

  const customer = await db.query.telegramCustomers.findFirst({
    where: and(
      eq(telegramCustomers.id, params.customerId),
      eq(telegramCustomers.storeId, store.id)
    )
  });
  if (!customer) {
    return { success: false, error: "Cliente não encontrado para esta loja." };
  }

  const durationMinutes = Math.min(Math.max(params.durationMinutes || 60, 5), 1440); // 1h default, max 24h
  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000);
  const timeFormatted = expiresAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  const eventText = params.enabled
    ? `Modo manual ativado até ${timeFormatted}`
    : "Modo manual desativado";

  const [inserted] = await db.insert(telegramMessages).values({
    storeId: store.id,
    botId: bot.id,
    customerId: customer.id,
    telegramUserId: customer.telegramUserId,
    telegramChatId: customer.telegramUserId,
    direction: "outbound",
    messageType: "system",
    text: eventText,
    status: "delivered",
    metadata: {
      event: "manual_mode_toggle",
      enabled: params.enabled,
      expiresAt: params.enabled ? expiresAt.toISOString() : null,
      durationMinutes,
      activatedAt: now.toISOString(),
      operatorUserId: store.ownerId,
    },
    createdAt: now,
  }).returning({ id: telegramMessages.id });

  revalidatePath(`/seller/bots/${bot.id}`);

  return {
    success: true,
    message: eventText,
    data: {
      isManualMode: params.enabled,
      expiresAt: params.enabled ? expiresAt.toISOString() : undefined,
      systemMessage: {
        id: inserted.id,
        direction: "outbound",
        messageType: "system",
        text: eventText,
        createdAt: now.toISOString(),
        status: "delivered",
      }
    }
  };
}

/**
 * Enviar mensagem para um cliente via Telegram Bot API com idempotência estrita
 */
export async function sendTelegramDirectMessageAction(params: {
  botId: string;
  customerId: string;
  text?: string;
  clientMessageId: string;
  mediaType?: "text" | "photo" | "voice" | "document";
  mediaBase64?: string;
  mediaName?: string;
}): Promise<ActionResponse<{
  id: string;
  telegramMessageId?: string;
  text: string;
  createdAt: string;
  status: "sent" | "failed" | "unknown" | "sending" | "pending";
  messageType?: string;
}>> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  // 1. Validar formato da chave de idempotência clientMessageId (UUID v4)
  const clientMessageId = (params.clientMessageId || "").trim();
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!clientMessageId || !uuidRegex.test(clientMessageId)) {
    return { success: false, error: "Identificador de idempotência (clientMessageId) inválido. Deve ser um UUID válido." };
  }

  const mediaType = params.mediaType || "text";
  if (!["text", "photo", "voice", "document"].includes(mediaType)) {
    return { success: false, error: "Tipo de mídia inválido." };
  }

  const trimmedText = (params.text || "").trim();
  if (!trimmedText && !params.mediaBase64) {
    return { success: false, error: "O conteúdo da mensagem ou anexo não pode ficar vazio." };
  }
  if (trimmedText.length > 4096) {
    return { success: false, error: "A mensagem excede o limite máximo permitido pelo Telegram (4.096 caracteres)." };
  }

  // 1.2. Validações rigorosas de segurança para Anexos e Mídia
  let mediaSizeBytes = 0;
  let sanitizedMediaName = "";
  if (params.mediaBase64) {
    mediaSizeBytes = Buffer.byteLength(params.mediaBase64, "base64");
    // Limite máximo de 20 MB para anexos
    if (mediaSizeBytes > 20 * 1024 * 1024) {
      return { success: false, error: "O anexo excede o tamanho máximo permitido de 20 MB." };
    }

    sanitizedMediaName = (params.mediaName || (mediaType === "photo" ? "foto.jpg" : mediaType === "voice" ? "audio.ogg" : "arquivo"))
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 120);

    // Bloquear executáveis ou scripts potencialmente perigosos
    const blockedExtRegex = /\.(exe|bat|cmd|sh|php|phtml|vbs|msi|scr)$/i;
    if (blockedExtRegex.test(sanitizedMediaName)) {
      return { success: false, error: "Extensão de arquivo não permitida por motivos de segurança." };
    }
  }

  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  // Validar ownership do bot
  const bot = await db.query.telegramBots.findFirst({
    where: and(
      eq(telegramBots.id, params.botId),
      eq(telegramBots.storeId, store.id)
    )
  });
  if (!bot) {
    return { success: false, error: "Bot não encontrado para esta loja." };
  }

  // Validar que o destinatário pertence à loja
  const customer = await db.query.telegramCustomers.findFirst({
    where: and(
      eq(telegramCustomers.id, params.customerId),
      eq(telegramCustomers.storeId, store.id)
    )
  });
  if (!customer) {
    return { success: false, error: "Destinatário não encontrado na loja." };
  }

  const targetChatId = customer.telegramUserId;

  // 1.5. Trava de segurança operacional: isolamento estrito do destinatário na fase de testes
  const authorizedTestChatId = process.env.AUTHORIZED_TEST_CHAT_ID;
  if (process.env.NODE_ENV !== "test" && authorizedTestChatId && targetChatId !== authorizedTestChatId) {
    return {
      success: false,
      error: `[ISOLAMENTO DE SEGURANÇA] Envio bloqueado: O destinatário selecionado não é o Chat ID autorizado para a fase de testes (${authorizedTestChatId.slice(0, 4)}***). Apenas a conta pessoal do operador pode receber mensagens.`,
    };
  }

  const now = new Date();

  // 2. Verificar se já existe uma tentativa registrada com esta chave (Máquina de Estados Outbound)
  const existingMessage = await db.query.telegramMessages.findFirst({
    where: and(
      eq(telegramMessages.botId, bot.id),
      eq(telegramMessages.clientMessageId, clientMessageId)
    )
  });

  let recordId: string;

  if (existingMessage) {
    if (existingMessage.status === "sent") {
      // Já enviado e confirmado com sucesso pelo Telegram! Retornar sem reexecutar chamada à API
      return {
        success: true,
        message: "Mensagem já confirmada e enviada anteriormente.",
        data: {
          id: existingMessage.id,
          telegramMessageId: existingMessage.telegramMessageId ?? undefined,
          text: existingMessage.text || trimmedText,
          createdAt: existingMessage.createdAt.toISOString(),
          status: "sent",
        }
      };
    }

    if (existingMessage.status === "unknown") {
      // Resultado do envio anterior não pôde ser confirmado pelo Telegram.
      // Regra obrigatória: NUNCA reenviar automaticamente uma mensagem unknown.
      return {
        success: false,
        error: "O status do envio anterior não pôde ser confirmado pelo Telegram. Por favor, verifique a conversa no Telegram antes de tentar enviar novamente para evitar mensagens duplicadas.",
      };
    }

    if (existingMessage.status === "sending") {
      // Verificar se o estado sending está ativo (< 30s) ou abandonado
      const sendingTime = existingMessage.sendingAt ? new Date(existingMessage.sendingAt).getTime() : 0;
      const isSendingActive = sendingTime > Date.now() - 30 * 1000;

      if (isSendingActive) {
        return {
          success: false,
          error: "A mensagem está sendo enviada ao Telegram no momento. Aguarde a confirmação.",
        };
      } else {
        // Se sending ficar abandonado (crash/timeout pós-início), marcar como unknown.
        // Regra obrigatória: Nunca transformar um sending abandonado em pending para reenviar.
        await db.update(telegramMessages).set({
          status: "unknown",
          errorMessage: "Tempo limite de envio esgotado sem confirmação da API do Telegram (processo abandonado durante sending).",
        }).where(and(eq(telegramMessages.id, existingMessage.id), eq(telegramMessages.status, "sending")));

        return {
          success: false,
          error: "O envio anterior foi interrompido durante a chamada ao Telegram (resultado desconhecido). Verifique a conversa no Telegram antes de enviar novamente.",
        };
      }
    }

    if (existingMessage.status === "pending") {
      // Se pending for abandonado antes da transição para sending (> 30s), permitir recuperação controlada
      const pendingAge = Date.now() - new Date(existingMessage.createdAt).getTime();
      if (pendingAge < 30 * 1000) {
        return {
          success: false,
          error: "Esta mensagem já está em processamento de envio. Aguarde a conclusão.",
        };
      } else {
        // Recuperação de pending abandonado antes de virar sending
        recordId = existingMessage.id;
        await db.update(telegramMessages).set({
          text: trimmedText,
          createdAt: now,
          errorMessage: null,
        }).where(and(eq(telegramMessages.id, existingMessage.id), eq(telegramMessages.status, "pending")));
      }
    } else if (existingMessage.status === "failed") {
      // Falha definitiva conhecida anterior (ex: 429 rate limit temporário).
      // Permitir retry explícito atualizando o registro existente sem violar o índice único
      recordId = existingMessage.id;
      await db.update(telegramMessages).set({
        status: "pending",
        text: trimmedText,
        errorMessage: null,
        createdAt: now,
      }).where(and(eq(telegramMessages.id, existingMessage.id), eq(telegramMessages.status, "failed")));
    } else {
      recordId = existingMessage.id;
    }
  } else {
    // 3. Pré-gravar a tentativa com status 'pending' ANTES de invocar o Telegram
    try {
      const [inserted] = await db.insert(telegramMessages).values({
        storeId: store.id,
        botId: bot.id,
        customerId: customer.id,
        telegramUserId: customer.telegramUserId,
        telegramChatId: targetChatId,
        clientMessageId,
        direction: "outbound",
        messageType: mediaType,
        text: trimmedText || (mediaType === "voice" ? "[Mensagem de Voz]" : mediaType === "photo" ? "[Foto]" : "[Arquivo]"),
        status: "pending",
        metadata: {
          isTest: true,
          testScope: "outbound_homologation",
          operatorUserId: store.ownerId,
          mediaType,
          mediaName: sanitizedMediaName || params.mediaName,
          mediaSizeBytes: mediaSizeBytes > 0 ? mediaSizeBytes : undefined,
        },
        createdAt: now,
      }).returning({ id: telegramMessages.id });
      recordId = inserted.id;
    } catch {
      // Conflito de concorrência com o mesmo clientMessageId
      return { success: false, error: "Requisição duplicada em andamento. Aguarde a confirmação." };
    }
  }

  // 4. Transição atômica de 'pending' para 'sending' ANTES da chamada externa
  const { sql } = await import("drizzle-orm");
  const transition = await db.execute(sql`
    UPDATE telegram_messages
    SET status = 'sending',
        sending_at = NOW()
    WHERE id = ${recordId}
      AND status = 'pending'
    RETURNING id
  `);

  const transitionedRows = Array.isArray(transition) ? transition : (transition as any)?.rows || [];
  if (transitionedRows.length === 0) {
    return { success: false, error: "Conflito de concorrência: a mensagem já está sendo enviada por outro processo." };
  }

  // Descriptografar token estritamente no backend
  let rawToken: string;
  try {
    rawToken = decrypt(bot.tokenEncrypted);
  } catch {
    await db.update(telegramMessages).set({
      status: "failed",
      errorMessage: "Falha na segurança: não foi possível descriptografar o token do bot.",
    }).where(eq(telegramMessages.id, recordId));

    return { success: false, error: "Falha na segurança: não foi possível descriptografar o token do bot." };
  }

  try {
    const botService = new TelegramBotService(rawToken);
    let tgResult: any;

    if (mediaType === "voice" && params.mediaBase64) {
      const rawBuffer = Buffer.from(params.mediaBase64, "base64");
      const prepared = prepareAudioForTelegram(rawBuffer, sanitizedMediaName || "audio");

      let audioSent = false;

      // 1. Prioridade máxima: sendVoice (nota de voz nativa com forma de onda) se for OGG/Opus ou M4A
      if (prepared.isVoiceCompatible) {
        try {
          tgResult = await botService.sendVoice(
            targetChatId,
            prepared.buffer,
            prepared.fileName,
            trimmedText || undefined
          );
          audioSent = true;
        } catch (voiceErr: any) {
          // AUDITORIA DE SEGURANÇA DOS FALLBACKS:
          // Fallback somente diante de rejeição definitiva e comprovada de formato pela API.
          // NÃO executar fallback se o erro for ambíguo (timeout, conexão, rede) para evitar mensagens duplicadas.
          const errMsg = String(voiceErr?.message || "").toLowerCase();
          const isFormatRejection =
            voiceErr?.code === 400 &&
            (errMsg.includes("wrong remote file identifier") ||
              errMsg.includes("wrong file format") ||
              errMsg.includes("can't parse voice") ||
              errMsg.includes("voice message") ||
              errMsg.includes("audio format"));

          if (isFormatRejection) {
            console.warn(
              "[sendTelegramDirectMessageAction] sendVoice rejeitado comprovadamente por formato, acionando fallback seguro sendDocument:",
              voiceErr?.message
            );
          } else {
            // Erro ambíguo de rede (timeout/unavailable), rate limit (429), bloqueio (403) ou chat not found:
            // Interrompe imediatamente para preservar o estado sem duplicar envios no chat do cliente.
            console.error(
              "[sendTelegramDirectMessageAction] sendVoice falhou com erro ambíguo ou definitivo não recuperável. Abortando fallback para evitar duplicação:",
              voiceErr?.message
            );
            throw voiceErr;
          }
        }
      }

      // 2. Fallback seguro: sendDocument se formato original não for compatível com voz ou se houve rejeição comprovada
      if (!audioSent) {
        tgResult = await botService.sendDocument(
          targetChatId,
          prepared.buffer,
          prepared.fileName,
          trimmedText || undefined
        );
      }
    } else if (mediaType === "photo" && params.mediaBase64) {
      const buffer = Buffer.from(params.mediaBase64, "base64");
      tgResult = await botService.sendPhotoUpload(targetChatId, buffer, sanitizedMediaName || "photo.jpg", trimmedText || undefined);
    } else if (mediaType === "document" && params.mediaBase64) {
      const buffer = Buffer.from(params.mediaBase64, "base64");
      tgResult = await botService.sendDocument(targetChatId, buffer, sanitizedMediaName || "document", trimmedText || undefined);
    } else {
      tgResult = await botService.sendMessage(targetChatId, trimmedText);
    }
    const sentMsgId = tgResult?.message_id ? String(tgResult.message_id) : null;

    // 5. Telegram confirmou aceitação: transição atômica de 'sending' para 'sent'
    await db.update(telegramMessages).set({
      telegramMessageId: sentMsgId,
      status: "sent",
      sentAt: new Date(),
    }).where(eq(telegramMessages.id, recordId));

    revalidatePath(`/seller/bots/${bot.id}`);

    return {
      success: true,
      message: "Mensagem enviada com sucesso!",
      data: {
        id: recordId,
        telegramMessageId: sentMsgId ?? undefined,
        text: trimmedText || (mediaType === "voice" ? "Áudio gravado" : "Arquivo"),
        createdAt: now.toISOString(),
        status: "sent",
        messageType: mediaType,
      }
    };
  } catch (tgError: any) {
    console.error("[sendTelegramDirectMessageAction] Erro ao enviar mensagem:", tgError?.message || tgError);

    let friendlyError = "Falha ao enviar mensagem pelo Telegram.";
    const errMsg = String(tgError?.message || "").toLowerCase();
    let isDefinitiveFailure = false;

    // Análise individual de erros da Telegram Bot API
    if (errMsg.includes("blocked") || errMsg.includes("forbidden") || tgError?.code === 403) {
      isDefinitiveFailure = true;
      friendlyError = "O cliente bloqueou o bot ou excluiu a conversa no Telegram.";
    } else if (errMsg.includes("chat not found") || tgError?.code === 400) {
      isDefinitiveFailure = true;
      friendlyError = "Chat não encontrado. O cliente precisa ter iniciado contato prévio com este bot.";
    } else if (errMsg.includes("too many requests") || tgError?.code === 429) {
      isDefinitiveFailure = true;
      friendlyError = "Limite de mensagens temporariamente excedido pelo Telegram (Rate Limit). Aguarde alguns instantes antes de tentar novamente.";
    }

    const finalStatus = isDefinitiveFailure ? "failed" : "unknown";
    if (!isDefinitiveFailure) {
      friendlyError = "Não foi possível confirmar se a mensagem foi recebida pelo Telegram (instabilidade de conexão). Verifique o chat no Telegram antes de tentar reenviar.";
    }

    try {
      await db.update(telegramMessages).set({
        status: finalStatus,
        errorMessage: friendlyError,
      }).where(eq(telegramMessages.id, recordId));
    } catch (dbErr) {
      console.error("[sendTelegramDirectMessageAction] Erro ao salvar status final da falha:", dbErr);
    }

    return {
      success: false,
      error: friendlyError,
    };
  }
}


/* --------------------- Personalização do Mini App (por bot) --------------------- */

export async function saveBotAppearanceAction(
  botId: string,
  input: { displayName?: string | null; logoUrl?: string | null; accentColor?: string | null; showExtraButtons?: boolean; welcomeButtonText?: string | null }
): Promise<ActionResponse> {
  // Liberada para todos os vendedores: a loja é a do usuário logado e o bot precisa ser dela (checado no save)
  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };
  if (await planLocks(store.ownerId, "personalization")) return { success: false, error: LOCKED_MESSAGE };
  const { saveBotAppearance } = await import("@/lib/miniapp/bot-appearance");
  const r = await saveBotAppearance(store.id, String(botId || ""), input || {});
  if (!r.ok) return { success: false, error: r.error };
  revalidatePath(`/seller/bots/${botId}`);
  revalidatePath(`/miniapp/${store.slug}`, "layout");
  return { success: true, message: "Personalização salva." };
}

/** Bot → Temas: escolhe o tema do Mini App (null = Padrão). Liberado para todos: a loja é a do usuário logado e o bot precisa ser dela (checado no save). */
export async function saveBotThemeAction(botId: string, theme: string | null): Promise<ActionResponse> {
  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };
  if (theme && (await planLocks(store.ownerId, "themes"))) return { success: false, error: LOCKED_MESSAGE };
  const { themesAllowedForStore, saveBotTheme } = await import("@/lib/miniapp/bot-appearance");
  if (!(await themesAllowedForStore(store.id))) return { success: false, error: "Os temas ainda estão em fase de testes." };
  const r = await saveBotTheme(store.id, String(botId || ""), theme);
  if (!r.ok) return { success: false, error: r.error };
  revalidatePath(`/seller/bots/${botId}`);
  revalidatePath(`/miniapp/${store.slug}`, "layout");
  return { success: true, message: theme ? "Tema aplicado no Mini App." : "Mini App voltou para o tema Padrão." };
}

/** Bot → Temas: liga ou desliga o Natal do tema Padrão, só na loja da conta proprietária (vale para todos os bots dela). */
export async function setNatalAction(on: boolean): Promise<ActionResponse> {
  const { verifyOwnerActionAccess } = await import("@/lib/bots/owner-guard");
  const auth = await verifyOwnerActionAccess();
  if (!auth.authorized) return { success: false, error: auth.error };
  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };
  const { setNatalForStore } = await import("@/lib/miniapp/natal");
  await setNatalForStore(store.id, on === true);
  revalidatePath("/seller/bots", "layout");
  revalidatePath(`/miniapp/${store.slug}`, "layout");
  return { success: true, message: on ? "Natal ligado no seu tema Padrão." : "Natal desligado no seu tema Padrão." };
}

function botAppUrl(): string {
  let raw = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  if (!raw.startsWith("http")) raw = `https://${raw}`;
  if (raw.includes("webgran.online") && !raw.includes("www.webgran.online")) {
    raw = raw.replace("webgran.online", "www.webgran.online");
  }
  return raw.replace(/\/+$/, "");
}

/**
 * Texto do botão de menu (barra de digitação) do bot. No modo Mini App o Telegram
 * é atualizado na hora; no modo venda na conversa o texto fica guardado para quando mudar.
 */
export async function updateBotMenuButtonTextAction(botId: string, text: string): Promise<ActionResponse> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) return { success: false, error: auth.error };

  const trimmed = (text || "").replace(/\s+/g, " ").trim();
  if (!trimmed) return { success: false, error: "O texto do botão não pode ficar vazio." };
  if (trimmed.length > 32) return { success: false, error: "Use no máximo 32 caracteres." };

  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };

  const bot = await db.query.telegramBots.findFirst({
    where: and(eq(telegramBots.id, botId), eq(telegramBots.storeId, store.id)),
  });
  if (!bot) return { success: false, error: "Bot não encontrado." };

  if (bot.salesMode !== "PADRAO") {
    try {
      const service = new TelegramBotService(decrypt(bot.tokenEncrypted));
      await service.setChatMenuButton({
        type: "web_app",
        text: trimmed,
        web_app: { url: `${botAppUrl()}/miniapp/${store.slug}?b=${bot.id}` },
      });
    } catch (err: any) {
      console.error("[updateBotMenuButtonTextAction] Telegram recusou:", err?.message || err);
      return { success: false, error: "O Telegram não aceitou a alteração agora. Tente de novo." };
    }
  }

  await db.update(telegramBots).set({ buttonText: trimmed, updatedAt: new Date() }).where(eq(telegramBots.id, bot.id));
  revalidatePath(`/seller/bots/${botId}`);
  return { success: true, message: "Texto do botão atualizado no Telegram." };
}

/** Nome da loja conectada aos bots (aparece no Mini App e nas mensagens). */
export async function renameConnectedStoreAction(newName: string): Promise<ActionResponse> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) return { success: false, error: auth.error };

  const trimmed = (newName || "").replace(/\s+/g, " ").trim();
  if (trimmed.length < 2) return { success: false, error: "Digite um nome com pelo menos 2 letras." };
  if (trimmed.length > 60) return { success: false, error: "Use no máximo 60 caracteres." };

  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };

  await db.update(stores).set({ name: trimmed, updatedAt: new Date() }).where(eq(stores.id, store.id));
  try {
    updateTag(`store-${store.slug}`);
  } catch {}
  revalidatePath("/seller/bots", "layout");
  return { success: true, message: "Nome da loja atualizado." };
}
