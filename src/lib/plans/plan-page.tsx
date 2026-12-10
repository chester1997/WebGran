import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { SellerCommissionService } from "@/lib/commission/seller-commission-service";
import PlanLocked from "@/components/plans/PlanLocked";
import { plansEnabledFor } from "./plans";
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
export async function planGate(userId: string | undefined, feature: string) {
  return (await planLocks(userId)) ? <PlanLocked feature={feature} /> : null;
}
