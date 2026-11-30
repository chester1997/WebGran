import { redirect } from "next/navigation";
import { requireSeller, getCurrentStore } from "@/lib/auth";
import { hasPlatformV2 } from "@/lib/bots/owner-guard";
import { getStorePaidRevenue, listStoreRedemptions } from "@/lib/rewards/service";
import { getPlaqueArts } from "@/lib/rewards/art";
import SetupStoreClient from "../SetupStoreClient";
import PremiacoesClient, { type RedemptionView } from "./PremiacoesClient";

/** Premiações (placas por faturamento) — por enquanto só a conta proprietária. */
export default async function PremiacoesPage() {
  const seller = await requireSeller();
  if (!hasPlatformV2(seller)) redirect("/seller");

  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;

  const [revenue, redemptions, { arts }] = await Promise.all([
    getStorePaidRevenue(store.id),
    listStoreRedemptions(store.id).catch((err) => {
      console.error("[PremiacoesPage] redemptions:", err);
      return { tableReady: false, rows: [] };
    }),
    getPlaqueArts(),
  ]);

  const views: RedemptionView[] = redemptions.rows.map((r) => ({
    id: r.id,
    plaqueValue: r.plaqueValue,
    status: r.status as RedemptionView["status"],
    trackingCode: r.trackingCode,
    createdAt: r.createdAt.toISOString(),
  }));

  return <PremiacoesClient revenue={revenue} redemptions={views} redemptionReady={redemptions.tableReady} arts={arts} />;
}
