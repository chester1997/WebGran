import crypto from "crypto";
import { sql } from "drizzle-orm";
import { num, rows } from "@/lib/integrations/db-util";
import { VIDEO_GRACE_DAYS } from "./video-plan-expiry";
import { createPlatformPix, isPlatformPixPaid } from "./platform-pix";


export async function createVideoPlanPix(userId: string, plan: { id: string; price: unknown }): Promise<{ id: string; pixCode: string; amountCents: number; expiresAt: string }> {
  const amountCents = Math.round(Number(plan.price) * 100);
  const [open] = await rows(sql`
    SELECT id, pix_code, expires_at FROM video_plan_payments
    WHERE user_id = ${userId} AND plan_id = ${plan.id} AND status = 'pending' AND amount_cents = ${amountCents} AND expires_at > now() + interval '5 minutes'
    ORDER BY created_at DESC LIMIT 1`);
  if (open) return { id: String(open.id), pixCode: String(open.pix_code), amountCents, expiresAt: new Date(open.expires_at as string).toISOString() };
  const id = crypto.randomUUID();
  const pix = await createPlatformPix("video", id, amountCents);
  await rows(sql`
    INSERT INTO video_plan_payments (id, user_id, plan_id, amount_cents, payment_id, pix_code, expires_at)
    VALUES (${id}, ${userId}, ${plan.id}, ${amountCents}, ${pix.paymentId}, ${pix.pixCode}, ${pix.expiresAt})`);
  return { id, pixCode: pix.pixCode, amountCents, expiresAt: pix.expiresAt };
}

/** Marca como pago e libera 30 dias, numa única instrução (repetir não soma de novo). Mesmo plano em dia: soma ao que resta. */
async function applyVideoPayment(id: string): Promise<void> {
  const now = sql`(now() AT TIME ZONE 'utc')`;
  const days = sql`interval '30 days'`;
  await rows(sql`
    WITH p AS (
      UPDATE video_plan_payments SET status = 'paid', paid_at = now() WHERE id = ${id} AND status = 'pending' RETURNING user_id, plan_id
    ), cur AS (
      SELECT s.id FROM video_library_subscriptions s JOIN p ON p.user_id = s.seller_id
      ORDER BY (s.status = 'ACTIVE') DESC, s.created_at DESC LIMIT 1
    ), up AS (
      UPDATE video_library_subscriptions s SET
        current_period_start = ${now},
        current_period_end = CASE WHEN s.status = 'ACTIVE' AND s.plan_id = p.plan_id AND s.current_period_end > ${now} THEN s.current_period_end ELSE ${now} END + ${days},
        plan_id = p.plan_id, status = 'ACTIVE', syncpay_subscription_token = NULL, cancelled_at = NULL, updated_at = ${now}
      FROM p, cur WHERE s.id = cur.id RETURNING s.id
    )
    INSERT INTO video_library_subscriptions (seller_id, plan_id, status, current_period_start, current_period_end)
    SELECT user_id, plan_id, 'ACTIVE', ${now}, ${now} + ${days} FROM p WHERE NOT EXISTS (SELECT 1 FROM up)`);
}

export async function checkVideoPayment(id: string, userId?: string): Promise<"paid" | "pending" | "unknown"> {
  const [p] = await rows(sql`SELECT user_id, status, payment_id, amount_cents FROM video_plan_payments WHERE id = ${id}`);
  if (!p || (userId && String(p.user_id) !== userId)) return "unknown";
  if (p.status === "paid") return "paid";
  if (!(await isPlatformPixPaid(String(p.payment_id), num(p.amount_cents)))) return "pending";
  await applyVideoPayment(id);
  return "paid";
}

/** Encerra as assinaturas vencidas. Os vídeos ficam guardados; para voltar, o vendedor paga um novo Pix na PushinPay. */
export async function expireVideoPlans(): Promise<void> {
  await rows(sql`
    UPDATE video_library_subscriptions
    SET status = 'EXPIRED', syncpay_subscription_token = NULL, updated_at = (now() AT TIME ZONE 'utc')
    WHERE status = 'ACTIVE' AND current_period_end + make_interval(days => ${VIDEO_GRACE_DAYS}::int) < (now() AT TIME ZONE 'utc')`);
}

/** Rede de segurança: Pix pago com a tela fechada e sem aviso da PushinPay. */
export async function reconcileVideoPayments(): Promise<void> {
  const list = await rows(sql`SELECT id FROM video_plan_payments WHERE status = 'pending' AND created_at > now() - interval '3 days' ORDER BY created_at DESC LIMIT 40`);
  await Promise.all(list.map((r) => checkVideoPayment(String(r.id)).catch(() => null)));
}
