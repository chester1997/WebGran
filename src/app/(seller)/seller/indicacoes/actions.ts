"use server";

import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import {
  normalizePixKey,
  PIX_KEY_TYPES,
  requestWithdrawal,
  savePayoutAccount,
  type PixKeyType,
} from "@/lib/affiliates/affiliate-service";

type Res = { ok: true } | { ok: false; error: string };

async function requireAffiliate() {
  const user = await requireSeller();
  // Em teste: só a conta proprietária
  if (!isOwnerUser(user)) throw new Error("Recurso indisponível.");
  return user;
}

export async function savePayoutAccountAction(input: { type: string; key: string; holderName: string }): Promise<Res> {
  try {
    const user = await requireAffiliate();
    const type = input.type as PixKeyType;
    if (!PIX_KEY_TYPES.some((t) => t.id === type)) return { ok: false, error: "Escolha o tipo da chave." };
    const holder = String(input.holderName || "").trim().slice(0, 80);
    if (holder.length < 3) return { ok: false, error: "Informe o nome do titular da conta." };
    const key = normalizePixKey(type, input.key);
    if (!key.ok) return key;
    await savePayoutAccount(user.id, type, key.key, holder);
    revalidatePath("/seller/indicacoes");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível salvar a chave PIX." };
  }
}

export async function requestWithdrawalAction(): Promise<Res> {
  try {
    const user = await requireAffiliate();
    await requestWithdrawal(user.id);
    revalidatePath("/seller/indicacoes");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível pedir o saque." };
  }
}
