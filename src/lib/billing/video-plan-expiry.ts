/** Dias de tolerância depois do vencimento, antes de bloquear novos envios de vídeo. */
export const VIDEO_GRACE_DAYS = 3;

/** Assinatura que venceu e passou da tolerância (inclui as antigas da SyncPay, que não renovam sozinhas). */
export function videoPlanExpired(sub: { currentPeriodEnd?: Date | string | null }, now = new Date()): boolean {
  if (!sub.currentPeriodEnd) return false;
  return new Date(sub.currentPeriodEnd).getTime() + VIDEO_GRACE_DAYS * 86_400_000 < now.getTime();
}
