import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requirePlatformV2Account } from "@/lib/bots/owner-guard";
import { listBotOptions, listTracking } from "@/lib/integrations/pages";
import { planGate } from "@/lib/plans/plan-page";
import SetupStoreClient from "../../SetupStoreClient";
import TrackingClient from "./TrackingClient";

export const metadata = { title: "Traqueamento | WebGran" };

/** Integrações (em teste: só a conta proprietária). */
export default async function Page() {
  await connection();
  const user = await requirePlatformV2Account();
  const locked = await planGate(user.id, "Traqueamento");
  if (locked) return locked;
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;
  const [bots, accounts] = await Promise.all([listBotOptions(store.id), listTracking(store.id).catch(() => null)]);
  return <TrackingClient bots={bots} accounts={accounts} />;
}
