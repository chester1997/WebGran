import { connection } from "next/server";
import { requireSeller, getCurrentStore } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { SellerCommissionService } from "@/lib/commission/seller-commission-service";
import { getPlanView } from "@/lib/plans/plan-service";
import { PLAN_NAME } from "@/lib/plans/plans";
import SettingsClient from "./SettingsClient";
import SettingsClientV2 from "./SettingsClientV2";
import { hasPlatformV2 } from "@/lib/bots/owner-guard";

export default async function SettingsPage() {
  await connection();
  const seller = await requireSeller();
  const store = await getCurrentStore();

  let userRecord: any = null;
  try {
    userRecord = await db.query.users.findFirst({
      where: eq(users.id, seller.id),
    });
  } catch (err) {
    console.error("Error fetching user profile record:", err);
  }

  // Taxa que vale para esta conta: plano Start/Pro, taxa personalizada, indicação ou padrão da plataforma
  let transactionFee = {
    isAvailable: false,
    formattedFee: "Indisponível",
    feeReais: 0,
    feeCents: 0,
  };

  try {
    const commission = await SellerCommissionService.resolveEffectiveFee(seller.id);
    transactionFee = {
      isAvailable: true,
      formattedFee: commission.formattedFee,
      feeReais: commission.effectiveFeeReais,
      feeCents: commission.effectiveFeeCents,
    };
  } catch (err) {
    console.error("Error fetching platform commission in SettingsPage:", err);
    transactionFee = {
      isAvailable: false,
      formattedFee: "Indisponível",
      feeReais: 0,
      feeCents: 0,
    };
  }

  const planView = await getPlanView(seller.id);
  const monthlyPlan = planView.plan !== "free" && planView.until ? { name: PLAN_NAME[planView.plan], until: planView.until } : null;

  // Redesign V2: só a conta proprietária vê; lojistas continuam na versão clássica.
  const Client = hasPlatformV2(seller) ? SettingsClientV2 : SettingsClient;

  return (
    <Client
      storeName={store?.name || "Minha Loja"}
      storeId={store?.id || null}
      transactionFee={transactionFee}
      monthlyPlan={monthlyPlan}
      sellerProfile={{
        id: seller.id,
        name: userRecord?.name || seller.name || "Vendedor",
        email: seller.email || "",
        avatarUrl: userRecord?.avatarUrl || null,
        role: userRecord?.role || seller.role || "seller",
        createdAt: userRecord?.createdAt ? new Date(userRecord.createdAt).toISOString() : null,
      }}
    />
  );
}
