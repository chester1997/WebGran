import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { loadPlansAdmin } from "@/lib/plans/plan-admin";
import { reconcilePlanPayments } from "@/lib/plans/plan-service";
import PlansAdminClient from "./PlansAdminClient";

export const metadata = { title: "Start e Pro | WebGran Admin", robots: { index: false, follow: false } };

export default async function AdminPlansPage() {
  await connection();
  const user = await requireAdmin();
  if (!isOwnerUser(user)) redirect("/admin");
  // Pix pago que a PushinPay não avisou entra agora no relatório
  await reconcilePlanPayments().catch(() => null);
  return <PlansAdminClient data={await loadPlansAdmin()} />;
}
