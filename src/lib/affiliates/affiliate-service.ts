import { sql } from "drizzle-orm";
import { db } from "@/db";
import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import {
  AFFILIATE_CODE_ALPHABET,
  AFFILIATE_CODE_LENGTH,
  AFFILIATE_COMMISSION_CENTS,
  AFFILIATE_MIN_WITHDRAW_CENTS,
  REFERRED_FEE_CENTS,
  formatCents,
  isAffiliateCodeFormat,
  normalizeAffiliateCode,
  type PixKeyType,
} from "./affiliate-shared";

export * from "./affiliate-shared";

type Row = Record<string, unknown>;
const rowsOf = (res: unknown): Row[] => {
  const r = res as { rows?: unknown };
  return (Array.isArray(r?.rows) ? r.rows : Array.isArray(res) ? res : []) as Row[];
};
const num = (v: unknown) => Number(v ?? 0) || 0;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

function randomCode(): string {
  const bytes = new Uint8Array(AFFILIATE_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => AFFILIATE_CODE_ALPHABET[b % AFFILIATE_CODE_ALPHABET.length]).join("");
}

/** Código do afiliado; cria um na primeira vez. */
export async function getOrCreateAffiliateCode(userId: string): Promise<string> {
  const existing = rowsOf(await db.execute(sql`SELECT code FROM affiliate_codes WHERE user_id = ${userId}`))[0];
  if (existing?.code) return String(existing.code);
  for (let i = 0; i < 12; i++) {
    const code = randomCode();
    const res = rowsOf(
      await db.execute(sql`INSERT INTO affiliate_codes (user_id, code) VALUES (${userId}, ${code}) ON CONFLICT DO NOTHING RETURNING code`)
    );
    if (res[0]?.code) return String(res[0].code);
    const again = rowsOf(await db.execute(sql`SELECT code FROM affiliate_codes WHERE user_id = ${userId}`))[0];
    if (again?.code) return String(again.code);
  }
  throw new Error("Não foi possível gerar o código de indicação.");
}

/** Dono do código (ou null). Tolera a migration ainda não rodada. */
export async function findAffiliateByCode(input: unknown): Promise<{ userId: string; name: string; code: string } | null> {
  const code = normalizeAffiliateCode(input);
  if (!isAffiliateCodeFormat(code)) return null;
  try {
    const row = rowsOf(
      await db.execute(sql`SELECT c.user_id, c.code, u.name FROM affiliate_codes c JOIN users u ON u.id = c.user_id WHERE c.code = ${code} LIMIT 1`)
    )[0];
    return row ? { userId: String(row.user_id), name: String(row.name || ""), code: String(row.code) } : null;
  } catch {
    return null;
  }
}

/** Liga o novo usuário a quem indicou. */
export async function attachReferral(newUserId: string, affiliateUserId: string, code: string): Promise<void> {
  if (newUserId === affiliateUserId) return;
  await db.execute(
    sql`UPDATE users SET referred_by = ${affiliateUserId}, referral_code_used = ${code} WHERE id = ${newUserId} AND referred_by IS NULL`
  );
}

export interface AffiliateRates { commissionCents: number; referredFeeCents: number }

/** Taxas deste indicador: quanto ganha por venda e quanto pagam os que ele indicou. */
export async function getAffiliateRates(userId: string): Promise<AffiliateRates> {
  const def = { commissionCents: AFFILIATE_COMMISSION_CENTS, referredFeeCents: REFERRED_FEE_CENTS };
  try {
    const r = rowsOf(await db.execute(sql`SELECT commission_cents, referred_fee_cents FROM affiliate_rates WHERE user_id = ${userId}`))[0];
    return { commissionCents: num(r?.commission_cents ?? def.commissionCents), referredFeeCents: num(r?.referred_fee_cents ?? def.referredFeeCents) };
  } catch {
    return def; // migration 0052 ainda não rodada
  }
}

/** null: volta ao padrão da plataforma. */
export async function saveAffiliateRates(userId: string, commissionCents: number | null, referredFeeCents: number | null): Promise<void> {
  await db.execute(sql`
    INSERT INTO affiliate_rates (user_id, commission_cents, referred_fee_cents) VALUES (${userId}, ${commissionCents}, ${referredFeeCents})
    ON CONFLICT (user_id) DO UPDATE SET commission_cents = EXCLUDED.commission_cents, referred_fee_cents = EXCLUDED.referred_fee_cents, updated_at = now()`);
}

/** Taxa por venda de quem entrou por indicação (null: não foi indicado). */
export async function getReferredFee(userId: string): Promise<number | null> {
  try {
    if (typeof (db as { execute?: unknown }).execute !== "function") return null;
    const row = rowsOf(await db.execute(sql`SELECT referred_by FROM users WHERE id = ${userId}`))[0];
    return row?.referred_by ? (await getAffiliateRates(String(row.referred_by))).referredFeeCents : null;
  } catch {
    return null;
  }
}

export interface AdminAffiliateRow {
  id: string;
  name: string;
  email: string;
  referred: number;
  earnedCents: number;
  /** null: padrão da plataforma */
  commissionCents: number | null;
  referredFeeCents: number | null;
  /** Quem indicou esta conta, e a taxa que ela paga */
  referredBy: string | null;
  referrerFeeCents: number | null;
  customFeeCents: number | null;
}

/** Contas da plataforma com as taxas de indicação de cada uma. */
export async function listAffiliatesForAdmin(): Promise<AdminAffiliateRow[]> {
  const opt = (v: unknown) => (v === null || v === undefined ? null : num(v));
  const list = rowsOf(
    await db.execute(sql`
      SELECT u.id, u.name, u.email, u.referred_by, r.commission_cents, r.referred_fee_cents, ref.name AS ref_name,
        rr.referred_fee_cents AS ref_fee, s.custom_fee_cents,
        (SELECT COUNT(*) FROM users x WHERE x.referred_by = u.id) AS referred,
        (SELECT COALESCE(SUM(amount_cents), 0) FROM affiliate_commissions c WHERE c.affiliate_id = u.id) AS earned
      FROM users u
      LEFT JOIN affiliate_rates r ON r.user_id = u.id
      LEFT JOIN users ref ON ref.id = u.referred_by
      LEFT JOIN affiliate_rates rr ON rr.user_id = u.referred_by
      LEFT JOIN seller_commission_settings s ON s.seller_id = u.id
      WHERE lower(u.role) IN ('seller', 'admin')
      ORDER BY referred DESC, (r.user_id IS NOT NULL) DESC, u.name`)
  );
  return list.map((r) => ({
    id: String(r.id),
    name: String(r.name || "Vendedor"),
    email: String(r.email || ""),
    referred: num(r.referred),
    earnedCents: num(r.earned),
    commissionCents: opt(r.commission_cents),
    referredFeeCents: opt(r.referred_fee_cents),
    referredBy: r.referred_by ? String(r.ref_name || "Vendedor") : null,
    referrerFeeCents: opt(r.ref_fee),
    customFeeCents: opt(r.custom_fee_cents),
  }));
}

/**
 * Credita a comissão a quem indicou o dono da loja, uma única vez por pedido.
 * Só vale para venda paga em que a plataforma cobrou taxa (sem isenção).
 */
export async function creditAffiliateForOrder(orderId: string): Promise<void> {
  try {
    const row = rowsOf(
      await db.execute(sql`
        SELECT o.id, o.status, o.paid_at, o.split_status, o.split_amount_cents, o.split_error, s.owner_id, u.referred_by
        FROM orders o
        JOIN stores s ON s.id = o.store_id
        JOIN users u ON u.id = s.owner_id
        WHERE o.id = ${orderId}
        LIMIT 1`)
    )[0];
    if (!row || !row.referred_by) return;
    const paid = row.paid_at || row.status === "paid" || row.status === "fulfilled";
    if (!paid) return;
    if (row.split_status === "SKIPPED" || num(row.split_amount_cents) <= 0) return;
    if (row.split_error === "ISENCAO_TEMPORARIA" || row.split_error === "COMISSAO_ZERO") return;
    // Nunca paga mais do que a plataforma recebeu na venda
    const amount = Math.min((await getAffiliateRates(String(row.referred_by))).commissionCents, num(row.split_amount_cents));
    if (amount <= 0) return;
    await db.execute(sql`
      INSERT INTO affiliate_commissions (affiliate_id, referred_id, order_id, amount_cents)
      VALUES (${String(row.referred_by)}, ${String(row.owner_id)}, ${orderId}, ${amount})
      ON CONFLICT (order_id) DO NOTHING`);
  } catch (err) {
    console.warn("[affiliates] Crédito de indicação não registrado:", (err as Error)?.message);
  }
}

export interface AffiliateWithdrawalDTO {
  id: string;
  amountCents: number;
  status: "pending" | "paid" | "rejected";
  pixKeyType: string;
  pixKey: string;
  holderName: string;
  receiptUrl: string | null;
  adminNote: string | null;
  requestedAt: string | null;
  paidAt: string | null;
}

export interface AffiliateDashboard {
  code: string;
  rates: AffiliateRates;
  earnedCents: number;
  availableCents: number;
  paidCents: number;
  pendingCents: number;
  salesCount: number;
  monthly: { month: string; earnedCents: number; paidCents: number }[];
  referrals: { name: string; joinedAt: string | null; salesCount: number; earnedCents: number }[];
  payoutAccount: { pixKeyType: PixKeyType; pixKey: string; holderName: string } | null;
  withdrawals: AffiliateWithdrawalDTO[];
}

function mapWithdrawal(r: Row): AffiliateWithdrawalDTO {
  return {
    id: String(r.id),
    amountCents: num(r.amount_cents),
    status: (String(r.status) as AffiliateWithdrawalDTO["status"]) || "pending",
    pixKeyType: String(r.pix_key_type || ""),
    pixKey: String(r.pix_key || ""),
    holderName: String(r.holder_name || ""),
    receiptUrl: r.receipt_url ? String(r.receipt_url) : null,
    adminNote: r.admin_note ? String(r.admin_note) : null,
    requestedAt: iso(r.requested_at),
    paidAt: iso(r.paid_at),
  };
}

async function balances(userId: string) {
  const row = rowsOf(
    await db.execute(sql`
      SELECT
        (SELECT COALESCE(SUM(amount_cents), 0) FROM affiliate_commissions WHERE affiliate_id = ${userId}) AS earned,
        (SELECT COUNT(*) FROM affiliate_commissions WHERE affiliate_id = ${userId}) AS sales,
        (SELECT COALESCE(SUM(amount_cents), 0) FROM affiliate_withdrawals WHERE affiliate_id = ${userId} AND status = 'paid') AS paid,
        (SELECT COALESCE(SUM(amount_cents), 0) FROM affiliate_withdrawals WHERE affiliate_id = ${userId} AND status = 'pending') AS pending`)
  )[0] || {};
  const earned = num(row.earned);
  const paid = num(row.paid);
  const pending = num(row.pending);
  return { earned, paid, pending, sales: num(row.sales), available: Math.max(0, earned - paid - pending) };
}

export async function getAffiliateDashboard(userId: string): Promise<AffiliateDashboard> {
  const code = await getOrCreateAffiliateCode(userId);
  const [b, rates] = await Promise.all([balances(userId), getAffiliateRates(userId)]);

  const [monthlyEarned, monthlyPaid, referrals, account, withdrawals] = await Promise.all([
    db.execute(sql`
      SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS m, SUM(amount_cents) AS v
      FROM affiliate_commissions
      WHERE affiliate_id = ${userId} AND created_at >= date_trunc('year', now() AT TIME ZONE 'America/Sao_Paulo')
      GROUP BY 1`),
    db.execute(sql`
      SELECT to_char(date_trunc('month', paid_at AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS m, SUM(amount_cents) AS v
      FROM affiliate_withdrawals
      WHERE affiliate_id = ${userId} AND status = 'paid' AND paid_at >= date_trunc('year', now() AT TIME ZONE 'America/Sao_Paulo')
      GROUP BY 1`),
    db.execute(sql`
      SELECT u.name, u.created_at,
        (SELECT COUNT(*) FROM affiliate_commissions c WHERE c.referred_id = u.id AND c.affiliate_id = ${userId}) AS sales,
        (SELECT COALESCE(SUM(amount_cents), 0) FROM affiliate_commissions c WHERE c.referred_id = u.id AND c.affiliate_id = ${userId}) AS earned
      FROM users u WHERE u.referred_by = ${userId}
      ORDER BY u.created_at DESC LIMIT 200`),
    db.execute(sql`SELECT pix_key_type, pix_key, holder_name FROM affiliate_payout_accounts WHERE user_id = ${userId}`),
    db.execute(sql`SELECT * FROM affiliate_withdrawals WHERE affiliate_id = ${userId} ORDER BY requested_at DESC LIMIT 50`),
  ]);

  const year = new Date().getFullYear();
  const earnedBy = new Map(rowsOf(monthlyEarned).map((r) => [String(r.m), num(r.v)]));
  const paidBy = new Map(rowsOf(monthlyPaid).map((r) => [String(r.m), num(r.v)]));
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month: m, earnedCents: earnedBy.get(m) || 0, paidCents: paidBy.get(m) || 0 };
  });

  const acc = rowsOf(account)[0];
  return {
    code,
    rates,
    earnedCents: b.earned,
    availableCents: b.available,
    paidCents: b.paid,
    pendingCents: b.pending,
    salesCount: b.sales,
    monthly,
    referrals: rowsOf(referrals).map((r) => ({
      name: String(r.name || "Vendedor"),
      joinedAt: iso(r.created_at),
      salesCount: num(r.sales),
      earnedCents: num(r.earned),
    })),
    payoutAccount: acc
      ? { pixKeyType: String(acc.pix_key_type) as PixKeyType, pixKey: String(acc.pix_key), holderName: String(acc.holder_name) }
      : null,
    withdrawals: rowsOf(withdrawals).map(mapWithdrawal),
  };
}

export async function savePayoutAccount(userId: string, type: PixKeyType, key: string, holderName: string): Promise<void> {
  await db.execute(sql`
    INSERT INTO affiliate_payout_accounts (user_id, pix_key_type, pix_key, holder_name, updated_at)
    VALUES (${userId}, ${type}, ${key}, ${holderName}, now())
    ON CONFLICT (user_id) DO UPDATE SET pix_key_type = EXCLUDED.pix_key_type, pix_key = EXCLUDED.pix_key,
      holder_name = EXCLUDED.holder_name, updated_at = now()`);
}

/** Pede o saque de todo o saldo disponível (mínimo R$ 100). */
export async function requestWithdrawal(userId: string): Promise<AffiliateWithdrawalDTO> {
  const acc = rowsOf(await db.execute(sql`SELECT * FROM affiliate_payout_accounts WHERE user_id = ${userId}`))[0];
  if (!acc) throw new Error("Cadastre sua chave PIX antes de pedir o saque.");
  const b = await balances(userId);
  if (b.pending > 0) throw new Error("Você já tem um saque em análise.");
  if (b.available < AFFILIATE_MIN_WITHDRAW_CENTS) {
    throw new Error(`O saque fica liberado a partir de ${formatCents(AFFILIATE_MIN_WITHDRAW_CENTS)}.`);
  }
  let created: Row | undefined;
  try {
    created = rowsOf(
      await db.execute(sql`
        INSERT INTO affiliate_withdrawals (affiliate_id, amount_cents, pix_key_type, pix_key, holder_name)
        VALUES (${userId}, ${b.available}, ${String(acc.pix_key_type)}, ${String(acc.pix_key)}, ${String(acc.holder_name)})
        RETURNING *`)
    )[0];
  } catch {
    throw new Error("Você já tem um saque em análise.");
  }
  if (!created) throw new Error("Não foi possível registrar o saque.");

  // Aviso no celular do admin (best-effort)
  try {
    const user = rowsOf(await db.execute(sql`SELECT name FROM users WHERE id = ${userId}`))[0];
    const { SellerPushService } = await import("@/lib/push/seller-push-service");
    await SellerPushService.sendToSeller(OWNER_USER_ID, {
      title: "Novo pedido de saque",
      body: `${String(user?.name || "Afiliado")} pediu ${formatCents(b.available)} via PIX.`,
      url: "/admin/afiliados",
      tag: `affiliate-withdrawal-${String(created.id)}`,
    });
  } catch (err) {
    console.warn("[affiliates] Push do saque ao admin falhou:", (err as Error)?.message);
  }
  return mapWithdrawal(created);
}

export interface AdminWithdrawalDTO extends AffiliateWithdrawalDTO {
  affiliateId: string;
  affiliateName: string;
  affiliateEmail: string;
}

export async function listWithdrawalsForAdmin(): Promise<AdminWithdrawalDTO[]> {
  const rows = rowsOf(
    await db.execute(sql`
      SELECT w.*, u.name AS affiliate_name, u.email AS affiliate_email
      FROM affiliate_withdrawals w JOIN users u ON u.id = w.affiliate_id
      ORDER BY (w.status = 'pending') DESC, w.requested_at DESC
      LIMIT 200`)
  );
  return rows.map((r) => ({
    ...mapWithdrawal(r),
    affiliateId: String(r.affiliate_id),
    affiliateName: String(r.affiliate_name || ""),
    affiliateEmail: String(r.affiliate_email || ""),
  }));
}

export async function countPendingWithdrawals(): Promise<number> {
  try {
    return num(rowsOf(await db.execute(sql`SELECT COUNT(*) AS n FROM affiliate_withdrawals WHERE status = 'pending'`))[0]?.n);
  } catch {
    return 0;
  }
}

export async function markWithdrawalPaid(id: string, receiptUrl: string, note: string | null): Promise<void> {
  const row = rowsOf(
    await db.execute(sql`
      UPDATE affiliate_withdrawals SET status = 'paid', receipt_url = ${receiptUrl}, admin_note = ${note}, paid_at = now()
      WHERE id = ${id} AND status = 'pending'
      RETURNING affiliate_id, amount_cents`)
  )[0];
  if (!row) throw new Error("Esse saque não está mais pendente.");
  try {
    const { SellerPushService } = await import("@/lib/push/seller-push-service");
    await SellerPushService.sendToSeller(String(row.affiliate_id), {
      title: "Saque efetivado",
      body: `Enviamos ${formatCents(num(row.amount_cents))} via PIX. O comprovante está no seu painel.`,
      url: "/seller/indicacoes",
      tag: `affiliate-withdrawal-paid-${id}`,
    });
  } catch (err) {
    console.warn("[affiliates] Push de saque pago falhou:", (err as Error)?.message);
  }
}

export async function rejectWithdrawal(id: string, note: string): Promise<void> {
  const row = rowsOf(
    await db.execute(sql`
      UPDATE affiliate_withdrawals SET status = 'rejected', admin_note = ${note}
      WHERE id = ${id} AND status = 'pending' RETURNING affiliate_id`)
  )[0];
  if (!row) throw new Error("Esse saque não está mais pendente.");
}
