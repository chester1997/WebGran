import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { SellerCommissionService } from "@/lib/commission/seller-commission-service";
import PlanLocked from "@/components/plans/PlanLocked";
import { getPlans } from "./plan-catalog";
import { PLAN_FEATURES, plansEnabledFor, type PlanFeature } from "./plans";
import { getPlanView, planLocks, reconcilePlanPayments, salesLast30Days } from "./plan-service";

/** Dados da tela de Assinatura (só quem tem o recurso liberado). */
export async function loadPlanPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!plansEnabledFor(user.id)) redirect("/seller");
  await reconcilePlanPayments(user.id).catch(() => null);
  const [view, fee, sales] = await Promise.all([
    getPlanView(user.id),
    SellerCommissionService.resolveBaseFee(user.id).catch(() => null),
    salesLast30Days(user.id).catch(() => 0),
  ]);
  return { view, feeCents: fee?.effectiveFeeCents ?? 50, sales, isOwner: isOwnerUser({ id: user.id, email: user.email }) };
}

/** Tela de bloqueio quando o plano da conta não inclui o recurso; null quando está liberado. */
export async function planGate(userId: string | undefined, feature: PlanFeature) {
  if (!(await planLocks(userId, feature))) return null;
  const plans = (await getPlans().catch(() => [])).filter((p) => p.active && p.features.includes(feature));
  return <PlanLocked feature={PLAN_FEATURES.find((f) => f.key === feature)!.name} plans={plans.map((p) => p.name)} />;
}
