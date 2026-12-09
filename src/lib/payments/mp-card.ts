import { sql } from "drizzle-orm";
import { db } from "@/db";
import { isOwnerUser } from "@/lib/bots/owner-guard";

/**
 * Cartão de crédito pelo Mercado Pago (fase de testes: só a loja da conta proprietária).
 *
 * A chave pública do vendedor fica na coluna seller_payment_connections.public_key (migration 0046).
 * A coluna NÃO está no schema do Drizzle de propósito: assim, enquanto a migration não roda,
 * nenhuma outra consulta das conexões de pagamento quebra. Aqui ela é lida/gravada com SQL direto
 * e qualquer erro de coluna ausente vira "sem cartão".
 */

const isMissingColumn = (e: unknown) => {
  const code = (e as { code?: string; cause?: { code?: string } })?.code || (e as { cause?: { code?: string } })?.cause?.code;
  return code === "42703" || code === "42P01";
};

/** O cartão está liberado para a loja deste dono? (por enquanto só a conta proprietária) */
export function cardAllowedForOwner(ownerId: string | null | undefined): boolean {
  return Boolean(ownerId && isOwnerUser({ id: ownerId }));
}

/** Chave pública do Mercado Pago ativo do vendedor (null se não tem, ou se a migration 0046 ainda não rodou) */
export async function getMpPublicKey(sellerId: string): Promise<string | null> {
  return (await readMpPublicKey(sellerId)).key;
}

/**
 * Chave pública para o cartão, sem o vendedor precisar reconectar: se a conexão (já existente) ainda
 * não tem a chave salva, busca uma vez pela renovação do token do Mercado Pago e guarda.
 * Tentativas sem sucesso esperam 15 min antes de tentar de novo.
 */
const refreshTriedAt = new Map<string, number>();
export async function ensureMpPublicKey(sellerId: string): Promise<string | null> {
  const { ok, key } = await readMpPublicKey(sellerId);
  if (key || !ok) return key; // !ok = migration 0046 ainda não rodou: não tenta renovar
  const last = refreshTriedAt.get(sellerId) || 0;
  if (Date.now() - last < 15 * 60 * 1000) return null;
  refreshTriedAt.set(sellerId, Date.now());
  const { MercadoPagoProvider } = await import("./providers/mercado-pago");
  return new MercadoPagoProvider().fetchPublicKeyByRefresh(sellerId);
}

async function readMpPublicKey(sellerId: string): Promise<{ ok: boolean; key: string | null }> {
  try {
    const r = await db.execute(
      sql`SELECT public_key FROM seller_payment_connections WHERE seller_id = ${sellerId} AND provider = 'mercado_pago' AND status = 'active' ORDER BY updated_at DESC LIMIT 1`
    );
    const rows = ((r as unknown as { rows?: Record<string, unknown>[] }).rows ?? (r as unknown as Record<string, unknown>[])) || [];
    const key = String(rows[0]?.public_key ?? "").trim();
    return { ok: true, key: key || null };
  } catch (e) {
    if (!isMissingColumn(e)) console.warn("[mp-card] não foi possível ler a chave pública:", (e as Error)?.message || e);
    return { ok: false, key: null };
  }
}

/** Guarda a chave pública vinda do OAuth do Mercado Pago. Nunca lança. */
export async function saveMpPublicKey(sellerId: string, publicKey: string | null | undefined): Promise<void> {
  const key = String(publicKey || "").trim();
  if (!key) return;
  try {
    await db.execute(
      sql`UPDATE seller_payment_connections SET public_key = ${key} WHERE seller_id = ${sellerId} AND provider = 'mercado_pago'`
    );
  } catch (e) {
    if (!isMissingColumn(e)) console.warn("[mp-card] não foi possível salvar a chave pública:", (e as Error)?.message || e);
  }
}

/** Dados do cartão vindos do formulário do Mercado Pago (o número do cartão nunca chega aqui, só o token) */
export interface CardPaymentInput {
  token: string;
  paymentMethodId: string;
  issuerId?: string | null;
  payerEmail?: string | null;
  identificationType?: string | null;
  identificationNumber?: string | null;
}

/** Mensagem amigável para cartão recusado (status_detail do Mercado Pago) */
export function cardRejectionMessage(detail: string | null | undefined): string {
  switch (detail) {
    case "cc_rejected_insufficient_amount":
      return "Cartão sem limite suficiente. Tente outro cartão ou pague com Pix.";
    case "cc_rejected_bad_filled_security_code":
      return "Código de segurança (CVV) incorreto. Confira e tente de novo.";
    case "cc_rejected_bad_filled_date":
      return "Data de validade incorreta. Confira e tente de novo.";
    case "cc_rejected_bad_filled_card_number":
    case "cc_rejected_bad_filled_other":
      return "Algum dado do cartão está incorreto. Confira e tente de novo.";
    case "cc_rejected_call_for_authorize":
      return "O banco pediu autorização. Libere a compra no app do banco e tente de novo.";
    case "cc_rejected_card_disabled":
      return "Cartão bloqueado ou inativo. Fale com o banco ou use outro cartão.";
    case "cc_rejected_duplicated_payment":
      return "Esse pagamento já foi feito há pouco. Confira em Meus acessos.";
    case "cc_rejected_high_risk":
    case "cc_rejected_blacklist":
      return "O pagamento foi recusado pela análise de segurança. Tente pagar com Pix.";
    case "cc_rejected_max_attempts":
      return "Muitas tentativas com este cartão. Use outro cartão ou pague com Pix.";
    default:
      return "O cartão foi recusado. Tente outro cartão ou pague com Pix.";
  }
}

/**
 * O vendedor ligou o cartão de crédito no Mercado Pago? (coluna card_enabled, migration 0049)
 * Enquanto a migration não roda, vale o comportamento antigo: cartão ligado.
 */
export async function isCardEnabledForSeller(sellerId: string): Promise<boolean> {
  try {
    const r = await db.execute(
      sql`SELECT card_enabled FROM seller_payment_connections WHERE seller_id = ${sellerId} AND provider = 'mercado_pago' AND status = 'active' ORDER BY updated_at DESC LIMIT 1`
    );
    const rows = ((r as unknown as { rows?: Record<string, unknown>[] }).rows ?? (r as unknown as Record<string, unknown>[])) || [];
    return rows[0]?.card_enabled === true;
  } catch (e) {
    if (isMissingColumn(e)) return true;
    console.warn("[mp-card] não foi possível ler card_enabled:", (e as Error)?.message || e);
    return false;
  }
}

/** Liga/desliga o cartão do vendedor. Devolve false se a migration 0049 ainda não rodou. */
export async function setCardEnabledForSeller(sellerId: string, enabled: boolean): Promise<boolean> {
  try {
    await db.execute(
      sql`UPDATE seller_payment_connections SET card_enabled = ${enabled} WHERE seller_id = ${sellerId} AND provider = 'mercado_pago'`
    );
    return true;
  } catch (e) {
    if (!isMissingColumn(e)) console.warn("[mp-card] não foi possível salvar card_enabled:", (e as Error)?.message || e);
    return false;
  }
}

/** Lê card_enabled só para mostrar na tela (null = migration ainda não rodou). */
export async function readCardEnabledSetting(sellerId: string): Promise<boolean | null> {
  try {
    const r = await db.execute(
      sql`SELECT card_enabled FROM seller_payment_connections WHERE seller_id = ${sellerId} AND provider = 'mercado_pago' ORDER BY updated_at DESC LIMIT 1`
    );
    const rows = ((r as unknown as { rows?: Record<string, unknown>[] }).rows ?? (r as unknown as Record<string, unknown>[])) || [];
    return rows[0]?.card_enabled === true;
  } catch {
    return null;
  }
}
