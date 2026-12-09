import { connection } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import Link from "next/link";
import { countPendingWithdrawals } from "@/lib/affiliates/affiliate-service";
import AdminDashboardClient from "./AdminDashboardClient";
import AdminDashboardClientV2 from "./AdminDashboardClientV2";

export default async function AdminDashboardPage() {
  await connection();
  const user = await requireAdmin();

  // Redesign V2 da dashboard: só a conta proprietária vê; os demais admins seguem com a versão atual.
  if (isOwnerUser(user)) {
    // Aviso de saques de afiliados aguardando PIX
    const pendingWithdrawals = await countPendingWithdrawals();
    return (
      <>
        {pendingWithdrawals > 0 && (
          <Link
            href="/admin/afiliados"
            className="mx-4 sm:mx-6 mt-4 flex items-center justify-between gap-3 rounded-[8px] border border-[#3b82f6]/35 bg-[#3b82f6]/10 px-4 py-3 text-[13px] text-[#bfdbfe] hover:bg-[#3b82f6]/15"
          >
            <span>
              <span className="font-semibold text-white">{pendingWithdrawals}</span>{" "}
              {pendingWithdrawals === 1 ? "pedido de saque de afiliado aguardando PIX" : "pedidos de saque de afiliados aguardando PIX"}
            </span>
            <span className="font-semibold text-white">Ver saques →</span>
          </Link>
        )}
        <AdminDashboardClientV2 />
      </>
    );
  }

  return <AdminDashboardClient />;
}
