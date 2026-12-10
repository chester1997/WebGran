"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { SellerCommissionService } from "@/lib/commission/seller-commission-service";
import { AFFILIATE_COMMISSION_CENTS, markWithdrawalPaid, REFERRED_FEE_CENTS, rejectWithdrawal, saveAffiliateRates } from "@/lib/affiliates/affiliate-service";

type Res = { ok: true } | { ok: false; error: string };

async function guard() {
  const user = await requirePlatformAdmin();
  if (!isOwnerUser(user)) throw new Error("Sem permissão.");
  return user;
}

/** Centavos de 0 a 50 (a taxa da plataforma); null = padrão. */
const validCents = (v: unknown): v is number | null => v === null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 50);

/** Quanto o indicador ganha por venda e quanto pagam de taxa os que ele indicou. */
export async function saveAffiliateRatesAction(userId: string, commissionCents: number | null, referredFeeCents: number | null): Promise<Res> {
  try {
    await guard();
    if (!validCents(commissionCents) || !validCents(referredFeeCents)) return { ok: false, error: "Use valores de R$ 0,00 a R$ 0,50." };
    if ((commissionCents ?? AFFILIATE_COMMISSION_CENTS) > (referredFeeCents ?? REFERRED_FEE_CENTS)) return { ok: false, error: "A comissão não pode ser maior que a taxa do indicado." };
    await saveAffiliateRates(userId, commissionCents, referredFeeCents);
    revalidatePath("/admin/afiliados");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível salvar." };
  }
}

/** Taxa por venda de um indicado só (a mesma de Vendedores e Taxas, com histórico). */
export async function saveReferredFeeAction(userId: string, cents: number | null): Promise<Res> {
  try {
    const admin = await guard();
    if (!validCents(cents)) return { ok: false, error: "Use valores de R$ 0,00 a R$ 0,50." };
    const now = await SellerCommissionService.getSellerCommissionSetting(userId);
    await SellerCommissionService.updateSellerCommission({
      sellerId: userId,
      customFeeCents: cents,
      exemptionActive: now?.exemptionActive ?? false,
      exemptionStart: now?.exemptionStart ?? null,
      exemptionEnd: now?.exemptionEnd ?? null,
      exemptionReason: now?.exemptionReason ?? null,
      expectedVersion: now?.version,
      reason: "Taxa do indicado (Afiliados)",
      adminUser: { id: admin.id, name: admin.name, email: admin.email },
    });
    revalidatePath("/admin/afiliados");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível salvar." };
  }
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
