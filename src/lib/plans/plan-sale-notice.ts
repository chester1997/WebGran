import { sql } from "drizzle-orm";
import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import { num, rows } from "@/lib/integrations/db-util";
import { notifyAccount } from "./plan-messenger";
import { brl } from "./plans";

export interface PlanSale { name: string; plan: string; amountCents: number; until: Date | null; previousPlan: string | null; coupon?: string | null }

/** Texto do aviso de plano pago que chega para o dono da plataforma. */
export function planSaleText(s: PlanSale): { title: string; text: string } {
  const value = brl(s.amountCents).replace(/\s/g, " ");
  const { plan } = s;
  const [title, verb] = !s.previousPlan
    ? [`Nova assinatura ${plan}: ${value}`, "assinou"]
    : s.previousPlan === s.plan
      ? [`Renovação do ${plan}: ${value}`, "renovou"]
      : [`Mudança para o ${plan}: ${value}`, "mudou para"];
  const until = s.until ? ` Vale até ${s.until.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.` : "";
  return { title, text: `${s.name} ${verb} o plano ${plan}${s.coupon ? ` com o cupom ${s.coupon}` : ""}.${until}` };
}

/** Avisa o dono da plataforma que um plano foi pago. Falha aqui nunca atrapalha a liberação do plano. */
export async function notifyPlanSale(paymentId: string): Promise<void> {
  try {
    const [r] = await rows(sql`
      SELECT COALESCE(c.name, p.plan) AS plan, p.amount_cents, u.name, sp.period_end, k.code,
        (SELECT COALESCE(oc.name, o.plan) FROM seller_plan_payments o LEFT JOIN plan_catalog oc ON oc.id = o.plan WHERE o.user_id = p.user_id AND o.status = 'paid' AND o.id <> p.id ORDER BY o.paid_at DESC LIMIT 1) AS previous_plan
      FROM seller_plan_payments p JOIN users u ON u.id = p.user_id LEFT JOIN seller_plans sp ON sp.user_id = p.user_id
        LEFT JOIN plan_catalog c ON c.id = p.plan LEFT JOIN plan_coupons k ON k.id = p.coupon_id
      WHERE p.id = ${paymentId} AND p.status = 'paid'`);
    if (!r) return;
    const msg = planSaleText({
      name: String(r.name || "Um vendedor").trim() || "Um vendedor",
      plan: String(r.plan),
      amountCents: num(r.amount_cents),
      until: r.period_end ? new Date(r.period_end as string) : null,
      previousPlan: r.previous_plan ? String(r.previous_plan) : null,
      coupon: r.code ? String(r.code) : null,
    });
    await notifyAccount(OWNER_USER_ID, { icon: "💎", ...msg, path: "/admin/precos", tag: `plan-sale-${paymentId}`, button: "Ver assinantes" });
  } catch (e) {
    console.warn("[plans] aviso de plano pago:", (e as Error)?.message);
  }
}
