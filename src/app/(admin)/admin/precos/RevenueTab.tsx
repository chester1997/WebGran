"use client";

import { revenueByMonth, type PlanPayment } from "@/lib/plans/plan-admin-shared";
import { brl } from "@/lib/plans/plans";
import { CARD } from "./ui";

const monthName = (key: string, opts: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" }) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString("pt-BR", { ...opts, timeZone: "UTC" });

export default function RevenueTab({ payments, now }: { payments: PlanPayment[]; now: string }) {
  const months = revenueByMonth(payments, new Date(now));
  const [current, last] = months;
  const max = Math.max(1, ...months.map((m) => m.totalCents));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.4fr]">
      <section className={`${CARD} p-5 sm:p-6`}>
        <h2 className="text-[14px] text-zinc-400">Entrou em {monthName(current.key, { month: "long" })}</h2>
        <p className="mt-1.5 text-[34px] font-semibold leading-tight tracking-tight tabular-nums text-white">{brl(current.totalCents)}</p>
        <p className="mt-1 text-[13.5px] text-zinc-500">Em {monthName(last.key, { month: "long" })} inteiro foram {brl(last.totalCents)}</p>
        {current.byPlan.length === 0 ? (
          <p className="mt-5 border-t border-white/[0.07] pt-4 text-[14px] text-zinc-400">Nenhum plano pago neste mês ainda.</p>
        ) : (
          <ul className="mt-5 divide-y divide-white/[0.06] border-t border-white/[0.07]">
            {current.byPlan.map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-3 py-3 text-[14.5px]">
                <span className="text-white">{p.name} <span className="ml-1 text-[13px] text-zinc-500">{p.count === 1 ? "1 pagamento" : `${p.count} pagamentos`}</span></span>
                <span className="font-medium tabular-nums text-white">{brl(p.cents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={`${CARD} p-5 sm:p-6`}>
        <h2 className="text-[15px] font-semibold text-white">Últimos 6 meses</h2>
        <ul className="mt-5 space-y-4">
          {months.map((m) => (
            <li key={m.key}>
              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                <span className="text-zinc-300 first-letter:uppercase inline-block">{monthName(m.key)}</span>
                <span className="tabular-nums text-white">{brl(m.totalCents)}</span>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-[3px] bg-white/[0.05]"><div className="h-full rounded-[3px] bg-[#3b82f6]" style={{ width: `${(m.totalCents / max) * 100}%` }} /></div>
              {m.byPlan.length > 0 && <p className="mt-1.5 text-[13px] text-zinc-500">{m.byPlan.map((p) => `${p.name} ${brl(p.cents)}`).join(" · ")}</p>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
