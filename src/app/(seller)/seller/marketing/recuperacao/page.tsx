import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requirePlatformV2Account } from "@/lib/bots/owner-guard";
import { getRecoverySettings, getRecoveryStats } from "@/lib/marketing/sales-recovery";
import { planGate } from "@/lib/plans/plan-page";
import SetupStoreClient from "../../SetupStoreClient";
import RecoveryClient from "./RecoveryClient";

/** Marketing → Recuperação de vendas. */
export default async function RecoveryPage() {
  await connection();
  const user = await requirePlatformV2Account();
  const locked = await planGate(user.id, "recovery");
  if (locked) return locked;
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;

  const [settings, stats] = await Promise.all([getRecoverySettings(store.id), getRecoveryStats(store.id)]);
  return <RecoveryClient initial={settings} stats={stats} storeName={store.name} />;
}
