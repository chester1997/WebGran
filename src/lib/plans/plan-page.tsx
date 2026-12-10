import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { SellerCommissionService } from "@/lib/commission/seller-commission-service";
import PlanLocked from "@/components/plans/PlanLocked";
import { plansEnabledFor } from "./plans";
import { getPlanView, planLocks, reconcilePlanPayments } from "./plan-service";

/** Dados da tela de Assinatura (só quem tem o recurso liberado). */
export async function loadPlanPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!plansEnabledFor(user.id)) redirect("/seller");
  await reconcilePlanPayments(user.id).catch(() => null);
  const view = await getPlanView(user.id);
  const fee = await SellerCommissionService.resolveBaseFee(user.id).catch(() => null);
  return { view, feeLabel: fee?.formattedFee || "R$ 0,50", isOwner: isOwnerUser({ id: user.id, email: user.email }) };
}

/** Tela de bloqueio quando o plano da conta não inclui o recurso; null quando está liberado. */
export async function planGate(userId: string | undefined, feature: string) {
  return (await planLocks(userId)) ? <PlanLocked feature={feature} /> : null;
}
