import { sql } from "drizzle-orm";
import { num, rows, type Row } from "@/lib/integrations/db-util";
import { jsonList } from "./plan-catalog";
import { normalizeCoupon, type Coupon } from "./plans";

type Found = { coupon: Coupon; error?: undefined } | { coupon?: undefined; error: string };

/** mine: pagamentos desta conta com o cupom. others: outros vendedores que já pagaram ou têm um Pix aberto com ele. */
const select = (userId: string) => sql`
  SELECT c.*,
    (SELECT count(*) FROM seller_plan_payments p WHERE p.coupon_id = c.id AND p.status = 'paid' AND p.user_id = ${userId}) AS mine,
    (SELECT count(DISTINCT p.user_id) FROM seller_plan_payments p WHERE p.coupon_id = c.id AND p.user_id <> ${userId} AND (p.status = 'paid' OR p.expires_at > now())) AS others
  FROM plan_coupons c`;

/** Quem já usou continua com o desconto até o fim das mensalidades prometidas, mesmo que o cupom vença ou seja desligado. */
export function checkCoupon(r: Row | undefined, now = new Date()): Found {
  if (!r) return { error: "Cupom não encontrado. Confira o código." };
  const mine = num(r.mine);
  const cycles = r.cycles === null ? null : num(r.cycles);
  if (cycles !== null && mine >= cycles) return { error: "Você já usou todo o desconto deste cupom." };
  if (!mine) {
    if (r.active !== true || (r.ends_at && new Date(r.ends_at as string) <= now)) return { error: "Este cupom não está mais valendo." };
    if (r.starts_at && new Date(r.starts_at as string) > now) return { error: "Este cupom ainda não começou a valer." };
    if (r.max_uses !== null && num(r.others) >= num(r.max_uses)) return { error: "Este cupom já atingiu o limite de usos." };
  }
  return {
    coupon: { id: String(r.id), code: String(r.code), kind: r.kind === "fixed" ? "fixed" : "percent", value: num(r.value), plans: jsonList(r.plans), left: cycles === null ? null : cycles - mine },
  };
}

export async function findCoupon(userId: string, code: unknown): Promise<Found> {
  const clean = normalizeCoupon(code);
  if (!clean) return { error: "Digite o código do cupom." };
  const [r] = await rows(sql`${select(userId)} WHERE c.code = ${clean}`);
  return checkCoupon(r);
}

/** Cupom do último pagamento desta conta, se ainda tiver mensalidades com desconto: entra sozinho na renovação. */
export async function savedCoupon(userId: string): Promise<Coupon | null> {
  const [r] = await rows(sql`
    ${select(userId)} WHERE c.id = (
      SELECT coupon_id FROM seller_plan_payments WHERE user_id = ${userId} AND status = 'paid' AND coupon_id IS NOT NULL ORDER BY paid_at DESC LIMIT 1)`);
  return (r && checkCoupon(r).coupon) || null;
}
