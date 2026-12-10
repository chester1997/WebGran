import { connection } from "next/server";
import { requireSeller } from "@/lib/auth";
import { getAffiliateDashboard, type AffiliateDashboard } from "@/lib/affiliates/affiliate-service";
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

  return <AffiliateClient data={data} />;
}
