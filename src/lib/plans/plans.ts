import { isOwnerUser, OWNER_USER_ID } from "@/lib/bots/owner-guard";

/**
 * Assinatura da plataforma: Free (com taxa por venda) e os planos pagos criados no admin.
 * Escondida dos lojistas desde 22/12/2026 (todos ficam na taxa por venda); só a conta proprietária vê.
 * Quem já tinha pago continua sem taxa até o fim do período (isFeeFreeAt). Para liberar a todos de novo, troque para true.
 * Arquivo seguro para o navegador; o que mexe no banco fica em plan-service, plan-catalog e plan-coupons.
 */
export const PLANS_RELEASED: boolean = false;

/** Os testes simulam a Assinatura liberada com WEBGRAN_TEST_PLANS=1 */
const released = () => PLANS_RELEASED || process.env.WEBGRAN_TEST_PLANS === "1";
export const plansEnabledFor = (userId?: string | null): boolean => !!userId && (released() || userId === OWNER_USER_ID);
export const plansVisible = (user?: { id?: string; email?: string | null } | null): boolean => !!user?.id && (released() || isOwnerUser(user));

/** "free" ou o id de um plano do catálogo. No banco também existe "pending": conta nova que ainda não escolheu. */
export type PlanId = string;
export const isPaidPlan = (v: unknown): v is PlanId => typeof v === "string" && v !== "" && v !== "free" && v !== "pending";

/** Recursos que cada plano, inclusive o Free, pode liberar ou bloquear (admin → Planos). A ordem é a da tela. */
export const PLAN_FEATURES = [
  { key: "bots", name: "Bots e Mini App" },
  { key: "videos", name: "Biblioteca de Vídeos" },
  { key: "flows", name: "Meus Fluxos" },
  { key: "repost", name: "Repost" },
  { key: "webstore", name: "Loja Web" },
  { key: "recovery", name: "Recuperação de vendas" },
  { key: "tracking", name: "Traqueamento" },
  { key: "links", name: "Links de Traqueamento" },
  { key: "webhooks", name: "Webhooks" },
  { key: "affiliates", name: "Indique e ganhe" },
  { key: "themes", name: "Temas personalizados" },
  { key: "personalization", name: "Personalização do Mini App" },
  { key: "notifications", name: "Notificações no Mini App" },
] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number]["key"];
export const ALL_FEATURES: PlanFeature[] = PLAN_FEATURES.map((f) => f.key);
/** Tudo o que já está liberado para os lojistas. O Repost só entra num plano quando o dono marcar. */
export const DEFAULT_FEATURES: PlanFeature[] = ALL_FEATURES.filter((f) => f !== "repost");
export const LOCKED_MESSAGE = "Este recurso não faz parte do seu plano. Veja os planos em Conta → Assinatura.";

export interface Plan {
  id: PlanId;
  name: string;
  description: string;
  priceCents: number;
  /** Quantos dias cada pagamento libera */
  days: number;
  features: PlanFeature[];
  /** À venda. Desligado: quem já pagou usa até o fim, mas ninguém assina nem renova. */
  active: boolean;
}
/** Preço por dia: compara planos com durações diferentes. */
export const planRate = (p: Pick<Plan, "priceCents" | "days">) => p.priceCents / p.days;

/** A PushinPay não gera Pix abaixo de R$ 0,50 */
const MIN_PIX = 50;

/** Problema no plano digitado no admin, ou null. Quem define o preço é o dono; só não dá para cobrar menos que o mínimo do Pix. */
export function planError(p: Pick<Plan, "name" | "priceCents" | "days">): string | null {
  if (!p.name.trim()) return "Digite o nome do plano.";
  if (!Number.isSafeInteger(p.priceCents) || p.priceCents > 2_000_000_000) return "Digite um preço válido.";
  if (p.priceCents < MIN_PIX) return "A PushinPay não gera Pix abaixo de R$ 0,50.";
  if (!Number.isInteger(p.days) || p.days < 1 || p.days > 3650) return "A duração vai de 1 a 3650 dias.";
  return null;
}

/** "1.250,50", "250" ou "R$ 250,00" em centavos; NaN se não for um valor. */
export function parseBRL(text: string): number {
  const s = text.replace(/R\$|\s/g, "");
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s.replace(/\./g, "").replace(",", ".")) * 100);
}
export const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** "por mês" para 30 dias; nos outros casos, a duração. */
export const periodLabel = (days: number) => (days === 30 ? "/mês" : days === 365 ? "/ano" : days === 1 ? "por dia" : `por ${days} dias`);

/**
 * O Start/Pro venceu e a conta ainda não decidiu? Ela não vai para o Free sozinha: fica bloqueada até pagar ou trocar.
 * A conta proprietária nunca é bloqueada.
 */
export function planLapsed(userId: string, row: { plan: string; periodEnd: Date | null } | null, now = new Date()): boolean {
  return !!row && isPaidPlan(row.plan) && !(row.periodEnd && row.periodEnd > now) && plansEnabledFor(userId) && !isOwnerUser({ id: userId });
}

/** O que continua funcionando com o plano vencido: consultar, pagar ou trocar de plano, e cuidar do próprio login. */
export function allowedWhenBlocked(method: string, pathname: string): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  // /seller: os números do Dashboard chegam por uma Server Action de leitura
  return pathname === "/seller" || /^\/seller\/assinatura(\/|$)/.test(pathname) || /^\/api\/seller\/(profile|change-password|push\/)/.test(pathname);
}

/** Plano pago em vigor, ou "free". Vencido também dá "free" aqui (não há isenção de taxa); o bloqueio fica em planLapsed. */
export function effectivePlan(row: { plan: string; periodEnd: Date | null } | null, now = new Date()): PlanId {
  return row && isPaidPlan(row.plan) && row.periodEnd && row.periodEnd > now ? row.plan : "free";
}

/* ---------------- Cupons ---------------- */

export interface Coupon {
  id: string;
  code: string;
  kind: "percent" | "fixed";
  /** % ou centavos */
  value: number;
  /** Vazio: vale para todos */
  plans: PlanId[];
  /** Em quantos pagamentos ainda vale para esta conta; null = em todos */
  left: number | null;
}
export const normalizeCoupon = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 30);
export const couponText = (c: Pick<Coupon, "kind" | "value">) => (c.kind === "percent" ? `${c.value}%` : brl(c.value));

export interface PlanQuote { totalCents: number; referralCents: number; creditCents: number; couponCents: number }

/**
 * Valor a pagar. Cupom e indicação não somam: vale o maior. A sobra do abatimento fica para o próximo pagamento
 * e nenhum desconto deixa o Pix abaixo de R$ 1.
 */
export function planQuote(plan: Pick<Plan, "id" | "priceCents">, off: { referralCents: number; creditCents: number }, coupon?: Coupon | null): PlanQuote {
  const price = plan.priceCents;
  const room = Math.max(0, price - 100);
  const referralCents = Math.min(off.referralCents, room);
  const creditCents = Math.min(off.creditCents, room - referralCents);
  const fits = !!coupon && (!coupon.plans.length || coupon.plans.includes(plan.id));
  const couponCents = fits ? Math.min(room, coupon.kind === "percent" ? Math.round((price * coupon.value) / 100) : coupon.value) : 0;
  if (couponCents > referralCents + creditCents) return { totalCents: price - couponCents, referralCents: 0, creditCents: 0, couponCents };
  return { totalCents: price - referralCents - creditCents, referralCents, creditCents, couponCents: 0 };
}

/* ---------------- Tela de Assinatura ---------------- */

export interface PlanPaymentRow { id: string; planName: string; amountCents: number; paidAt: string }

export interface PlanView {
  /** false: não deu para ler os planos agora */
  ready: boolean;
  /** O que o Free libera */
  freeFeatures: PlanFeature[];
  /** Planos à venda, do mais barato ao mais caro */
  plans: Plan[];
  /** Desconto de indicado no primeiro plano */
  referralCents: number;
  /** Abatimento ganho indicando, ainda não usado */
  creditCents: number;
  /** Cupom que a conta já usou e ainda tem mensalidades com desconto */
  coupon: Coupon | null;
  plan: PlanId;
  planName: string;
  /** Preço por dia do plano em vigor (0 no Free) */
  rate: number;
  mustChoose: boolean;
  /** Plano pago em vigor: até quando vale */
  until: string | null;
  /** Nome do plano pago que venceu: a conta está bloqueada até pagar ou mudar para o Free */
  expired: string | null;
  payments: PlanPaymentRow[];
}
