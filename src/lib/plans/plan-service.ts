import crypto from "crypto";
import { sql } from "drizzle-orm";
import { num, rows } from "@/lib/integrations/db-util";
import { effectivePlan, isPaidPlan, PLAN_DAYS, PLAN_NAME, PLAN_PRICE_CENTS, plansEnabledFor, type PaidPlanId, type PlanId, type PlanView } from "./plans";

interface PlanRow { plan: string; periodStart: Date | null; periodEnd: Date | null }
const date = (v: unknown) => (v ? new Date(v as string) : null);

async function readRow(userId: string): Promise<PlanRow | null> {
  const [r] = await rows(sql`SELECT plan, period_start, period_end FROM seller_plans WHERE user_id = ${userId}`);
  return r ? { plan: String(r.plan), periodStart: date(r.period_start), periodEnd: date(r.period_end) } : null;
}

/** Plano em vigor. Na dúvida (recurso não liberado, erro no banco), a conta é Free. */
export async function currentPlan(userId: string): Promise<{ plan: PlanId; mustChoose: boolean }> {
  if (!plansEnabledFor(userId)) return { plan: "free", mustChoose: false };
  try {
    const row = await readRow(userId);
    return { plan: effectivePlan(row), mustChoose: row?.plan === "pending" };
  } catch (e) {
    console.warn("[plans] leitura:", (e as Error)?.message);
    return { plan: "free", mustChoose: false };
  }
}

/** O plano da conta (Start) bloqueia Integrações, Biblioteca de Vídeos e Meus Fluxos? */
export async function planLocks(userId?: string | null): Promise<boolean> {
  return !!userId && (await currentPlan(userId)).plan === "start";
}

/** Igual a planLocks, a partir da loja. */
export async function planLocksStore(storeId: string): Promise<boolean> {
  try {
    const [r] = await rows(sql`SELECT owner_id FROM stores WHERE id = ${storeId}`);
    return planLocks(r?.owner_id ? String(r.owner_id) : null);
  } catch {
    return false;
  }
}

/** Nesta data a conta estava no Start/Pro? (venda sem taxa) */
export async function isFeeFreeAt(userId: string, at: Date): Promise<boolean> {
  if (!plansEnabledFor(userId)) return false;
  try {
    const r = await readRow(userId);
    return !!r && isPaidPlan(r.plan) && !!r.periodStart && !!r.periodEnd && at >= r.periodStart && at < r.periodEnd;
  } catch (e) {
    console.warn("[plans] taxa:", (e as Error)?.message);
    return false;
  }
}

/** Conta nova: precisa escolher um plano antes de usar o painel. */
export async function markPlanPending(userId: string): Promise<void> {
  await rows(sql`INSERT INTO seller_plans (user_id, plan) VALUES (${userId}, 'pending') ON CONFLICT DO NOTHING`);
}

export async function chooseFree(userId: string): Promise<{ ok: boolean }> {
  const r = await rows(sql`
    INSERT INTO seller_plans (user_id, plan) VALUES (${userId}, 'free')
    ON CONFLICT (user_id) DO UPDATE SET plan = 'free', period_start = NULL, period_end = NULL, updated_at = now()
    WHERE seller_plans.period_end IS NULL OR seller_plans.period_end <= now()
    RETURNING user_id`);
  return { ok: r.length > 0 };
}

/** Só para a conta proprietária testar sem pagar (ver actions). */
export async function setPlanForTest(userId: string, plan: PlanId): Promise<void> {
  const end = plan === "free" ? sql`NULL` : sql`now() + make_interval(days => ${PLAN_DAYS}::int)`;
  const start = plan === "free" ? sql`NULL` : sql`now()`;
  await rows(sql`
    INSERT INTO seller_plans (user_id, plan, period_start, period_end) VALUES (${userId}, ${plan}, ${start}, ${end})
    ON CONFLICT (user_id) DO UPDATE SET plan = EXCLUDED.plan, period_start = EXCLUDED.period_start, period_end = EXCLUDED.period_end, updated_at = now()`);
}

export async function getPlanView(userId: string): Promise<PlanView> {
  try {
    const [row, paid] = await Promise.all([
      readRow(userId),
      rows(sql`SELECT id, plan, amount_cents, paid_at FROM seller_plan_payments WHERE user_id = ${userId} AND status = 'paid' ORDER BY paid_at DESC LIMIT 12`),
    ]);
    const plan = effectivePlan(row);
    return {
      ready: true,
      plan,
      mustChoose: row?.plan === "pending",
      until: plan !== "free" && row?.periodEnd ? row.periodEnd.toISOString() : null,
      expired: plan === "free" && row && isPaidPlan(row.plan) ? row.plan : null,
      payments: paid.map((p) => ({ id: String(p.id), plan: String(p.plan) as PaidPlanId, amountCents: num(p.amount_cents), paidAt: date(p.paid_at)!.toISOString() })),
    };
  } catch (e) {
    console.warn("[plans] painel:", (e as Error)?.message);
    return { ready: false, plan: "free", mustChoose: false, until: null, expired: null, payments: [] };
  }
}

/** Vendas pagas da conta nos últimos 30 dias (base do simulador). */
export async function salesLast30Days(userId: string): Promise<number> {
  const [r] = await rows(sql`
    SELECT count(*) AS n FROM orders o JOIN stores s ON s.id = o.store_id
    WHERE s.owner_id = ${userId} AND o.paid_at > now() - interval '30 days'`);
  return num(r?.n);
}

/* ---------------- Cobrança (Pix na conta SyncPay da plataforma) ---------------- */

const BASE = "https://api.syncpayments.com.br/api/partner/v1";

async function credentials() {
  const { SyncPayPlatformBillingService } = await import("@/lib/billing/syncpay-platform-billing-service");
  return SyncPayPlatformBillingService.getPlatformCredentials();
}

export interface PlanPix { id: string; pixCode: string; amountCents: number; expiresAt: string }

export async function createPlanPix(user: { id: string; name?: string | null; email?: string | null }, plan: PaidPlanId): Promise<PlanPix> {
  const [open] = await rows(sql`
    SELECT id, pix_code, amount_cents, expires_at FROM seller_plan_payments
    WHERE user_id = ${user.id} AND plan = ${plan} AND status = 'pending' AND amount_cents = ${PLAN_PRICE_CENTS[plan]} AND expires_at > now() + interval '5 minutes'
    ORDER BY created_at DESC LIMIT 1`);
  if (open) return { id: String(open.id), pixCode: String(open.pix_code), amountCents: num(open.amount_cents), expiresAt: date(open.expires_at)!.toISOString() };

  const { SyncPayAuthService } = await import("@/lib/payments/providers/syncpay");
  const { clientId, clientSecret } = await credentials();
  const id = crypto.randomUUID();
  const amountCents = PLAN_PRICE_CENTS[plan];
  const app = (process.env.NEXT_PUBLIC_APP_URL || "https://www.webgran.online").replace(/\/+$/, "");
  const send = async (fresh: boolean) =>
    fetch(`${BASE}/cash-in`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await SyncPayAuthService.getAccessToken(clientId, clientSecret, fresh)}`, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: amountCents / 100,
        description: `WebGran - plano ${PLAN_NAME[plan]} (${PLAN_DAYS} dias)`,
        webhook_url: `${app}/api/webhooks/syncpay/plans?p=${id}`,
        client: { name: user.name || "Vendedor WebGran", email: user.email || "vendedor@webgran.online" },
      }),
    });
  let res = await send(false);
  if (res.status === 401) res = await send(true);
  const data = await res.json().catch(() => null);
  const paymentId = data?.identifier || data?.reference_id || data?.id || data?.transaction_id;
  const pixCode = data?.pix_code || data?.pix_copia_e_cola || data?.qr_code || data?.br_code || data?.emv;
  if (!res.ok || !paymentId || !pixCode) {
    console.error("[plans] cash-in recusado:", res.status);
    throw new Error("PIX_FAILED");
  }
  const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
  await rows(sql`
    INSERT INTO seller_plan_payments (id, user_id, plan, amount_cents, payment_id, pix_code, expires_at)
    VALUES (${id}, ${user.id}, ${plan}, ${amountCents}, ${String(paymentId)}, ${String(pixCode)}, ${expiresAt})`);
  return { id, pixCode: String(pixCode), amountCents, expiresAt };
}

/** Marca o Pix como pago e libera o plano, numa única instrução (repetir não soma dias de novo). */
async function applyPayment(id: string): Promise<void> {
  const days = sql`make_interval(days => ${PLAN_DAYS}::int)`;
  const ratio = sql`${PLAN_PRICE_CENTS.start / PLAN_PRICE_CENTS.pro}::float8`;
  await rows(sql`
    WITH p AS (
      UPDATE seller_plan_payments SET status = 'paid', paid_at = now() WHERE id = ${id} AND status = 'pending' RETURNING user_id, plan
    )
    INSERT INTO seller_plans AS s (user_id, plan, period_start, period_end)
    SELECT user_id, plan, now(), now() + ${days} FROM p
    ON CONFLICT (user_id) DO UPDATE SET
      plan = CASE WHEN s.period_end > now() AND s.plan = 'pro' THEN 'pro' ELSE EXCLUDED.plan END,
      period_start = CASE WHEN s.period_end > now() THEN s.period_start ELSE now() END,
      period_end = CASE
        WHEN s.period_end > now() AND s.plan = EXCLUDED.plan THEN s.period_end + ${days}
        -- Start -> Pro: os dias que sobraram do Start viram dias de Pro, na proporção do preço
        WHEN s.period_end > now() AND s.plan = 'start' THEN now() + ${days} + (s.period_end - now()) * ${ratio}
        -- Pix antigo do Start pago já estando no Pro
        WHEN s.period_end > now() AND s.plan = 'pro' THEN s.period_end + ${days} * ${ratio}
        ELSE now() + ${days} END,
      updated_at = now()`);
}

/** Confere um Pix direto na SyncPay (nunca confia em quem chamou). */
export async function checkPlanPayment(id: string, userId?: string): Promise<"paid" | "pending" | "unknown"> {
  const [p] = await rows(sql`SELECT user_id, status, payment_id FROM seller_plan_payments WHERE id = ${id}`);
  if (!p || (userId && String(p.user_id) !== userId)) return "unknown";
  if (p.status === "paid") return "paid";
  const { syncPayProvider, isSyncPayPaymentConfirmed } = await import("@/lib/payments/providers/syncpay");
  const { clientId, clientSecret } = await credentials();
  const data = await syncPayProvider.getPixPaymentStatus(String(p.payment_id), clientId, clientSecret);
  if (!data || !isSyncPayPaymentConfirmed("", data)) return "pending";
  await applyPayment(id);
  return "paid";
}

/** Rede de segurança: Pix pago com a tela fechada e sem aviso da SyncPay. */
export async function reconcilePlanPayments(userId?: string): Promise<void> {
  const list = await rows(sql`
    SELECT id FROM seller_plan_payments
    WHERE status = 'pending' AND created_at > now() - interval '3 days' ${userId ? sql`AND user_id = ${userId}` : sql``}
    ORDER BY created_at DESC LIMIT ${userId ? 3 : 40}`);
  await Promise.all(list.map((r) => checkPlanPayment(String(r.id)).catch(() => null)));
}
