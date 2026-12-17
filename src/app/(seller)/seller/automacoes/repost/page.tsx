import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requirePlatformV2Account } from "@/lib/bots/owner-guard";
import { planGate } from "@/lib/plans/plan-page";
import { currentPlan } from "@/lib/plans/plan-service";
import { getRepostState } from "@/lib/repost/service";
import SetupStoreClient from "../../SetupStoreClient";
import RepostClient from "./RepostClient";

/** Automações → Repost (a conta proprietária e os planos em que o dono marcar o Repost). */
export default async function RepostPage() {
  await connection();
  const user = await requirePlatformV2Account();
  const { locked, repostReleased } = await currentPlan(user.id);
  if (locked.includes("repost")) {
    if (!repostReleased) redirect("/seller");
    return planGate(user.id, "repost");
  }
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;

  const state = await getRepostState(store.id);
  return <RepostClient state={state} />;
}
