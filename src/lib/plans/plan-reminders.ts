import { sql } from "drizzle-orm";
import { rows } from "@/lib/integrations/db-util";
import { notifyAccount } from "./plan-messenger";
import { planNotice } from "./plan-notice";
import { isPaidPlan, plansEnabledFor } from "./plans";

/** Só das 9h às 21h de Brasília, para ninguém ser acordado pelo aviso. */
export const isDaytime = (now: Date) => {
  const h = (now.getUTCHours() + 21) % 24;
  return h >= 9 && h < 21;
};

/**
 * Avisa 3 dias antes de o plano vencer e de novo quando vence: notificação do painel e mensagem no Telegram,
 * pelo bot do vendedor, para quem já recebe os avisos de venda. Uma vez por vencimento (marca em system_settings).
 */
export async function sendPlanReminders(now = new Date()): Promise<number> {
  if (!isDaytime(now)) return 0;
  const due = await rows(sql`
    SELECT s.user_id, s.plan, s.period_end, c.name, c.active FROM seller_plans s LEFT JOIN plan_catalog c ON c.id = s.plan
    WHERE s.plan NOT IN ('free', 'pending') AND s.period_end BETWEEN now() - interval '2 days' AND now() + interval '4 days'
    ORDER BY s.period_end LIMIT 100`);
  let sent = 0;
  for (const r of due) {
    const userId = String(r.user_id);
    if (!isPaidPlan(r.plan) || !plansEnabledFor(userId)) continue;
    const end = new Date(r.period_end as string);
    const notice = planNotice({ name: String(r.name || r.plan), onSale: r.active === true }, end, now);
    if (!notice) continue;
    // Quem gravar primeiro envia; a mesma marca não é gravada duas vezes
    const [claimed] = await rows(sql`
      INSERT INTO system_settings AS s (key, value) VALUES (${`plan_notice:${userId}`}, ${`${end.toISOString()}|${notice.kind}`})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now() WHERE s.value <> EXCLUDED.value
      RETURNING key`);
    if (!claimed) continue;
    await notifyAccount(userId, { icon: "⚠️", title: notice.title, text: notice.text, path: "/seller/assinatura", tag: "plan-notice", button: "Renovar plano" });
    sent++;
  }
  return sent;
}
