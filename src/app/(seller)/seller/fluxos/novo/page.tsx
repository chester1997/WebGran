import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requirePlatformV2Account } from "@/lib/bots/owner-guard";
import { aiAvailableFor } from "@/lib/ai/openrouter";
import { FLOW_LIMIT, listFlows } from "@/lib/flows/flow-service";
import { planGate } from "@/lib/plans/plan-page";
import SetupStoreClient from "../../SetupStoreClient";
import NewFlowClient from "./NewFlowClient";

export default async function NovoFluxoPage() {
  await connection();
  const user = await requirePlatformV2Account();
  const locked = await planGate(user.id, "Meus Fluxos");
  if (locked) return locked;
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;
  const [data, aiEnabled] = await Promise.all([
    listFlows(store.id).catch(() => ({ available: true, flows: [], folders: [] })),
    aiAvailableFor(user).catch(() => false),
  ]);
  return <NewFlowClient available={data.available} used={data.flows.length} limit={FLOW_LIMIT} aiEnabled={aiEnabled} />;
}
