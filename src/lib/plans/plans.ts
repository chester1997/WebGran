import { isOwnerUser, OWNER_USER_ID } from "@/lib/bots/owner-guard";

/**
 * Assinatura da plataforma (Free com taxa, Start e Pro mensais). Liberada para todos,
 * inclusive a escolha de plano no cadastro. Para voltar a ser só da conta proprietária, troque para false.
 */
export const PLANS_RELEASED: boolean = true;

export const plansEnabledFor = (userId?: string | null): boolean => !!userId && (PLANS_RELEASED || userId === OWNER_USER_ID);
export const plansVisible = (user?: { id?: string; email?: string | null } | null): boolean => !!user?.id && (PLANS_RELEASED || isOwnerUser(user));

export type PlanId = "free" | "start" | "pro";
export type PaidPlanId = Exclude<PlanId, "free">;
export const isPaidPlan = (v: unknown): v is PaidPlanId => v === "start" || v === "pro";

export const PLAN_NAME: Record<PlanId, string> = { free: "Free", start: "Start", pro: "Pro" };
export type PlanPrices = Record<PlanId, number>;
/** Preços padrão. Os que valem são os do admin (Preços Start e Pro): ver getPlanPrices em plan-prices.ts. */
export const PLAN_PRICE_CENTS: PlanPrices = { free: 0, start: 25000, pro: 35000 };
/** A PushinPay não gera Pix abaixo de R$ 0,50 */
const MIN_PIX = 50;

/** Problema nos preços (em centavos), ou null. Quem define o valor é o dono; só não dá para cobrar menos que o mínimo do Pix. */
export function planPriceError(start: number, pro: number): string | null {
  for (const [name, v] of [["Start", start], ["Pro", pro]] as const) {
    if (!Number.isSafeInteger(v)) return `Digite um valor válido para o ${name}.`;
    if (v < MIN_PIX) return `A PushinPay não gera Pix abaixo de R$ 0,50 (preço do ${name}).`;
  }
  return null;
}

/** "1.250,50", "250" ou "R$ 250,00" em centavos; NaN se não for um valor. */
export function parseBRL(text: string): number {
  const s = text.replace(/R\$|\s/g, "");
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s.replace(/\./g, "").replace(",", ".")) * 100);
}
export const PLAN_DAYS = 30;

/** O que o Start não tem. */
export const LOCKED_ON_START = ["Traqueamento", "Links de Traqueamento", "Webhooks", "Biblioteca de Vídeos", "Meus Fluxos"];
export const LOCKED_HREFS = ["/seller/integracoes", "/seller/videos", "/seller/fluxos"];
export const isLockedHref = (href: string) => LOCKED_HREFS.some((p) => href === p || href.startsWith(p + "/"));
export const LOCKED_MESSAGE = "Este recurso não faz parte do plano Start. Mude para o Pro em Conta → Assinatura.";

/** Plano em vigor: Start/Pro só valem até a data; depois a conta volta para o Free. */
export function effectivePlan(row: { plan: string; periodEnd: Date | null } | null, now = new Date()): PlanId {
  return row && isPaidPlan(row.plan) && row.periodEnd && row.periodEnd > now ? row.plan : "free";
}

/** Valor a pagar com os descontos. A sobra do abatimento fica para o mês seguinte (o desconto nunca deixa o Pix abaixo de R$ 1). */
export function planQuote(plan: PlanId, off: { referralCents: number; creditCents: number }, prices: PlanPrices) {
  const price = prices[plan];
  if (plan === "free") return { totalCents: 0, referralCents: 0, creditCents: 0 };
  const room = Math.max(0, price - 100);
  const referralCents = Math.min(off.referralCents, room);
  const creditCents = Math.min(off.creditCents, room - referralCents);
  return { totalCents: price - referralCents - creditCents, referralCents, creditCents };
}

export interface PlanPaymentRow { id: string; plan: PaidPlanId; amountCents: number; paidAt: string }

export interface PlanView {
  /** false: a migration 0051 ainda não foi rodada */
  ready: boolean;
  /** Preços em vigor, em centavos */
  prices: PlanPrices;
  /** Desconto de indicado no primeiro plano */
  referralCents: number;
  /** Abatimento ganho indicando, ainda não usado */
  creditCents: number;
  plan: PlanId;
  mustChoose: boolean;
  /** Start/Pro em vigor: até quando vale */
  until: string | null;
  /** Start/Pro que venceu */
  expired: PaidPlanId | null;
  payments: PlanPaymentRow[];
}
