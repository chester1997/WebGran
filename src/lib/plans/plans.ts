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
export const PLAN_PRICE_CENTS: Record<PlanId, number> = { free: 0, start: 25000, pro: 35000 };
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

/** Valor a pagar com os descontos. A sobra do abatimento fica para o mês seguinte (o Pix é de no mínimo R$ 1). */
export function planQuote(plan: PlanId, off: { referralCents: number; creditCents: number }) {
  const price = PLAN_PRICE_CENTS[plan];
  if (plan === "free") return { totalCents: 0, referralCents: 0, creditCents: 0 };
  const creditCents = Math.min(off.creditCents, price - off.referralCents - 100);
  return { totalCents: price - off.referralCents - creditCents, referralCents: off.referralCents, creditCents };
}

export interface PlanPaymentRow { id: string; plan: PaidPlanId; amountCents: number; paidAt: string }

export interface PlanView {
  /** false: a migration 0051 ainda não foi rodada */
  ready: boolean;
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
