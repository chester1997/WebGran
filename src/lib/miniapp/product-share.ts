import { decrypt } from "@/lib/encryption";

/**
 * Link de compartilhar um produto do Mini App.
 *
 * - Bot com "Main Mini App" ligado no BotFather: t.me/bot?startapp=p_<produto> abre o Mini App direto no produto.
 * - Sem isso, o Telegram não abre Mini App por link: t.me/bot?start=p_<produto> abre a conversa e o bot
 *   responde na hora com o produto e o botão que abre o Mini App nele.
 */
const mainAppCache = new Map<string, { has: boolean; at: number }>();
const TTL = 30 * 60 * 1000;

async function hasMainMiniApp(botId: string, tokenEncrypted: string): Promise<boolean> {
  const hit = mainAppCache.get(botId);
  if (hit && Date.now() - hit.at < TTL) return hit.has;
  try {
    const res = await fetch(`https://api.telegram.org/bot${decrypt(tokenEncrypted)}/getMe`, { signal: AbortSignal.timeout(1500), cache: "no-store" });
    const d = await res.json();
    const has = Boolean(d?.result?.has_main_web_app);
    mainAppCache.set(botId, { has, at: Date.now() });
    return has;
  } catch {
    return false;
  }
}

/** Parâmetro do produto no link (o /start aceita até 64 caracteres: usa o id se o slug não couber) */
export function productStartParam(product: { id: string; slug: string | null }): string {
  return product.slug && /^[A-Za-z0-9_-]{1,62}$/.test(product.slug) ? `p_${product.slug}` : `p_${product.id}`;
}

export async function productShareUrl(
  bot: { id: string; username: string | null; tokenEncrypted: string } | null | undefined,
  product: { id: string; slug: string | null },
  fallbackUrl: string
): Promise<string> {
  if (!bot?.username) return fallbackUrl;
  const param = productStartParam(product);
  return (await hasMainMiniApp(bot.id, bot.tokenEncrypted))
    ? `https://t.me/${bot.username}?startapp=${param}`
    : `https://t.me/${bot.username}?start=${param}`;
}
