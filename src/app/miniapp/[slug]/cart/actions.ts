"use server";

import { cookies } from "next/headers";
import { getMiniAppSession } from "@/lib/telegram/session";
import { CheckoutService, CheckoutItemInput, CheckoutResult } from "@/lib/orders/checkout-service";

export type { CheckoutItemInput, CheckoutResult };

export async function createCheckoutSession(
  storeSlug: string,
  items: CheckoutItemInput[],
  couponCode?: string,
  paymentGateway?: "mercadopago" | "pushinpay" | "syncpay"
): Promise<CheckoutResult> {
  try {
    const session = await getMiniAppSession();
    if (!session?.storeId || !session?.customerId) {
      return { success: false, error: "Sessão não encontrada. Reinicie o Mini App." };
    }

    const cookieStore = await cookies();
    const sessionId =
      cookieStore.get(`wg_sid_${storeSlug}`)?.value ||
      cookieStore.get("wg_session_id")?.value ||
      null;

    return await CheckoutService.createCheckout({
      storeId: session.storeId,
      customerId: session.customerId,
      storeSlug,
      items,
      couponCode,
      paymentGateway,
      sessionId,
      originBotId: session.originBotId || null,
    });
  } catch (error: any) {
    console.error("[actions.createCheckoutSession] Unexpected error:", error);
    return { success: false, error: error.message || "Erro interno ao processar pedido" };
  }
}

/**
 * Cartão de crédito (Mercado Pago, à vista). Fase de testes: só a loja da conta proprietária.
 * Devolve se o cartão aparece nesta loja e a chave pública que o formulário do Mercado Pago usa.
 */
export async function getCardCheckoutConfig(storeSlug: string): Promise<{ enabled: boolean; publicKey: string | null }> {
  const off = { enabled: false, publicKey: null };
  try {
    const { getStoreBySlug } = await import("@/lib/store-cache");
    const { cardAllowedForOwner, ensureMpPublicKey, isCardEnabledForSeller } = await import("@/lib/payments/mp-card");
    const store = await getStoreBySlug(storeSlug);
    if (!store?.ownerId || !cardAllowedForOwner(store.ownerId)) return off;
    // O vendedor desligou o cartão em Gateways
    if (!(await isCardEnabledForSeller(store.ownerId))) return off;
    const publicKey = await ensureMpPublicKey(store.ownerId);
    return publicKey ? { enabled: true, publicKey } : off;
  } catch {
    return off;
  }
}

/** Fecha o pedido no cartão de crédito (o cartão chega só como token do Mercado Pago) */
export async function createCardCheckout(
  storeSlug: string,
  items: CheckoutItemInput[],
  card: import("@/lib/payments/mp-card").CardPaymentInput,
  couponCode?: string
): Promise<CheckoutResult> {
  try {
    const session = await getMiniAppSession();
    if (!session?.storeId || !session?.customerId) {
      return { success: false, error: "Sessão não encontrada. Reinicie o Mini App." };
    }
    if (!card?.token || !card?.paymentMethodId) return { success: false, error: "Dados do cartão incompletos." };

    const cookieStore = await cookies();
    const sessionId = cookieStore.get(`wg_sid_${storeSlug}`)?.value || cookieStore.get("wg_session_id")?.value || null;

    return await CheckoutService.createCheckout({
      storeId: session.storeId,
      customerId: session.customerId,
      storeSlug,
      items,
      couponCode,
      paymentGateway: "mercadopago",
      sessionId,
      originBotId: session.originBotId || null,
      card,
    });
  } catch (error: any) {
    console.error("[actions.createCardCheckout] Unexpected error:", error);
    return { success: false, error: "Erro ao processar o cartão. Tente de novo." };
  }
}
