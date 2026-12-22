import crypto from "crypto";
import { sql } from "drizzle-orm";
import { num, rows } from "@/lib/integrations/db-util";
import { createPlatformPix, isPlatformPixPaid } from "@/lib/billing/platform-pix";
import { AFFILIATE_PLAN_CREDIT_CENTS, REFERRED_PLAN_DISCOUNT_CENTS } from "@/lib/affiliates/affiliate-shared";
import { cleanFeatures, FREE_KEY, freeFeaturesOf, getFreeFeatures, getPlans } from "./plan-catalog";
import { findCoupon, savedCoupon } from "./plan-coupons";
import { planNotice, type PlanNotice } from "./plan-notice";
import { notifyPlanSale } from "./plan-sale-notice";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { ALL_FEATURES, DEFAULT_FEATURES, effectivePlan, isPaidPlan, planLapsed, planQuote, planRate, plansEnabledFor, type Plan, type PlanFeature, type PlanId, type PlanView } from "./plans";

/** Erro com texto feito para o vendedor ler. */
export class PlanError extends Error {}

interface PlanRow { plan: string; periodStart: Date | null; periodEnd: Date | null }
const date = (v: unknown) => (v ? new Date(v as string) : null);

async function readRow(userId: string): Promise<PlanRow | null> {
  const [r] = await rows(sql`SELECT plan, period_start, period_end FROM seller_plans WHERE user_id = ${userId}`);
  return r ? { plan: String(r.plan), periodStart: date(r.period_start), periodEnd: date(r.period_end) } : null;
}

export interface CurrentPlan { plan: PlanId; mustChoose: boolean; notice: PlanNotice | null; locked: PlanFeature[]; /** Nome do plano vencido: conta bloqueada */ expired: string | null; /** O Repost já está em algum plano: aparece no menu de todos */ repostReleased: boolean }
/** Na dúvida, só o Repost (ainda não liberado para todos) fica fechado. */
const free = (userId: string): CurrentPlan => ({ plan: "free", mustChoose: false, notice: null, locked: isOwnerUser({ id: userId }) ? [] : ["repost"], expired: null, repostReleased: false });

/** Plano em vigor. Se o banco falhar, nada do que já era liberado é bloqueado. */
export async function currentPlan(userId: string): Promise<CurrentPlan> {
  if (!plansEnabledFor(userId)) return free(userId);
  try {
    const [r] = await rows(sql`
      SELECT s.plan, s.period_end, c.name, c.features, c.active,
        (SELECT value FROM system_settings WHERE key = ${FREE_KEY}) AS free_features,
        EXISTS (SELECT 1 FROM plan_catalog x WHERE x.active AND x.features @> '["repost"]'::jsonb) AS repost
      FROM (SELECT 1) one LEFT JOIN seller_plans s ON s.user_id = ${userId} LEFT JOIN plan_catalog c ON c.id = s.plan`);
    if (!r) return free(userId);
    // Quem nunca escolheu plano não tem linha: é Free
    const saved = { plan: String(r.plan ?? "free"), periodEnd: date(r.period_end) };
    const { periodEnd } = saved;
    const plan = effectivePlan(saved);
    const freeList = freeFeaturesOf(r.free_features);
    const features = plan === "free" ? freeList : r.name ? cleanFeatures(r.features) : DEFAULT_FEATURES;
    const lapsed = planLapsed(userId, saved);
    return {
      plan,
      mustChoose: r.plan === "pending",
      notice: isPaidPlan(r.plan) && periodEnd ? planNotice({ name: String(r.name || r.plan), onSale: r.active === true }, periodEnd) : null,
      expired: lapsed ? String(r.name || r.plan) : null,
      // Vencido: o painel todo já está bloqueado; aqui param só as automações que rodam sozinhas
      locked: lapsed ? ["repost", "recovery"] : plan === "free" && isOwnerUser({ id: userId }) ? [] : ALL_FEATURES.filter((f) => !features.includes(f)),
      repostReleased: r.repost === true || freeList.includes("repost"),
    };
  } catch (e) {
    console.warn("[plans] leitura:", (e as Error)?.message);
    return free(userId);
  }
}

/** O plano da conta bloqueia este recurso? */
export async function planLocks(userId: string | null | undefined, feature: PlanFeature): Promise<boolean> {
  return !!userId && (await currentPlan(userId)).locked.includes(feature);
}

/** Igual a planLocks, a partir da loja: recursos bloqueados para o dono dela. */
export async function storeLocked(storeId: string): Promise<PlanFeature[]> {
  try {
    const [r] = await rows(sql`SELECT owner_id FROM stores WHERE id = ${storeId}`);
    return r?.owner_id ? (await currentPlan(String(r.owner_id))).locked : [];
  } catch {
    return [];
  }
}

const recent = new Map<string, { until: number; locked: Promise<PlanFeature[]> }>();
/** storeLocked guardado por 1 minuto, para o Mini App não consultar o plano a cada tela. */
export function storeLockedRecent(storeId: string, now = Date.now()): Promise<PlanFeature[]> {
  const hit = recent.get(storeId);
  if (hit && hit.until > now) return hit.locked;
  if (recent.size > 2000) recent.clear();
  const locked = storeLocked(storeId);
  recent.set(storeId, { until: now + 60_000, locked });
  return locked;
}

/** Nesta data a conta estava no Start/Pro? (venda sem taxa) */
export async function isFeeFreeAt(userId: string, at: Date): Promise<boolean> {
  // Vale mesmo com a Assinatura escondida: quem já pagou não volta a pagar taxa antes do fim do período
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
  const days = plan === "free" ? null : (await getPlans()).find((p) => p.id === plan)?.days;
  if (days === undefined) throw new PlanError("Plano inválido.");
  const end = days === null ? sql`NULL` : sql`now() + make_interval(days => ${days}::int)`;
  const start = days === null ? sql`NULL` : sql`now()`;
  await rows(sql`
    INSERT INTO seller_plans (user_id, plan, period_start, period_end) VALUES (${userId}, ${plan}, ${start}, ${end})
    ON CONFLICT (user_id) DO UPDATE SET plan = EXCLUDED.plan, period_start = EXCLUDED.period_start, period_end = EXCLUDED.period_end, updated_at = now()`);
}

export async function getPlanView(userId: string): Promise<PlanView> {
  try {
    const [row, off, coupon, paid, plans, freeFeatures] = await Promise.all([
      readRow(userId),
      planDiscounts(userId).catch(() => ({ referralCents: 0, creditCents: 0 })),
      savedCoupon(userId),
      rows(sql`
        SELECT p.id, COALESCE(c.name, p.plan) AS plan_name, p.amount_cents, p.paid_at FROM seller_plan_payments p LEFT JOIN plan_catalog c ON c.id = p.plan
        WHERE p.user_id = ${userId} AND p.status = 'paid' ORDER BY p.paid_at DESC LIMIT 12`),
      getPlans(),
      getFreeFeatures().catch(() => DEFAULT_FEATURES),
    ]);
    const plan = effectivePlan(row);
    const current = plans.find((p) => p.id === plan);
    return {
      ready: true,
      freeFeatures,
      plans: plans.filter((p) => p.active),
      ...off,
      coupon,
      plan,
      planName: plan === "free" ? "Free" : current?.name ?? plan,
      rate: current ? planRate(current) : 0,
      mustChoose: row?.plan === "pending",
      until: plan !== "free" && row?.periodEnd ? row.periodEnd.toISOString() : null,
      expired: row && planLapsed(userId, row) ? plans.find((p) => p.id === row.plan)?.name ?? row.plan : null,
      payments: paid.map((p) => ({ id: String(p.id), planName: String(p.plan_name), amountCents: num(p.amount_cents), paidAt: date(p.paid_at)!.toISOString() })),
    };
  } catch (e) {
    console.warn("[plans] painel:", (e as Error)?.message);
    return { ready: false, freeFeatures: DEFAULT_FEATURES, plans: [], referralCents: 0, creditCents: 0, coupon: null, plan: "free", planName: "Free", rate: 0, mustChoose: false, until: null, expired: null, payments: [] };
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

export interface PlanPix { id: string; pixCode: string; amountCents: number; days: number; expiresAt: string }

/** Sem código, usa o cupom que a conta já tem em andamento. */
export async function createPlanPix(userId: string, planId: PlanId, code?: string | null): Promise<PlanPix> {
  const [plans, row, off] = await Promise.all([getPlans(), readRow(userId), planDiscounts(userId)]);
  const plan = plans.find((p) => p.id === planId && p.active);
  if (!plan) throw new PlanError("Este plano não está mais à venda. Atualize a página.");
  const current = plans.find((p) => p.id === effectivePlan(row));
  if (current && current.id !== plan.id && planRate(plan) < planRate(current)) throw new PlanError(`Você está no ${current.name}. Dá para mudar para o ${plan.name} quando ele vencer.`);

  const found = code ? await findCoupon(userId, code) : null;
  if (found?.error) throw new PlanError(found.error);
  const coupon = found?.coupon ?? (await savedCoupon(userId));
  const price = planQuote(plan, off, coupon);
  const couponId = price.couponCents ? coupon!.id : null;

  const [open] = await rows(sql`
    SELECT id, pix_code, amount_cents, expires_at FROM seller_plan_payments
    WHERE user_id = ${userId} AND plan = ${plan.id} AND status = 'pending' AND expires_at > now() + interval '5 minutes'
      AND amount_cents = ${price.totalCents} AND credit_cents = ${price.creditCents} AND days = ${plan.days} AND coupon_id IS NOT DISTINCT FROM ${couponId}::uuid
    ORDER BY created_at DESC LIMIT 1`);
  if (open) return { id: String(open.id), pixCode: String(open.pix_code), amountCents: num(open.amount_cents), days: plan.days, expiresAt: date(open.expires_at)!.toISOString() };

  const id = crypto.randomUUID();
  const pix = await createPlatformPix("plan", id, price.totalCents);
  await rows(sql`
    INSERT INTO seller_plan_payments (id, user_id, plan, amount_cents, discount_cents, credit_cents, coupon_id, coupon_cents, days, payment_id, pix_code, expires_at)
    VALUES (${id}, ${userId}, ${plan.id}, ${price.totalCents}, ${price.referralCents}, ${price.creditCents}, ${couponId}, ${price.couponCents}, ${plan.days}, ${pix.paymentId}, ${pix.pixCode}, ${pix.expiresAt})`);
  return { id, pixCode: pix.pixCode, amountCents: price.totalCents, days: plan.days, expiresAt: pix.expiresAt };
}

/** Marca o Pix como pago e libera o plano, numa única instrução (repetir não soma dias de novo). true: foi esta chamada que liberou. */
async function applyPayment(id: string): Promise<boolean> {
  const rate = (plan: ReturnType<typeof sql>) => sql`(SELECT c.price_cents::float8 / c.days FROM plan_catalog c WHERE c.id = ${plan})`;
  const was = rate(sql`s.plan`);
  const now = rate(sql`EXCLUDED.plan`);
  const bought = sql`(EXCLUDED.period_end - EXCLUDED.period_start)`;
  const applied = await rows(sql`
    WITH p AS (
      UPDATE seller_plan_payments SET status = 'paid', paid_at = now() WHERE id = ${id} AND status = 'pending' RETURNING user_id, plan, days
    ), credit AS (
      -- primeiro plano de um indicado: R$ 50 de abatimento para quem indicou
      INSERT INTO affiliate_plan_credits (referred_id, affiliate_id, amount_cents)
      SELECT p.user_id, u.referred_by, ${AFFILIATE_PLAN_CREDIT_CENTS}::int FROM p JOIN users u ON u.id = p.user_id WHERE u.referred_by IS NOT NULL
      ON CONFLICT DO NOTHING
    )
    INSERT INTO seller_plans AS s (user_id, plan, period_start, period_end)
    SELECT user_id, plan, now(), now() + make_interval(days => days) FROM p
    ON CONFLICT (user_id) DO UPDATE SET
      plan = CASE WHEN s.period_end > now() AND ${was} > ${now} THEN s.plan ELSE EXCLUDED.plan END,
      period_start = CASE WHEN s.period_end > now() THEN s.period_start ELSE now() END,
      period_end = CASE
        WHEN s.period_end > now() AND s.plan = EXCLUDED.plan THEN s.period_end + ${bought}
        -- Pix antigo de um plano menor pago já estando num maior: vira dias do maior, na proporção do preço
        WHEN s.period_end > now() AND ${was} > ${now} THEN s.period_end + ${bought} * (${now} / ${was})
        -- subiu de plano: os dias que sobraram viram dias do novo, na proporção do preço
        WHEN s.period_end > now() THEN EXCLUDED.period_end + (s.period_end - now()) * COALESCE(${was} / ${now}, 0)
        ELSE EXCLUDED.period_end END,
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
