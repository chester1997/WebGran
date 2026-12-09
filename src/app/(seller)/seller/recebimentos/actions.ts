"use server";

import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth";
import { cardAllowedForOwner, setCardEnabledForSeller } from "@/lib/payments/mp-card";

/** Liga/desliga o cartão de crédito no Mercado Pago do vendedor. */
export async function setMpCardEnabledAction(enabled: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireSeller();
  if (!cardAllowedForOwner(user.id)) return { ok: false, error: "O cartão ainda não está liberado para a sua conta." };
  const saved = await setCardEnabledForSeller(user.id, Boolean(enabled));
  if (!saved) return { ok: false, error: "Falta rodar a migration 0049 para salvar essa opção." };
  revalidatePath("/seller/recebimentos");
  return { ok: true };
}
