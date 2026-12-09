import { connection } from "next/server";
import { requireOwnerAccount } from "@/lib/bots/owner-guard";
import { requireSeller } from "@/lib/auth";
import { getAffiliateDashboard, type AffiliateDashboard } from "@/lib/affiliates/affiliate-service";
import AffiliateClient from "./AffiliateClient";

export const metadata = { title: "Indique e ganhe | WebGran" };

/** Programa de indicação (em teste: só a conta proprietária). */
export default async function IndicacoesPage() {
  await connection();
  await requireOwnerAccount();
  const user = await requireSeller();

  let data: AffiliateDashboard | null = null;
  try {
    data = await getAffiliateDashboard(user.id);
  } catch (err) {
    console.error("[indicacoes] Falha ao carregar painel:", (err as Error)?.message);
  }

  return <AffiliateClient data={data} />;
}
