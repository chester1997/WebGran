import { sql } from "drizzle-orm";
import { num, rows, str } from "@/lib/integrations/db-util";
import { FREE_KEY, getFreeFeatures, getPlans, jsonList, packFeatures } from "./plan-catalog";
import { subStatus, type AdminCoupon, type AdminPlan, type CouponInput, type PlansAdminData } from "./plan-admin-shared";
import { PlanError } from "./plan-service";
import { isPaidPlan, planRate, type Plan, type PlanFeature } from "./plans";

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

export async function loadPlansAdmin(now = new Date()): Promise<PlansAdminData> {
  const [plans, freeFeatures, usage, coupons, people, payments] = await Promise.all([
    getPlans(),
    getFreeFeatures(),
    rows(sql`
      SELECT c.id, (SELECT count(*) FROM seller_plans s WHERE s.plan = c.id AND s.period_end > now()) AS subscribers, ${usedSql(sql`c.id`)} AS used
      FROM plan_catalog c`),
    rows(sql`
      SELECT c.*, count(DISTINCT p.user_id) AS sellers, count(p.id) AS payments, COALESCE(sum(p.coupon_cents), 0) AS discount_cents, COALESCE(sum(p.amount_cents), 0) AS paid_cents
      FROM plan_coupons c LEFT JOIN seller_plan_payments p ON p.coupon_id = c.id AND p.status = 'paid'
      GROUP BY c.id ORDER BY c.created_at DESC`),
    rows(sql`
      SELECT u.id, u.name, u.email, u.created_at, s.plan, s.period_end, pay.n, pay.total, pay.last_at, pay.last_plan,
        g.id AS grant_id, g.plan AS grant_plan, g.created_at AS grant_at, g.new_end AS grant_end,
        x.plan AS x_plan, x.amount_cents AS x_cents, x.created_at AS x_at
      FROM users u
      LEFT JOIN seller_plans s ON s.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT count(*) AS n, COALESCE(sum(p.amount_cents), 0) AS total, max(p.paid_at) AS last_at, (array_agg(p.plan ORDER BY p.paid_at DESC))[1] AS last_plan
        FROM seller_plan_payments p WHERE p.user_id = u.id AND p.status = 'paid') pay ON true
      LEFT JOIN LATERAL (SELECT * FROM plan_grants g WHERE g.user_id = u.id AND g.undone_at IS NULL ORDER BY g.created_at DESC LIMIT 1) g ON true
      LEFT JOIN LATERAL (
        SELECT p.plan, p.amount_cents, p.created_at FROM seller_plan_payments p
        WHERE p.user_id = u.id AND p.status = 'pending' AND p.expires_at < now() AND p.created_at > now() - interval '30 days' AND p.created_at > COALESCE(pay.last_at, '-infinity')
          AND NOT (s.plan = p.plan AND COALESCE(s.period_end > now(), false))
        ORDER BY p.created_at DESC LIMIT 1) x ON true
      WHERE u.role NOT IN ('admin', 'super_admin') OR pay.n > 0 OR s.period_end > now()
      ORDER BY u.created_at DESC LIMIT 5000`),
    rows(sql`
      SELECT p.id, p.user_id, p.plan, p.amount_cents, p.paid_at, k.code FROM seller_plan_payments p LEFT JOIN plan_coupons k ON k.id = p.coupon_id
      WHERE p.status = 'paid' ORDER BY p.paid_at DESC LIMIT 5000`),
  ]);
  const name = (id: unknown) => plans.find((p) => p.id === id)?.name ?? String(id);
  return {
    now: now.toISOString(),
    freeFeatures,
    plans: plans.map((p): AdminPlan => {
      const u = usage.find((r) => r.id === p.id);
      return { ...p, subscribers: num(u?.subscribers), used: u?.used === true };
    }),
    coupons: coupons.map((c): AdminCoupon => ({
      id: String(c.id), code: String(c.code), kind: c.kind === "fixed" ? "fixed" : "percent", value: num(c.value), plans: jsonList(c.plans),
      cycles: c.cycles === null ? null : num(c.cycles), maxUses: c.max_uses === null ? null : num(c.max_uses), startsAt: iso(c.starts_at), endsAt: iso(c.ends_at), active: c.active === true,
      sellers: num(c.sellers), payments: num(c.payments), discountCents: num(c.discount_cents), paidCents: num(c.paid_cents),
    })),
    subscribers: people.map((r) => {
      const until = r.period_end ? new Date(r.period_end as string) : null;
      const active = isPaidPlan(r.plan) && !!until && until > now;
      const last = active || isPaidPlan(r.plan) ? r.plan : str(r.last_plan) ?? str(r.grant_plan);
      const grantLast = !!r.grant_at && (!r.last_at || new Date(r.grant_at as string) > new Date(r.last_at as string));
      return {
        id: String(r.id), name: String(r.name), email: String(r.email), joinedAt: iso(r.created_at)!,
        status: subStatus(active, until, !!last, now),
        planId: last ? String(last) : null, planName: last ? name(last) : null,
        until: active ? until!.toISOString() : null,
        origin: !active ? null : grantLast ? "grant" as const : num(r.n) > 0 ? "paid" as const : "test" as const,
        grantId: active && grantLast && iso(r.grant_end) === until!.toISOString() ? String(r.grant_id) : null,
        payments: num(r.n), paidCents: num(r.total),
        unpaid: r.x_at ? { planName: name(r.x_plan), amountCents: num(r.x_cents), at: iso(r.x_at)! } : null,
      };
    }),
    payments: payments.map((p) => ({ id: String(p.id), userId: String(p.user_id), planId: String(p.plan), planName: name(p.plan), amountCents: num(p.amount_cents), couponCode: str(p.code), paidAt: iso(p.paid_at)! })),
  };
}

const usedSql = (id: ReturnType<typeof sql>) => sql`(
  EXISTS (SELECT 1 FROM seller_plan_payments p WHERE p.plan = ${id}) OR EXISTS (SELECT 1 FROM seller_plans s WHERE s.plan = ${id})
  OR EXISTS (SELECT 1 FROM plan_grants g WHERE g.plan = ${id} OR g.prev_plan = ${id}))`;

/* ---------------- Planos ---------------- */

const slug = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "plano";

/** Sem id, cria. O preço novo vale para os próximos Pix. */
export async function savePlan(p: Omit<Plan, "id" | "active"> & { id?: string }): Promise<void> {
  const features = packFeatures(p.features);
  const name = p.name.trim().slice(0, 40);
  const text = p.description.trim().slice(0, 120);
  if (p.id) {
    const done = await rows(sql`
      UPDATE plan_catalog SET name = ${name}, description = ${text}, price_cents = ${p.priceCents}, days = ${p.days}, features = ${features}::jsonb, updated_at = now()
      WHERE id = ${p.id} RETURNING id`);
    if (!done.length) throw new PlanError("Este plano não existe mais.");
    return;
  }
  const taken = new Set(["free", "pending", ...(await getPlans()).map((x) => x.id)]);
  let id = slug(name);
  for (let i = 2; taken.has(id); i++) id = `${slug(name)}-${i}`;
  await rows(sql`INSERT INTO plan_catalog (id, name, description, price_cents, days, features) VALUES (${id}, ${name}, ${text}, ${p.priceCents}, ${p.days}, ${features}::jsonb)`);
}

/** O que o Free libera. */
export async function saveFreeFeatures(features: PlanFeature[]): Promise<void> {
  await rows(sql`INSERT INTO system_settings (key, value) VALUES (${FREE_KEY}, ${packFeatures(features)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`);
}

export async function setPlanActive(id: string, active: boolean): Promise<void> {
  await rows(sql`UPDATE plan_catalog SET active = ${active}, updated_at = now() WHERE id = ${id}`);
}

export async function deletePlan(id: string): Promise<void> {
  const done = await rows(sql`DELETE FROM plan_catalog c WHERE c.id = ${id} AND NOT ${usedSql(sql`c.id`)} RETURNING id`);
  if (!done.length) throw new PlanError("Este plano já teve assinante e não pode ser excluído. Tire da venda.");
}

/* ---------------- Cupons ---------------- */

export async function saveCoupon(c: CouponInput): Promise<void> {
  const plans = JSON.stringify(c.plans);
  const [dup] = await rows(sql`SELECT id FROM plan_coupons WHERE code = ${c.code}`);
  if (dup && String(dup.id) !== c.id) throw new PlanError("Já existe um cupom com este código.");
  if (c.id) {
    await rows(sql`
      UPDATE plan_coupons SET code = ${c.code}, kind = ${c.kind}, value = ${c.value}, plans = ${plans}::jsonb, cycles = ${c.cycles}, max_uses = ${c.maxUses}, starts_at = ${c.startsAt}, ends_at = ${c.endsAt}
      WHERE id = ${c.id}`);
  } else {
    await rows(sql`
      INSERT INTO plan_coupons (code, kind, value, plans, cycles, max_uses, starts_at, ends_at)
      VALUES (${c.code}, ${c.kind}, ${c.value}, ${plans}::jsonb, ${c.cycles}, ${c.maxUses}, ${c.startsAt}, ${c.endsAt})`);
  }
}

export async function setCouponActive(id: string, active: boolean): Promise<void> {
  await rows(sql`UPDATE plan_coupons SET active = ${active} WHERE id = ${id}`);
}

export async function deleteCoupon(id: string): Promise<void> {
  const done = await rows(sql`DELETE FROM plan_coupons c WHERE c.id = ${id} AND NOT EXISTS (SELECT 1 FROM seller_plan_payments p WHERE p.coupon_id = c.id) RETURNING id`);
  if (!done.length) throw new PlanError("Este cupom já entrou em um Pix e não pode ser excluído. Desligue.");
}

/* ---------------- Cortesia ---------------- */

/** Dá dias sem cobrar. Se a conta já tem um plano valendo, os dias somam aos que faltam. */
export async function grantPlan(userId: string, planId: string, days: number): Promise<void> {
  const plans = await getPlans();
  const plan = plans.find((p) => p.id === planId);
  if (!plan) throw new PlanError("Plano inválido.");
  const [now] = await rows(sql`SELECT plan FROM seller_plans WHERE user_id = ${userId} AND period_end > now()`);
  const current = plans.find((p) => p.id === now?.plan);
  if (current && planRate(current) > planRate(plan)) throw new PlanError(`Este vendedor já está no ${current.name}. Dê dias do ${current.name}.`);
  await rows(sql`
    WITH old AS (SELECT plan, period_start, period_end FROM seller_plans WHERE user_id = ${userId}),
    up AS (
      INSERT INTO seller_plans AS s (user_id, plan, period_start, period_end) VALUES (${userId}, ${planId}, now(), now() + make_interval(days => ${days}::int))
      ON CONFLICT (user_id) DO UPDATE SET plan = EXCLUDED.plan,
        period_start = CASE WHEN s.period_end > now() THEN s.period_start ELSE now() END,
        period_end = GREATEST(s.period_end, now()) + make_interval(days => ${days}::int), updated_at = now()
      RETURNING period_end
    )
    INSERT INTO plan_grants (user_id, plan, days, prev_plan, prev_start, prev_end, new_end)
    SELECT ${userId}::uuid, ${planId}, ${days}::int, old.plan, old.period_start, old.period_end, up.period_end FROM up LEFT JOIN old ON true`);
}

/** Volta ao estado de antes da cortesia, se nada mudou no plano desde então. */
export async function undoGrant(id: string): Promise<void> {
  const done = await rows(sql`
    WITH g AS (
      UPDATE plan_grants g SET undone_at = now() FROM seller_plans s
      WHERE g.id = ${id} AND g.undone_at IS NULL AND s.user_id = g.user_id AND s.plan = g.plan AND s.period_end = g.new_end
      RETURNING g.user_id, g.prev_plan, g.prev_start, g.prev_end
    )
    UPDATE seller_plans s SET plan = COALESCE(g.prev_plan, 'free'), period_start = g.prev_start, period_end = g.prev_end, updated_at = now()
    FROM g WHERE s.user_id = g.user_id RETURNING s.user_id`);
  if (!done.length) throw new PlanError("O plano deste vendedor já mudou depois da cortesia. Não dá para desfazer.");
}
