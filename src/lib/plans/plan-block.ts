import { neon } from "@neondatabase/serverless";
import { planLapsed } from "./plans";

/** Texto para quem tenta comprar numa loja com o plano vencido. Não expõe o motivo ao cliente final. */
export const STORE_PAUSED_MESSAGE = "Esta loja está com as vendas pausadas no momento. Tente novamente mais tarde.";
export const PLAN_BLOCKED_MESSAGE = "Seu plano venceu. Renove ou mude para o Free em Conta → Assinatura para voltar a usar.";

/**
 * O Start/Pro desta conta venceu e ela ainda não pagou nem mudou para o Free? Então o painel fica só para ver e a loja não vende.
 * Leve de propósito: também roda no middleware. Se o banco falhar, não bloqueia ninguém.
 */
export async function planBlocked(userId: string | null | undefined): Promise<boolean> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL_UNPOOLED;
  if (!userId || !url) return false;
  try {
    const [r] = await neon(url)`SELECT plan, period_end FROM seller_plans WHERE user_id = ${userId}`;
    return !!r && planLapsed(userId, { plan: String(r.plan), periodEnd: r.period_end ? new Date(r.period_end) : null });
  } catch (e) {
    console.warn("[plans] bloqueio:", (e as Error)?.message);
    return false;
  }
}
