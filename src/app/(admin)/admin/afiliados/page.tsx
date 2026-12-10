import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { listAffiliatesForAdmin, listWithdrawalsForAdmin, type AdminAffiliateRow, type AdminWithdrawalDTO } from "@/lib/affiliates/affiliate-service";
import AdminAffiliatesClient from "./AdminAffiliatesClient";

export const metadata = { title: "Afiliados | WebGran Admin", robots: { index: false, follow: false } };

export default async function AdminAffiliatesPage() {
  await connection();
  const user = await requireAdmin();
  if (!isOwnerUser(user)) redirect("/admin");

  let rows: AdminWithdrawalDTO[] = [];
  let error: string | null = null;
  try {
    rows = await listWithdrawalsForAdmin();
  } catch (err) {
    console.error("[AdminAffiliatesPage] Falha ao listar saques:", (err as Error)?.message);
    error = "Não foi possível carregar os saques. Confira se a migration 0048_affiliates já foi aplicada.";
  }

  // null: migration 0052 ainda não rodada
  const people: AdminAffiliateRow[] | null = await listAffiliatesForAdmin().catch(() => null);

  return <AdminAffiliatesClient rows={rows} error={error} people={people} />;
}
