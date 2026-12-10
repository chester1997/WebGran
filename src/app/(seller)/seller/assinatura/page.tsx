import { connection } from "next/server";
import { loadPlanPage } from "@/lib/plans/plan-page";
import PlansClient from "./PlansClient";

export const metadata = { title: "Assinatura | WebGran" };

export default async function Page() {
  await connection();
  return <PlansClient {...await loadPlanPage()} />;
}
