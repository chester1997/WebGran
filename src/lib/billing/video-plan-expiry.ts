/** Dias de tolerância depois do vencimento, antes de bloquear novos envios de vídeo. */
const GRACE_DAYS = 3;

/** Assinatura paga pela PushinPay (sem token da SyncPay) que venceu e passou da tolerância. */
export function videoPlanExpired(sub: { syncpaySubscriptionToken?: string | null; currentPeriodEnd?: Date | string | null }, now = new Date()): boolean {
  if (sub.syncpaySubscriptionToken || !sub.currentPeriodEnd) return false;
  return new Date(sub.currentPeriodEnd).getTime() + GRACE_DAYS * 86_400_000 < now.getTime();
}
