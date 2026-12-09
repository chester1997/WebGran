"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { markWithdrawalPaid, rejectWithdrawal } from "@/lib/affiliates/affiliate-service";

type Res = { ok: true } | { ok: false; error: string };

async function guard() {
  const user = await requirePlatformAdmin();
  if (!isOwnerUser(user)) throw new Error("Sem permissão.");
}

export async function markWithdrawalPaidAction(id: string, receiptUrl: string, note?: string): Promise<Res> {
  try {
    await guard();
    if (!/^https:\/\/\S+$/.test(String(receiptUrl || ""))) return { ok: false, error: "Envie o comprovante do PIX." };
    await markWithdrawalPaid(id, receiptUrl, note?.trim().slice(0, 300) || null);
    revalidatePath("/admin/afiliados");
    revalidatePath("/seller/indicacoes");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível concluir o saque." };
  }
}

export async function rejectWithdrawalAction(id: string, note: string): Promise<Res> {
  try {
    await guard();
    const reason = String(note || "").trim().slice(0, 300);
    if (reason.length < 3) return { ok: false, error: "Escreva o motivo da recusa." };
    await rejectWithdrawal(id, reason);
    revalidatePath("/admin/afiliados");
    revalidatePath("/seller/indicacoes");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível recusar o saque." };
  }
}
