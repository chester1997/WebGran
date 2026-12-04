import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { getTopProducts, parseTopProductsPeriod } from "@/lib/analytics/top-products-service";
import TopProductsClient from "./TopProductsClient";

export const metadata = { title: "Mais vendidos | WebGran Admin", robots: { index: false, follow: false } };

export default async function AdminTopProductsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await connection();
  const user = await requireAdmin();
  // Em teste: só a conta proprietária
  if (!isOwnerUser(user)) redirect("/admin");

  const period = parseTopProductsPeriod((await searchParams)?.period);
  let rows: Awaited<ReturnType<typeof getTopProducts>> = [];
  let error: string | null = null;
  try {
    rows = await getTopProducts(period);
  } catch (err) {
    console.error("[AdminTopProductsPage] Erro ao carregar produtos mais vendidos:", err);
    error = "Não foi possível carregar os produtos mais vendidos.";
  }

  return <TopProductsClient rows={rows} period={period} error={error} />;
}
