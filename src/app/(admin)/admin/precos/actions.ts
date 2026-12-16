"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { savePlanPrices } from "@/lib/plans/plan-prices";
import { planPriceError } from "@/lib/plans/plans";

/** Só a conta proprietária muda o preço das mensalidades. Valores em centavos. */
export async function savePlanPricesAction(start: number, pro: number): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (!isOwnerUser(await requireAdmin())) return { ok: false, error: "Sem permissão." };
    const error = planPriceError(start, pro);
    if (error) return { ok: false, error };
    await savePlanPrices(start, pro);
    revalidatePath("/admin/precos");
    revalidatePath("/seller/assinatura", "layout");
    return { ok: true };
  } catch (e) {
    console.error("[admin/precos]", (e as Error)?.message);
    return { ok: false, error: "Não foi possível salvar agora. Tente de novo." };
  }
}
