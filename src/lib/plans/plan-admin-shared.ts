import { parseBRL, type Plan, type PlanFeature } from "./plans";

/** Tipos e contas da aba Planos do admin (seguro para o navegador). */

export interface AdminPlan extends Plan {
  /** Assinantes com o plano valendo agora */
  subscribers: number;
  /** Já foi assinado ou dado alguma vez: não pode ser excluído, só tirado da venda */
  used: boolean;
}

export interface AdminCoupon {
  id: string;
  code: string;
  kind: "percent" | "fixed";
  value: number;
  plans: string[];
  cycles: number | null;
  maxUses: number | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  /** Vendedores que pagaram com ele */
  sellers: number;
  payments: number;
  discountCents: number;
  paidCents: number;
}
export type CouponState = "on" | "off" | "soon" | "ended" | "full";
export const COUPON_STATE: Record<CouponState, string> = { on: "Valendo", off: "Desligado", soon: "Ainda não começou", ended: "Venceu", full: "Limite atingido" };
export function couponState(c: AdminCoupon, now: Date): CouponState {
  if (!c.active) return "off";
  if (c.endsAt && new Date(c.endsAt) <= now) return "ended";
  if (c.startsAt && new Date(c.startsAt) > now) return "soon";
  return c.maxUses !== null && c.sellers >= c.maxUses ? "full" : "on";
}

export type SubStatus = "active" | "ending" | "left" | "never";
export const SUB_STATUS: Record<SubStatus, string> = { active: "Ativo", ending: "Vence em breve", left: "Deixou de assinar", never: "Nunca assinou" };
/** Com quantos dias ou menos o plano aparece em "Vence em breve". */
export const ENDING_DAYS = 7;

export interface Subscriber {
  id: string;
  name: string;
  email: string;
  joinedAt: string;
  status: SubStatus;
  /** Plano em vigor ou, para quem saiu, o último */
  planId: string | null;
  planName: string | null;
  until: string | null;
  /** De onde veio o plano em vigor */
  origin: "paid" | "grant" | "test" | null;
  /** Dá para desfazer a última cortesia */
  grantId: string | null;
  payments: number;
  paidCents: number;
  /** Último Pix de plano que venceu sem pagamento, nos últimos 30 dias */
  unpaid: { planName: string; amountCents: number; at: string } | null;
}

export interface PlanPayment { id: string; userId: string; planId: string; planName: string; amountCents: number; couponCode: string | null; paidAt: string }

export interface PlansAdminData {
  freeFeatures: PlanFeature[];
  now: string;
  plans: AdminPlan[];
  coupons: AdminCoupon[];
  subscribers: Subscriber[];
  payments: PlanPayment[];
}

export function subStatus(planActive: boolean, until: Date | null, everHad: boolean, now: Date): SubStatus {
  if (planActive && until) return until.getTime() - now.getTime() <= ENDING_DAYS * 86_400_000 ? "ending" : "active";
  return everHad ? "left" : "never";
}

/** "2026-12" no calendário de Brasília. */
export const monthKey = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 7);

export interface MonthRevenue { key: string; totalCents: number; byPlan: { id: string; name: string; cents: number; count: number }[] }
/** Os últimos `count` meses, do mais novo ao mais antigo, com o que entrou em cada plano. */
export function revenueByMonth(payments: PlanPayment[], now: Date, count = 6): MonthRevenue[] {
  const [y, m] = monthKey(now).split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const key = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7);
    const byPlan = new Map<string, MonthRevenue["byPlan"][number]>();
    for (const p of payments) {
      if (monthKey(new Date(p.paidAt)) !== key) continue;
      const row = byPlan.get(p.planId) ?? { id: p.planId, name: p.planName, cents: 0, count: 0 };
      row.cents += p.amountCents;
      row.count++;
      byPlan.set(p.planId, row);
    }
    const list = [...byPlan.values()].sort((a, b) => b.cents - a.cents);
    return { key, totalCents: list.reduce((s, r) => s + r.cents, 0), byPlan: list };
  });
}

/** Planilha que o Excel em português abre certo: ponto e vírgula, acentos e nada que vire fórmula. */
export function subscribersCsv(list: Subscriber[]): string {
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
  const cell = (v: string | number) => {
    const s = String(v);
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const lines = [
    ["Nome", "E-mail", "Situação", "Plano", "Vale até", "Pagamentos", "Total pago", "Cadastro"],
    ...list.map((s) => [s.name, s.email, SUB_STATUS[s.status], s.planName ?? "", day(s.until), s.payments, (s.paidCents / 100).toFixed(2).replace(".", ","), day(s.joinedAt)]),
  ];
  return "﻿" + lines.map((l) => l.map(cell).join(";")).join("\r\n");
}

/** Datas digitadas no admin valem no horário de Brasília: início às 00h e fim às 23h59. */
export const dayStart = (d: string) => (d ? `${d}T00:00:00-03:00` : null);
export const dayEnd = (d: string) => (d ? `${d}T23:59:59-03:00` : null);
export const isoDay = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - 3 * 3_600_000).toISOString().slice(0, 10) : "");

export interface CouponInput { id?: string; code: string; kind: "percent" | "fixed"; value: number; plans: string[]; cycles: number | null; maxUses: number | null; startsAt: string | null; endsAt: string | null }
export function couponError(c: CouponInput): string | null {
  const count = (v: number | null) => v === null || (Number.isInteger(v) && v >= 1 && v <= 1_000_000);
  if (!/^[A-Z0-9_-]{2,30}$/.test(c.code)) return "O código precisa ter de 2 a 30 letras ou números, sem espaço.";
  if (c.kind === "percent" ? !(Number.isInteger(c.value) && c.value >= 1 && c.value <= 100) : !(Number.isSafeInteger(c.value) && c.value >= 1 && c.value <= 2_000_000_000)) return c.kind === "percent" ? "O desconto vai de 1% a 100%." : "Digite um valor de desconto válido.";
  if (!count(c.cycles)) return "Digite em quantos pagamentos o desconto vale.";
  if (!count(c.maxUses)) return "Digite quantos vendedores podem usar.";
  if (c.startsAt && c.endsAt && new Date(c.endsAt) <= new Date(c.startsAt)) return "A data final precisa ser depois da inicial.";
  return null;
}
export const parseDiscount = (kind: "percent" | "fixed", text: string) => (kind === "fixed" ? parseBRL(text) : /^\d{1,3}%?$/.test(text.trim()) ? parseInt(text, 10) : NaN);
