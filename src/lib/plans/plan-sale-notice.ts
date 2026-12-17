import { sql } from "drizzle-orm";
import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import { num, rows } from "@/lib/integrations/db-util";
import { notifyAccount } from "./plan-messenger";
import { isPaidPlan, PLAN_NAME, type PaidPlanId } from "./plans";

export interface PlanSale { name: string; plan: PaidPlanId; amountCents: number; until: Date | null; previousPlan: PaidPlanId | null }

/** Texto do aviso de plano pago que chega para o dono da plataforma. */
export function planSaleText(s: PlanSale): { title: string; text: string } {
  const value = `R$ ${(s.amountCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
  const plan = PLAN_NAME[s.plan];
  const [title, verb] = !s.previousPlan
    ? [`Nova assinatura ${plan}: ${value}`, "assinou"]
    : s.previousPlan === s.plan
      ? [`Renovação do ${plan}: ${value}`, "renovou"]
      : [`Mudança para o ${plan}: ${value}`, "mudou para"];
  const until = s.until ? ` Vale até ${s.until.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.` : "";
  return { title, text: `${s.name} ${verb} o plano ${plan}.${until}` };
}

/** Avisa o dono da plataforma que um Start/Pro foi pago. Falha aqui nunca atrapalha a liberação do plano. */
export async function notifyPlanSale(paymentId: string): Promise<void> {
  try {
    const [r] = await rows(sql`
      SELECT p.plan, p.amount_cents, u.name, sp.period_end,
        (SELECT o.plan FROM seller_plan_payments o WHERE o.user_id = p.user_id AND o.status = 'paid' AND o.id <> p.id ORDER BY o.paid_at DESC LIMIT 1) AS previous_plan
      FROM seller_plan_payments p JOIN users u ON u.id = p.user_id LEFT JOIN seller_plans sp ON sp.user_id = p.user_id
      WHERE p.id = ${paymentId} AND p.status = 'paid'`);
    if (!r || !isPaidPlan(r.plan)) return;
    const msg = planSaleText({
      name: String(r.name || "Um vendedor").trim() || "Um vendedor",
      plan: r.plan,
      amountCents: num(r.amount_cents),
      until: r.period_end ? new Date(r.period_end as string) : null,
      previousPlan: isPaidPlan(r.previous_plan) ? r.previous_plan : null,
    });
    await notifyAccount(OWNER_USER_ID, { icon: "💎", ...msg, path: "/admin/sellers", tag: `plan-sale-${paymentId}`, button: "Ver vendedores" });
  } catch (e) {
    console.warn("[plans] aviso de plano pago:", (e as Error)?.message);
  }
}
