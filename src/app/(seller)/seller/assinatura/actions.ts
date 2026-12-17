"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { findCoupon } from "@/lib/plans/plan-coupons";
import { isPaidPlan, plansEnabledFor, type PlanId } from "@/lib/plans/plans";
import { PlatformPixError } from "@/lib/billing/platform-pix";
import * as Plans from "@/lib/plans/plan-service";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function run<T extends object>(fn: (user: { id: string; name?: string | null; email?: string | null }) => Promise<T | string>): Promise<Res<T>> {
  let owner = false;
  try {
    const user = await getCurrentUser();
    owner = isOwnerUser(user);
    if (!user || !plansEnabledFor(user.id)) return { ok: false, error: "Assinatura ainda não liberada para esta conta." };
    const r = await fn(user);
    return typeof r === "string" ? { ok: false, error: r } : { ok: true, ...r };
  } catch (e) {
    if (e instanceof Plans.PlanError) return { ok: false, error: e.message };
    console.error("[assinatura]", (e as Error)?.message);
    if (owner && e instanceof PlatformPixError) return { ok: false, error: `A PushinPay recusou o Pix: ${e.message}` };
    return { ok: false, error: "Não foi possível concluir agora. Tente de novo em instantes." };
  }
}

export async function chooseFreeAction() {
  return run(async (user) => {
    const r = await Plans.chooseFree(user.id);
    if (!r.ok) return "Seu plano pago ainda está valendo. Quando vencer, a conta volta para o Free sozinha.";
    revalidatePath("/seller/assinatura");
    return {};
  });
}

export async function createPlanPixAction(plan: unknown, coupon: unknown = null) {
  return run(async (user) => {
    if (!isPaidPlan(plan)) return "Plano inválido.";
    return { pix: await Plans.createPlanPix(user.id, plan, typeof coupon === "string" ? coupon : null) };
  });
}

export async function applyCouponAction(code: unknown) {
  return run(async (user) => {
    const r = await findCoupon(user.id, code);
    return r.coupon ? { coupon: r.coupon } : r.error;
  });
}

export async function checkPlanPixAction(id: unknown) {
  return run(async (user) => {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return "Cobrança inválida.";
    const status = await Plans.checkPlanPayment(id, user.id);
    if (status === "paid") revalidatePath("/seller/assinatura");
    return { paid: status === "paid" };
  });
}

/** Só a conta proprietária: experimentar um plano sem pagar. */
export async function testPlanAction(plan: PlanId) {
  return run(async (user) => {
    if (!isOwnerUser({ id: user.id, email: user.email })) return "Sem permissão.";
    if (plan !== "free" && !isPaidPlan(plan)) return "Plano inválido.";
    await Plans.setPlanForTest(user.id, plan);
    revalidatePath("/seller/assinatura");
    return {};
  });
}
