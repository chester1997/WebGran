import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { getPlanPrices } from "@/lib/plans/plan-prices";
import PlanPricesClient from "./PlanPricesClient";

export const metadata = { title: "Preços Start e Pro | WebGran Admin", robots: { index: false, follow: false } };

export default async function AdminPlanPricesPage() {
  await connection();
  const user = await requireAdmin();
  if (!isOwnerUser(user)) redirect("/admin");
  const { start, pro } = await getPlanPrices();
  return <PlanPricesClient start={start} pro={pro} />;
}
