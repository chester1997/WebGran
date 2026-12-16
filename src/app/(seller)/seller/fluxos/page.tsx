import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requirePlatformV2Account } from "@/lib/bots/owner-guard";
import { FLOW_LIMIT, listFlows, listStoreBots } from "@/lib/flows/flow-service";
import { planGate } from "@/lib/plans/plan-page";
import SetupStoreClient from "../SetupStoreClient";
import FlowsListClient from "./FlowsListClient";

/** Automações → Meus Fluxos (Redesign V2, exclusivo da conta proprietária). */
export default async function FluxosPage() {
  await connection();
  const user = await requirePlatformV2Account();
  const locked = await planGate(user.id, "Meus Fluxos");
  if (locked) return locked;
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;

  const [data, bots] = await Promise.all([
    listFlows(store.id).catch((err) => {
      console.error("[fluxos] Falha ao listar fluxos:", err?.message);
      return { available: true, flows: [], folders: [] };
    }),
    listStoreBots(store.id).catch(() => []),
  ]);

  return <FlowsListClient available={data.available} flows={data.flows} folders={data.folders} bots={bots} limit={FLOW_LIMIT} />;
}
