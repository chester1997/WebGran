import { connection } from "next/server";
import { loadPlanPage } from "@/lib/plans/plan-page";
import PlansClient from "../PlansClient";

export const metadata = { title: "Escolha seu plano | WebGran" };

export default async function Page() {
  await connection();
  return <PlansClient choosing {...await loadPlanPage()} />;
}
