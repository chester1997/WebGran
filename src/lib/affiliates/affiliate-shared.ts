/** Regras do programa de indicação — seguro para importar em componentes de cliente. */

/** Comissão de quem indica, por venda aprovada do indicado. */
export const AFFILIATE_COMMISSION_CENTS = 10;
/** Taxa por venda de quem se cadastrou com código de indicação. */
export const REFERRED_FEE_CENTS = 45;
/** Desconto do indicado no primeiro plano Start ou Pro. */
export const REFERRED_PLAN_DISCOUNT_CENTS = 3000;
/** Abatimento no próximo plano de quem indicou, por indicado que assina. */
export const AFFILIATE_PLAN_CREDIT_CENTS = 5000;
/** Saldo mínimo para pedir saque. */
export const AFFILIATE_MIN_WITHDRAW_CENTS = 10000;

/** Letras sem I e O para não confundir com 1 e 0. */
export const AFFILIATE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const AFFILIATE_CODE_LENGTH = 5;

export function normalizeAffiliateCode(input: unknown): string {
  return String(input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

export function isAffiliateCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{4,8}$/.test(code);
}

export type PixKeyType = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";
export const PIX_KEY_TYPES: { id: PixKeyType; label: string }[] = [
  { id: "cpf", label: "CPF" },
  { id: "cnpj", label: "CNPJ" },
  { id: "email", label: "E-mail" },
  { id: "telefone", label: "Telefone" },
  { id: "aleatoria", label: "Chave aleatória" },
];

/** Valida e normaliza a chave PIX. Devolve a chave limpa ou uma mensagem de erro. */
export function normalizePixKey(type: PixKeyType, raw: string): { ok: true; key: string } | { ok: false; error: string } {
  const v = String(raw || "").trim();
  const digits = v.replace(/\D/g, "");
  switch (type) {
    case "cpf":
      return digits.length === 11 ? { ok: true, key: digits } : { ok: false, error: "CPF precisa ter 11 números." };
    case "cnpj":
      return digits.length === 14 ? { ok: true, key: digits } : { ok: false, error: "CNPJ precisa ter 14 números." };
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 120
        ? { ok: true, key: v.toLowerCase() }
        : { ok: false, error: "E-mail inválido." };
    case "telefone": {
      const d = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
      return d.length === 10 || d.length === 11 ? { ok: true, key: `+55${d}` } : { ok: false, error: "Telefone com DDD, só números." };
    }
    case "aleatoria":
      return /^[0-9a-fA-F-]{32,36}$/.test(v) ? { ok: true, key: v.toLowerCase() } : { ok: false, error: "Chave aleatória inválida." };
    default:
      return { ok: false, error: "Tipo de chave inválido." };
  }
}

export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
