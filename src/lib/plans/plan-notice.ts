import { PLAN_NAME, type PaidPlanId } from "./plans";

/** Com quantos dias de antecedência o vendedor é avisado de que o plano vai vencer. */
export const PLAN_WARN_DAYS = 3;
/** Por quantos dias a faixa "seu plano venceu" continua no painel. */
const EXPIRED_NOTICE_DAYS = 7;
const DAY = 86_400_000;

/** Número do dia no calendário de Brasília (UTC-3, sem horário de verão). */
const brDay = (d: Date) => Math.floor((d.getTime() - 3 * 3_600_000) / DAY);

export interface PlanNotice { kind: "soon" | "expired"; title: string; text: string }

/** Aviso do plano para esta data: faltando 3 dias ou menos, ou vencido há pouco. null = nada a avisar. */
export function planNotice(plan: PaidPlanId, periodEnd: Date, now = new Date()): PlanNotice | null {
  const name = PLAN_NAME[plan];
  if (periodEnd <= now) {
    if (now.getTime() - periodEnd.getTime() > EXPIRED_NOTICE_DAYS * DAY) return null;
    return { kind: "expired", title: `Seu plano ${name} venceu`, text: "Sua conta voltou para o Free, com taxa por venda. Renove para voltar a vender sem taxa." };
  }
  const days = brDay(periodEnd) - brDay(now);
  if (days > PLAN_WARN_DAYS) return null;
  const when = days <= 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days} dias`;
  return { kind: "soon", title: `Aviso: seu plano ${name} vence ${when}`, text: "Renove agora e os 30 dias novos somam aos que faltam. Se vencer, a conta volta para o Free, com taxa por venda." };
}
