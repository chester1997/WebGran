import { connection } from "next/server";
import { requireSeller } from "@/lib/auth";
import { getAffiliateDashboard, type AffiliateDashboard } from "@/lib/affiliates/affiliate-service";
import { planGate } from "@/lib/plans/plan-page";
import AffiliateClient from "./AffiliateClient";

export const metadata = { title: "Indique e ganhe | WebGran" };

/** Programa de indicação (todos os vendedores). */
export default async function IndicacoesPage() {
  await connection();
  const user = await requireSeller();

  let data: AffiliateDashboard | null = null;
  try {
    data = await getAffiliateDashboard(user.id);
  } catch (err) {
    console.error("[indicacoes] Falha ao carregar painel:", (err as Error)?.message);
  }

  // Fora do plano: some a indicação, mas quem tem comissão a receber continua podendo sacar
  if (!data || (!data.availableCents && !data.pendingCents)) {
    const locked = await planGate(user.id, "affiliates");
    if (locked) return locked;
  }

  return <AffiliateClient data={data} />;
}
