"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Search } from "lucide-react";
import type { AdminAffiliateRow } from "@/lib/affiliates/affiliate-service";
import { AFFILIATE_COMMISSION_CENTS, REFERRED_FEE_CENTS, formatCents } from "@/lib/affiliates/affiliate-shared";
import { saveAffiliateRatesAction, saveReferredFeeAction } from "./actions";

const PAGE = 30;
const show = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));
/** "0,15" → 15; vazio → null (padrão); inválido → undefined */
const parse = (text: string) => {
  const t = text.replace(/[R$\s]/g, "").replace(",", ".");
  if (!t) return null;
  return /^\d*\.?\d{0,2}$/.test(t) && Number.isFinite(Number(t)) ? Math.round(Number(t) * 100) : undefined;
};

export default function RatesPanel({ mode, people }: { mode: "referrers" | "referred"; people: AdminAffiliateRow[] | null }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

  if (!people) {
    return (
      <div className="rounded-[8px] border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-[13.5px] text-amber-200">
        Rode a migration <b>0052_affiliate_rates_and_platform_pix.sql</b> no Neon para mudar as taxas.
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const list = people.filter((p) => (mode === "referrers" || p.referredBy) && (!q || `${p.name} ${p.email}`.toLowerCase().includes(q)));

  return (
    <div className="space-y-3">
      <label className="flex h-11 items-center gap-2.5 rounded-[8px] border border-white/[0.09] bg-[#0b0c0f] px-3.5 focus-within:border-[#3b82f6]/70">
        <Search className="h-4 w-4 shrink-0 text-zinc-500" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          placeholder="Buscar vendedor por nome ou e-mail"
          aria-label="Buscar vendedor"
          className="w-full bg-transparent text-[13.5px] text-white outline-none placeholder:text-zinc-600"
        />
      </label>

      {list.length === 0 ? (
        <div className="rounded-[10px] border border-white/[0.07] bg-[#121316] px-5 py-8 text-center text-[13px] text-zinc-500">
          {q ? "Nenhum vendedor encontrado." : "Ninguém se cadastrou por indicação ainda."}
        </div>
      ) : (
        <ul className="divide-y divide-white/[0.06] rounded-[10px] border border-white/[0.07] bg-[#121316]">
          {list.slice(0, limit).map((p) => (
            <RateRow key={p.id} p={p} mode={mode} />
          ))}
        </ul>
      )}

      {list.length > limit && (
        <button type="button" onClick={() => setLimit(limit + PAGE)} className="h-10 w-full rounded-[6px] border border-white/[0.08] text-[13px] text-zinc-300 hover:bg-white/[0.04]">
          Mostrar mais
        </button>
      )}
    </div>
  );
}

function RateRow({ p, mode }: { p: AdminAffiliateRow; mode: "referrers" | "referred" }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = mode === "referrers" ? [show(p.commissionCents), show(p.referredFeeCents)] : [show(p.customFeeCents)];
  const [values, setValues] = useState(saved);
  const dirty = values.some((v, i) => parse(v) !== parse(saved[i]));

  const fields =
    mode === "referrers"
      ? [
          { label: "Ganha por venda", def: AFFILIATE_COMMISSION_CENTS },
          { label: "Indicado paga", def: REFERRED_FEE_CENTS },
        ]
      : [{ label: "Taxa por venda", def: p.referrerFeeCents ?? REFERRED_FEE_CENTS }];

  const save = () =>
    start(async () => {
      const cents = values.map(parse);
      if (cents.some((c) => c === undefined)) return setMsg({ ok: false, text: "Valor inválido." });
      const [a, b] = cents as (number | null)[];
      const r = await (mode === "referrers" ? saveAffiliateRatesAction(p.id, a, b) : saveReferredFeeAction(p.id, a)).catch(() => ({ ok: false as const, error: "Sem conexão. Tente de novo." }));
      setMsg(r.ok ? { ok: true, text: "Salvo" } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });

  return (
    <li className="px-5 py-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty && !busy) save();
        }}
        className="flex flex-wrap items-end gap-x-4 gap-y-3"
      >
        <div className="min-w-0 flex-1 basis-full self-center sm:basis-auto">
          <p className="truncate text-[14px] font-semibold text-white">{p.name}</p>
          <p className="truncate text-[12px] text-zinc-500">{p.email}</p>
          <p className="mt-0.5 text-[12px] text-zinc-400">
            {mode === "referred" ? `Indicado por ${p.referredBy}` : p.referred > 0 ? `${p.referred} ${p.referred === 1 ? "indicado" : "indicados"} · ganhou ${formatCents(p.earnedCents)}` : "Ainda não indicou ninguém"}
          </p>
        </div>
        {fields.map((f, i) => (
          <label key={f.label} className="block w-[124px]">
            <span className="mb-1 block text-[12px] text-zinc-400">{f.label}</span>
            <span className="flex h-10 items-center gap-1.5 rounded-[6px] border border-white/[0.09] bg-[#0b0c0f] px-3 text-[13.5px] focus-within:border-[#3b82f6]/70">
              <span className="text-zinc-500">R$</span>
              <input
                inputMode="decimal"
                value={values[i]}
                onChange={(e) => {
                  setMsg(null);
                  setValues(values.map((v, k) => (k === i ? e.target.value : v)));
                }}
                placeholder={show(f.def)}
                className="w-full bg-transparent tabular-nums text-white outline-none placeholder:text-zinc-500"
              />
            </span>
          </label>
        ))}
        <button type="submit" disabled={!dirty || busy} className="flex h-10 w-[92px] items-center justify-center gap-1.5 rounded-[6px] bg-[#3b82f6] text-[13px] font-semibold text-white hover:bg-[#2f74e6] disabled:bg-white/[0.05] disabled:text-zinc-600">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : msg?.ok && !dirty ? <><Check className="h-4 w-4" />Salvo</> : "Salvar"}
        </button>
      </form>
      {msg && !msg.ok && <p role="alert" className="mt-2 text-[12.5px] text-red-300">{msg.text}</p>}
    </li>
  );
}
