import crypto from "crypto";
import { sql } from "drizzle-orm";
import { num, rows } from "@/lib/integrations/db-util";
import { createPlatformPix, isPlatformPixPaid } from "@/lib/billing/platform-pix";
import { AFFILIATE_PLAN_CREDIT_CENTS, REFERRED_PLAN_DISCOUNT_CENTS } from "@/lib/affiliates/affiliate-shared";
import { planNotice, type PlanNotice } from "./plan-notice";
import { getPlanPrices } from "./plan-prices";
import { notifyPlanSale } from "./plan-sale-notice";
import { effectivePlan, isPaidPlan, PLAN_DAYS, PLAN_PRICE_CENTS, planQuote, plansEnabledFor, type PaidPlanId, type PlanId, type PlanView } from "./plans";

interface PlanRow { plan: string; periodStart: Date | null; periodEnd: Date | null }
const date = (v: unknown) => (v ? new Date(v as string) : null);

async function readRow(userId: string): Promise<PlanRow | null> {
  const [r] = await rows(sql`SELECT plan, period_start, period_end FROM seller_plans WHERE user_id = ${userId}`);
  return r ? { plan: String(r.plan), periodStart: date(r.period_start), periodEnd: date(r.period_end) } : null;
}

/** Plano em vigor. Na dúvida (recurso não liberado, erro no banco), a conta é Free. */
export async function currentPlan(userId: string): Promise<{ plan: PlanId; mustChoose: boolean; notice: PlanNotice | null }> {
  if (!plansEnabledFor(userId)) return { plan: "free", mustChoose: false, notice: null };
  try {
    const row = await readRow(userId);
    return { plan: effectivePlan(row), mustChoose: row?.plan === "pending", notice: row && isPaidPlan(row.plan) && row.periodEnd ? planNotice(row.plan, row.periodEnd) : null };
  } catch (e) {
    console.warn("[plans] leitura:", (e as Error)?.message);
    return { plan: "free", mustChoose: false, notice: null };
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
    // Uma falha passageira do banco não pode cobrar taxa de quem paga mensalidade: tenta de novo antes de desistir
    const r = await readRow(userId).catch(() => readRow(userId));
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
    const [row, off, paid, prices] = await Promise.all([
      readRow(userId),
      planDiscounts(userId).catch(() => ({ referralCents: 0, creditCents: 0 })),
      rows(sql`SELECT id, plan, amount_cents, paid_at FROM seller_plan_payments WHERE user_id = ${userId} AND status = 'paid' ORDER BY paid_at DESC LIMIT 12`),
      getPlanPrices(),
    ]);
    const plan = effectivePlan(row);
    return {
      ready: true,
      prices,
      ...off,
      plan,
      mustChoose: row?.plan === "pending",
      until: plan !== "free" && row?.periodEnd ? row.periodEnd.toISOString() : null,
      expired: plan === "free" && row && isPaidPlan(row.plan) ? row.plan : null,
      payments: paid.map((p) => ({ id: String(p.id), plan: String(p.plan) as PaidPlanId, amountCents: num(p.amount_cents), paidAt: date(p.paid_at)!.toISOString() })),
    };
  } catch (e) {
    console.warn("[plans] painel:", (e as Error)?.message);
    return { ready: false, prices: PLAN_PRICE_CENTS, referralCents: 0, creditCents: 0, plan: "free", mustChoose: false, until: null, expired: null, payments: [] };
  }
}

/** Vendas pagas da conta nos últimos 30 dias (base do simulador). */
export async function salesLast30Days(userId: string): Promise<number> {
  const [r] = await rows(sql`
    SELECT count(*) AS n FROM orders o JOIN stores s ON s.id = o.store_id
    WHERE s.owner_id = ${userId} AND o.paid_at > now() - interval '30 days'`);
  return num(r?.n);
}

/** R$ 30 no primeiro plano de quem foi indicado + abatimentos de R$ 50 que a conta ganhou indicando e ainda não usou. */
export async function planDiscounts(userId: string): Promise<{ referralCents: number; creditCents: number }> {
  const [r] = await rows(sql`
    SELECT
      (SELECT referred_by IS NOT NULL FROM users WHERE id = ${userId}) AS referred,
      EXISTS (SELECT 1 FROM seller_plan_payments WHERE user_id = ${userId} AND status = 'paid') AS paid,
      (SELECT COALESCE(SUM(amount_cents), 0) FROM affiliate_plan_credits WHERE affiliate_id = ${userId})
        - (SELECT COALESCE(SUM(credit_cents), 0) FROM seller_plan_payments WHERE user_id = ${userId} AND status = 'paid') AS credit`);
  return { referralCents: r?.referred && !r.paid ? REFERRED_PLAN_DISCOUNT_CENTS : 0, creditCents: Math.max(0, num(r?.credit)) };
}

/* ---------------- Cobrança (Pix na PushinPay da plataforma) ---------------- */

export interface PlanPix { id: string; pixCode: string; amountCents: number; expiresAt: string }

export async function createPlanPix(userId: string, plan: PaidPlanId): Promise<PlanPix> {
  const price = planQuote(plan, await planDiscounts(userId), await getPlanPrices());
  const [open] = await rows(sql`
    SELECT id, pix_code, amount_cents, expires_at FROM seller_plan_payments
    WHERE user_id = ${userId} AND plan = ${plan} AND status = 'pending' AND expires_at > now() + interval '5 minutes'
      AND amount_cents = ${price.totalCents} AND credit_cents = ${price.creditCents}
    ORDER BY created_at DESC LIMIT 1`);
  if (open) return { id: String(open.id), pixCode: String(open.pix_code), amountCents: num(open.amount_cents), expiresAt: date(open.expires_at)!.toISOString() };

  const id = crypto.randomUUID();
  const pix = await createPlatformPix("plan", id, price.totalCents);
  await rows(sql`
    INSERT INTO seller_plan_payments (id, user_id, plan, amount_cents, discount_cents, credit_cents, payment_id, pix_code, expires_at)
    VALUES (${id}, ${userId}, ${plan}, ${price.totalCents}, ${price.referralCents}, ${price.creditCents}, ${pix.paymentId}, ${pix.pixCode}, ${pix.expiresAt})`);
  return { id, pixCode: pix.pixCode, amountCents: price.totalCents, expiresAt: pix.expiresAt };
}

/** Marca o Pix como pago e libera o plano, numa única instrução (repetir não soma dias de novo). true: foi esta chamada que liberou. */
async function applyPayment(id: string): Promise<boolean> {
  const days = sql`make_interval(days => ${PLAN_DAYS}::int)`;
  const prices = await getPlanPrices();
  const ratio = sql`${Math.min(1, prices.start / prices.pro)}::float8`;
  const applied = await rows(sql`
    WITH p AS (
      UPDATE seller_plan_payments SET status = 'paid', paid_at = now() WHERE id = ${id} AND status = 'pending' RETURNING user_id, plan
    ), credit AS (
      -- primeiro plano de um indicado: R$ 50 de abatimento para quem indicou
      INSERT INTO affiliate_plan_credits (referred_id, affiliate_id, amount_cents)
      SELECT p.user_id, u.referred_by, ${AFFILIATE_PLAN_CREDIT_CENTS}::int FROM p JOIN users u ON u.id = p.user_id WHERE u.referred_by IS NOT NULL
      ON CONFLICT DO NOTHING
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
      updated_at = now()
    RETURNING user_id`);
  return applied.length > 0;
}

/** Confere um Pix direto na PushinPay (nunca confia em quem chamou). */
export async function checkPlanPayment(id: string, userId?: string): Promise<"paid" | "pending" | "unknown"> {
  const [p] = await rows(sql`SELECT user_id, status, payment_id, amount_cents FROM seller_plan_payments WHERE id = ${id}`);
  if (!p || (userId && String(p.user_id) !== userId)) return "unknown";
  if (p.status === "paid") return "paid";
  if (!(await isPlatformPixPaid(String(p.payment_id), num(p.amount_cents)))) return "pending";
  // Só quem liberou avisa: webhook, tela aberta e rotina diária podem conferir o mesmo Pix
  if (await applyPayment(id)) await notifyPlanSale(id);
  return "paid";
}

/** Rede de segurança: Pix pago com a tela fechada e sem aviso da PushinPay. */
export async function reconcilePlanPayments(userId?: string): Promise<void> {
  const list = await rows(sql`
    SELECT id FROM seller_plan_payments
    WHERE status = 'pending' AND created_at > now() - interval '3 days' ${userId ? sql`AND user_id = ${userId}` : sql``}
    ORDER BY created_at DESC LIMIT ${userId ? 3 : 40}`);
  await Promise.all(list.map((r) => checkPlanPayment(String(r.id)).catch(() => null)));
}
