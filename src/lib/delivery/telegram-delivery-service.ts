import { TelegramBotService } from "@/lib/telegram/bot";

export interface DeliveryTestResult {
  success: boolean;
  chatName?: string;
  chatType?: string;
  error?: string;
}

export class TelegramDeliveryService {
  /**
   * Tests if the bot is connected and has administrator permissions in the target Telegram chat/group.
   */
  static async validateBotAndChatPermission(
    botToken: string,
    telegramChatId: string,
    botId?: string
  ): Promise<DeliveryTestResult> {
    try {
      const botService = new TelegramBotService(botToken);
      
      // 1. Validate Chat Exists
      const chatInfo = await botService.getChat(telegramChatId);
      
      // 2. Resolve bot ID if not provided
      let targetBotId = botId;
      if (!targetBotId) {
        const me = await botService.getMe();
        targetBotId = String(me.id);
      }

      // 3. Check Bot Membership and Admin Rights in Chat
      let botMember: any = null;
      try {
        botMember = await botService.getChatMember(telegramChatId, targetBotId);
      } catch (err: any) {
        return {
          success: false,
          error: `O bot não é membro do grupo/canal (${telegramChatId}): ${err.message}`,
        };
      }

      const isAdmin = botMember.status === 'administrator' || botMember.status === 'creator';
      const canInvite = botMember.status === 'creator' || botMember.can_invite_users === true;

      if (!isAdmin) {
        return {
          success: false,
          error: `O bot não possui privilégios de Administrador no grupo/canal (${telegramChatId}).`,
        };
      }

      if (!canInvite) {
        return {
          success: false,
          error: `O bot é Administrador no grupo/canal (${telegramChatId}), mas NÃO possui a permissão de Convidar Usuários (can_invite_users).`,
        };
      }

      return {
        success: true,
        chatName: chatInfo.title || chatInfo.username || `Chat ${telegramChatId}`,
        chatType: chatInfo.type,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Bot sem permissão ou grupo/canal não encontrado.",
      };
    }
  }

  /**
   * Checks if the buyer is already a member of the target group/channel.
   */
  static async checkBuyerMembership(
    botToken: string,
    telegramChatId: string,
    telegramUserId: string
  ): Promise<boolean> {
    try {
      const botService = new TelegramBotService(botToken);
      const member = await botService.getChatMember(telegramChatId, telegramUserId);
      const status = member?.status;
      if (status === 'restricted') return member?.is_member === true;
      return status === 'member' || status === 'administrator' || status === 'creator';
    } catch {
      return false;
    }
  }

  /**
   * Creates a single-use invite link for the target group/channel.
   */
  static async createTelegramInvite(
    botToken: string,
    telegramChatId: string,
    productTitle: string,
    orderId?: string,
    expireDateTimestamp?: number
  ): Promise<{ inviteLink: string; expireDate?: number | null }> {
    const botService = new TelegramBotService(botToken);
    
    const linkName = orderId ? `WebGran-${orderId.slice(0, 8)}` : `Acesso - ${productTitle.slice(0, 15)}`;

    const linkObj = await botService.createChatInviteLink(
      telegramChatId,
      linkName,
      1, // single-use link for the buyer
      expireDateTimestamp
    );

    if (!linkObj || !linkObj.invite_link) {
      throw new Error(`Falha ao gerar link de convite único para o grupo ${telegramChatId}.`);
    }

    return { 
      inviteLink: linkObj.invite_link,
      expireDate: linkObj.expire_date || expireDateTimestamp || null
    };
  }

  /** Cancela um convite antigo. Nunca lança: o convite pode já ter sido usado ou criado por outro bot. */
  static async revokeInvite(botToken: string, telegramChatId: string, inviteLink: string): Promise<void> {
    try {
      await new TelegramBotService(botToken).revokeChatInviteLink(telegramChatId, inviteLink);
    } catch (err) {
      console.warn("[TelegramDeliveryService] Convite antigo não cancelado:", (err as Error)?.message);
    }
  }

  /**
   * Sanitizes and validates a support contact URL for Telegram inline button.
   * Only allows valid HTTPS links (https://t.me/..., https://wa.me/..., https://...)
   * or normalizes Telegram @usernames / usernames to https://t.me/...
   * Rejects http:, javascript:, data:, and malformed inputs.
   */
  static sanitizeSupportUrl(url?: string | null): string | null {
    if (!url) return null;
    const trimmed = String(url).trim();
    if (!trimmed) return null;

    // Reject dangerous protocols
    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith("javascript:") ||
      lower.startsWith("data:") ||
      lower.startsWith("vbscript:") ||
      lower.startsWith("file:")
    ) {
      return null;
    }

    // Support Telegram username or t.me shortcuts
    if (
      trimmed.startsWith("@") ||
      trimmed.startsWith("t.me/") ||
      (!trimmed.includes("://") && /^[a-zA-Z0-9_]{5,32}$/.test(trimmed))
    ) {
      const clean = trimmed
        .replace(/^https?:\/\/t\.me\//i, "")
        .replace(/^t\.me\//i, "")
        .replace(/^@+/, "")
        .replace(/\/+$/, "")
        .trim();
      if (/^[a-zA-Z0-9_]{5,32}$/.test(clean)) {
        return `https://t.me/${clean}`;
      }
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") {
        return null;
      }
      if (!parsed.hostname || parsed.hostname.length < 3) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  /**
   * Sends the automated payment confirmation message directly to the buyer's private bot chat using telegramUserId.
   */
  static async sendPaymentConfirmationMessage(
    botToken: string,
    telegramUserId: string,
    productTitle: string,
    inviteLink: string,
    isAlreadyMember: boolean = false,
    deliveryFailed: boolean = false,
    storeSlug?: string,
    supportContactUrl?: string | null
  ): Promise<boolean> {
    const botService = new TelegramBotService(botToken);
    // HTML com o nome escapado: "_", "*" ou "[" no nome do produto quebravam o Markdown e a mensagem não saía
    const esc = (v: string) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const title = esc(productTitle);

    let rawAppUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://www.webgran.online");
    if (!rawAppUrl.startsWith("http")) rawAppUrl = `https://${rawAppUrl}`;
    if (rawAppUrl.includes("webgran.online") && !rawAppUrl.includes("www.webgran.online")) {
      rawAppUrl = rawAppUrl.replace("webgran.online", "www.webgran.online");
    }
    const appUrl = rawAppUrl.replace(/\/+$/, "");

    let msgText = "";
    let inlineKeyboard: Array<Array<{ text: string; url?: string; web_app?: { url: string } }>> = [];

    const isWebAppLink = inviteLink.includes("/miniapp") || inviteLink.includes("access=") || inviteLink.includes("startapp=");

    if (deliveryFailed) {
      msgText = `🎉 <b>PAGAMENTO CONFIRMADO!</b>\n\nSeu pagamento foi recebido.\n\n⚠️ Estamos finalizando a liberação do seu acesso.\n\nVocê não precisa pagar novamente.`;
      inlineKeyboard.push([
        { 
          text: "🔄 TENTAR LIBERAR ACESSO", 
          web_app: { url: storeSlug ? `${appUrl}/miniapp/${storeSlug}/accesses` : `${appUrl}/miniapp` } 
        }
      ]);
    } else if (isAlreadyMember) {
      msgText = `🎉 <b>PAGAMENTO CONFIRMADO!</b>\n\n📦 <b>${title}</b>\n\nVocê já possui acesso ao conteúdo.`;
      inlineKeyboard.push([
        isWebAppLink 
          ? { text: "🔴 ASSISTIR AGORA", web_app: { url: inviteLink } }
          : { text: "🔴 ASSISTIR AGORA", url: inviteLink }
      ]);
    } else {
      msgText = `🎉 <b>PAGAMENTO CONFIRMADO!</b>\n\nSeu pagamento foi identificado com sucesso.\n\n📦 <b>Produto:</b>\n${title}\n\n🔐 Seu acesso foi liberado.\n\nClique abaixo para acessar:`;
      inlineKeyboard.push([
        isWebAppLink 
          ? { text: "🔴 ASSISTIR AGORA", web_app: { url: inviteLink } }
          : { text: "🔴 ASSISTIR AGORA", url: inviteLink }
      ]);
    }

    // Botão adicional 🆘 SUPORTE (se configurado pelo lojista e seguro)
    const validSupportUrl = this.sanitizeSupportUrl(supportContactUrl);
    if (validSupportUrl) {
      inlineKeyboard.push([
        { text: "🆘 SUPORTE", url: validSupportUrl }
      ]);
    }

    try {
      await botService.sendMessage(telegramUserId, msgText, { inline_keyboard: inlineKeyboard }, "HTML");
    } catch (err) {
      // Se a formatação ainda assim for recusada, manda sem formatação para o cliente não ficar sem o acesso
      if (!/parse entities|can't parse|cant parse/i.test(String((err as Error)?.message || ""))) throw err;
      const plain = msgText.replace(/<\/?b>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      await botService.sendMessage(telegramUserId, plain, { inline_keyboard: inlineKeyboard });
    }
    return true;
  }

  /**
   * Alias for backward compatibility.
   */
  static async deliverToCustomer(
    botToken: string,
    telegramUserId: string,
    productTitle: string,
    deliveryUrl: string,
    storeSlug?: string,
    supportContactUrl?: string | null
  ): Promise<boolean> {
    return this.sendPaymentConfirmationMessage(
      botToken,
      telegramUserId,
      productTitle,
      deliveryUrl,
      false,
      false,
      storeSlug,
      supportContactUrl
    );
  }
}

