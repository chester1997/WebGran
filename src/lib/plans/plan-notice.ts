/** Com quantos dias de antecedência o vendedor é avisado de que o plano vai vencer. */
export const PLAN_WARN_DAYS = 3;
/** Por quantos dias a faixa "seu plano venceu" continua no painel. */
const EXPIRED_NOTICE_DAYS = 7;
const DAY = 86_400_000;

/** Número do dia no calendário de Brasília (UTC-3, sem horário de verão). */
const brDay = (d: Date) => Math.floor((d.getTime() - 3 * 3_600_000) / DAY);

export interface PlanNotice { kind: "soon" | "expired"; title: string; text: string }

/** Aviso do plano para esta data: faltando 3 dias ou menos, ou vencido há pouco. null = nada a avisar. */
export function planNotice(plan: { name: string; onSale: boolean }, periodEnd: Date, now = new Date()): PlanNotice | null {
  const { name } = plan;
  if (periodEnd <= now) {
    if (now.getTime() - periodEnd.getTime() > EXPIRED_NOTICE_DAYS * DAY) return null;
    return { kind: "expired", title: `Seu plano ${name} venceu`, text: `Seu painel está bloqueado e as vendas estão pausadas. ${plan.onSale ? "Renove" : "Assine outro plano"} ou mude para o Free para liberar.` };
  }
  const days = brDay(periodEnd) - brDay(now);
  if (days > PLAN_WARN_DAYS) return null;
  const when = days <= 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days} dias`;
  return { kind: "soon", title: `Aviso: seu plano ${name} vence ${when}`, text: `${plan.onSale ? "Renove agora e os dias novos somam aos que faltam." : "Este plano saiu de linha: escolha outro em Assinatura."} Se vencer, o painel fica bloqueado e as vendas param até você renovar ou mudar para o Free.` };
}
