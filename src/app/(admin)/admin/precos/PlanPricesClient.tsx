"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Crown, Loader2, Rocket } from "lucide-react";
import AdminPageHeader from "../../AdminPageHeader";
import { parseBRL, planPriceError } from "@/lib/plans/plans";
import { savePlanPricesAction } from "./actions";

const fmt = (cents: number) => (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });

export default function PlanPricesClient({ start, pro }: { start: number; pro: number }) {
  const [saved, setSaved] = useState({ start, pro });
  const [text, setText] = useState({ start: fmt(start), pro: fmt(pro) });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSave] = useTransition();

  const next = { start: parseBRL(text.start), pro: parseBRL(text.pro) };
  const changed = next.start !== saved.start || next.pro !== saved.pro;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const error = planPriceError(next.start, next.pro);
    if (error) return setMsg({ ok: false, text: error });
    startSave(async () => {
      const r = await savePlanPricesAction(next.start, next.pro).catch(() => ({ ok: false as const, error: "Sem conexão. Tente de novo." }));
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setSaved(next);
      setText({ start: fmt(next.start), pro: fmt(next.pro) });
      setMsg({ ok: true, text: "Preços salvos. Já valem para os próximos Pix." });
    });
  };

  return (
    <div className="w-full max-w-3xl flex-1 space-y-5 p-4 sm:p-6 lg:p-8">
      <AdminPageHeader title="Preços Start e Pro" subtitle="Quanto o vendedor paga a cada 30 dias em Assinatura." />
      <form onSubmit={submit} className="rounded-[8px] border border-white/[0.08] bg-[#171717] p-5 sm:p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          {([["start", "Start", Rocket], ["pro", "Pro", Crown]] as const).map(([id, name, Icon]) => (
            <label key={id} className="block min-w-0">
              <span className="flex items-center gap-2 text-[14px] font-semibold text-white"><Icon className="h-4 w-4 text-[#60a5fa]" aria-hidden />{name}</span>
              <span className="mt-2.5 flex h-12 items-center rounded-[6px] border border-white/[0.12] bg-[#0f0f10] px-3.5 transition-colors focus-within:border-[#3b82f6]">
                <span className="text-[15px] text-zinc-500">R$</span>
                <input
                  inputMode="decimal"
                  autoComplete="off"
                  value={text[id]}
                  onChange={(e) => { setText({ ...text, [id]: e.target.value }); setMsg(null); }}
                  className="h-full min-w-0 flex-1 bg-transparent px-2 text-[18px] font-semibold tabular-nums text-white outline-none"
                />
                <span className="shrink-0 text-[13px] text-zinc-500">por mês</span>
              </span>
              <span className="mt-2 block text-[13px] text-zinc-500">Valendo hoje: R$ {fmt(saved[id])}</span>
            </label>
          ))}
        </div>
        <div className="mt-6 flex flex-col gap-3 border-t border-white/[0.07] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p role="status" className={`text-[13.5px] ${msg ? (msg.ok ? "text-[#93c5fd]" : "text-red-300") : "text-zinc-400"}`}>{msg?.text ?? "Quem já pagou só vê o preço novo na renovação."}</p>
          <button type="submit" disabled={saving || !changed} className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-[6px] bg-[#2563eb] px-5 text-[14px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-[#3b82f6] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50">
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Salvar preços
          </button>
        </div>
      </form>
    </div>
  );
}
