"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import * as Admin from "@/lib/plans/plan-admin";
import { couponError, type CouponInput } from "@/lib/plans/plan-admin-shared";
import { PlanError } from "@/lib/plans/plan-service";
import { ALL_FEATURES, isPaidPlan, normalizeCoupon, planError, type PlanFeature } from "@/lib/plans/plans";

export type Res = { ok: true } | { ok: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Só a conta proprietária mexe em planos, cupons e cortesias. */
async function run(fn: () => Promise<void>): Promise<Res> {
  try {
    if (!isOwnerUser(await requireAdmin())) return { ok: false, error: "Sem permissão." };
    await fn();
    revalidatePath("/admin/precos");
    revalidatePath("/seller/assinatura", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof PlanError) return { ok: false, error: e.message };
    console.error("[admin/precos]", (e as Error)?.message);
    return { ok: false, error: "Não foi possível salvar agora. Tente de novo." };
  }
}
const planId = (v: unknown) => {
  if (!isPaidPlan(v)) throw new PlanError("Plano inválido.");
  return v;
};
const uuid = (v: unknown) => {
  if (typeof v !== "string" || !UUID.test(v)) throw new PlanError("Item inválido.");
  return v;
};

export async function savePlanAction(p: { id?: string; name: string; description: string; priceCents: number; days: number; features: PlanFeature[] }) {
  return run(async () => {
    const plan = { id: p.id === undefined ? undefined : planId(p.id), name: String(p.name), description: String(p.description), priceCents: p.priceCents, days: p.days, features: ALL_FEATURES.filter((f) => p.features.includes(f)) };
    const error = planError(plan);
    if (error) throw new PlanError(error);
    await Admin.savePlan(plan);
  });
}
export async function saveFreeFeaturesAction(features: PlanFeature[]) {
  return run(async () => Admin.saveFreeFeatures(ALL_FEATURES.filter((f) => features.includes(f))));
}
export async function setPlanActiveAction(id: string, active: boolean) {
  return run(async () => Admin.setPlanActive(planId(id), active === true));
}
export async function deletePlanAction(id: string) {
  return run(async () => Admin.deletePlan(planId(id)));
}

export async function saveCouponAction(c: CouponInput) {
  return run(async () => {
    const coupon: CouponInput = { ...c, id: c.id === undefined ? undefined : uuid(c.id), code: normalizeCoupon(c.code), kind: c.kind === "fixed" ? "fixed" : "percent", plans: c.plans.map(planId) };
    const error = couponError(coupon);
    if (error) throw new PlanError(error);
    await Admin.saveCoupon(coupon);
  });
}
export async function setCouponActiveAction(id: string, active: boolean) {
  return run(async () => Admin.setCouponActive(uuid(id), active === true));
}
export async function deleteCouponAction(id: string) {
  return run(async () => Admin.deleteCoupon(uuid(id)));
}

export async function grantPlanAction(userId: string, plan: string, days: number) {
  return run(async () => {
    if (!Number.isInteger(days) || days < 1 || days > 3650) throw new PlanError("Digite de 1 a 3650 dias.");
    await Admin.grantPlan(uuid(userId), planId(plan), days);
  });
}
export async function undoGrantAction(id: string) {
  return run(async () => Admin.undoGrant(uuid(id)));
}
