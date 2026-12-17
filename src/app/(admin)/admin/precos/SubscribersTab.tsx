"use client";

import { useState } from "react";
import { ChevronRight, Download, Loader2, Mail, Search } from "lucide-react";
import { SUB_STATUS, subscribersCsv, type PlansAdminData, type Subscriber } from "@/lib/plans/plan-admin-shared";
import { brl } from "@/lib/plans/plans";
import { grantPlanAction, undoGrantAction } from "./actions";
import { Affix, CARD, day, Field, INPUT, Modal, PRIMARY, SECONDARY, Tag, useAct } from "./ui";

type Filter = "all" | "active" | "ending" | "left" | "never" | "unpaid";
const FILTERS: [Filter, string][] = [["all", "Todos"], ["active", "Ativos"], ["ending", "Vencem em breve"], ["left", "Deixaram de assinar"], ["never", "Nunca assinaram"], ["unpaid", "Pix não pago"]];
const match = (s: Subscriber, f: Filter) => f === "all" || (f === "unpaid" ? !!s.unpaid : f === "active" ? s.status === "active" || s.status === "ending" : s.status === f);
const TONE = { active: "blue", ending: "amber", left: "gray", never: "gray" } as const;
const PAGE = 50;
const COLS = "md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.5fr)_110px_120px_20px]";

export default function SubscribersTab({ data }: { data: PlansAdminData }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [planId, setPlanId] = useState("");
  const [text, setText] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const q = text.trim().toLowerCase();
  const base = data.subscribers.filter((s) => (!planId || s.planId === planId) && (!q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)));
  const list = base.filter((s) => match(s, filter));
  const active = data.subscribers.filter((s) => match(s, "active")).length;
  const open = data.subscribers.find((s) => s.id === openId);

  const download = () => {
    const url = URL.createObjectURL(new Blob([subscribersCsv(list)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `assinantes-webgran-${data.now.slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-5">
      <dl className={`${CARD} flex flex-wrap gap-x-12 gap-y-5 px-5 py-5 sm:px-6`}>
        <div>
          <dt className="text-[13.5px] text-zinc-400">Assinantes hoje</dt>
          <dd className="mt-1.5 text-[30px] font-semibold leading-none tabular-nums text-white">{active}</dd>
        </div>
        {data.plans.filter((p) => p.active || p.subscribers).map((p) => (
          <div key={p.id}>
            <dt className="text-[13.5px] text-zinc-400">No {p.name}</dt>
            <dd className="mt-1.5 text-[30px] font-semibold leading-none tabular-nums text-white">{p.subscribers}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-3 lg:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Buscar vendedor</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden />
          <input type="search" value={text} onChange={(e) => { setText(e.target.value); setShown(PAGE); }} placeholder="Buscar por nome ou e-mail" className={`${INPUT} !pl-10`} />
        </label>
        <div className="flex gap-3">
          <select aria-label="Plano" value={planId} onChange={(e) => { setPlanId(e.target.value); setShown(PAGE); }} className={`${INPUT} lg:w-44`}>
            <option value="">Todos os planos</option>
            {data.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button type="button" onClick={download} disabled={!list.length} className={`${SECONDARY} !h-11`}><Download className="h-4 w-4" aria-hidden />Baixar lista</button>
        </div>
      </div>

      <div role="group" aria-label="Situação" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {FILTERS.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setShown(PAGE); }}
            className={`h-9 shrink-0 rounded-[6px] border px-3 text-[13.5px] transition-colors ${filter === id ? "border-[#3b82f6]/60 bg-[#3b82f6]/15 text-white" : "border-white/[0.1] text-zinc-400 hover:text-white"}`}>
            {name} <span className="ml-1 tabular-nums text-zinc-500">{base.filter((s) => match(s, id)).length}</span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className={`${CARD} px-6 py-12 text-center text-[14.5px] text-zinc-400`}>{filter === "unpaid" ? "Ninguém deixou Pix de plano sem pagar nos últimos 30 dias." : "Nenhum vendedor aqui."}</p>
      ) : (
        <div className={`${CARD} overflow-hidden`}>
          <div aria-hidden className={`hidden gap-4 border-b border-white/[0.07] px-5 py-3 text-[13px] text-zinc-500 md:grid ${COLS}`}>
            <span>Vendedor</span><span>Plano</span><span>Vale até</span><span className="text-right">Total pago</span><span />
          </div>
          <ul className="divide-y divide-white/[0.06]">
            {list.slice(0, shown).map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => setOpenId(s.id)} className={`grid w-full grid-cols-[minmax(0,1fr)_20px] items-center gap-x-4 gap-y-2 px-5 py-3.5 text-left outline-none transition-colors hover:bg-white/[0.03] focus-visible:bg-white/[0.06] ${COLS}`}>
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-medium text-white">{s.name}</span>
                    <span className="block truncate text-[13px] text-zinc-500">{s.email}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-600 md:order-last" aria-hidden />
                  <span className="col-span-2 flex min-w-0 flex-wrap items-center gap-2 md:col-span-1">
                    {s.planName && <span className="text-[14px] text-zinc-200">{s.planName}</span>}
                    <Tag tone={TONE[s.status]}>{SUB_STATUS[s.status]}</Tag>
                    {s.origin === "grant" && <Tag tone="gray">Cortesia</Tag>}
                    {s.origin === "test" && <Tag tone="gray">Teste</Tag>}
                    {s.unpaid && <Tag tone="amber">Pix não pago</Tag>}
                    <span className="text-[13px] tabular-nums text-zinc-500 md:hidden">{[s.until && `até ${day(s.until)}`, s.paidCents > 0 && `pagou ${brl(s.paidCents)}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="hidden text-[14px] tabular-nums text-zinc-300 md:block">{day(s.until) || "-"}</span>
                  <span className="hidden text-right text-[14px] tabular-nums text-zinc-300 md:block">{s.paidCents ? brl(s.paidCents) : "-"}</span>
                </button>
              </li>
            ))}
          </ul>
          {list.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className="h-12 w-full border-t border-white/[0.07] text-[14px] text-zinc-300 hover:bg-white/[0.03]">Mostrar mais ({list.length - shown})</button>}
        </div>
      )}

      {open && <SellerModal key={open.id} seller={open} data={data} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function SellerModal({ seller: s, data, onClose }: { seller: Subscriber; data: PlansAdminData; onClose: () => void }) {
  const { busy, error, setError, act } = useAct();
  const on = s.status === "active" || s.status === "ending";
  const [plan, setPlan] = useState((on && s.planId) || data.plans[data.plans.length - 1]?.id || "");
  const [days, setDays] = useState("30");
  const [confirm, setConfirm] = useState<"grant" | "undo" | null>(null);
  const history = data.payments.filter((p) => p.userId === s.id);
  const n = Number(days);
  const planName = data.plans.find((p) => p.id === plan)?.name;
  const change = () => { setConfirm(null); setError(""); };

  return (
    <Modal title={s.name} onClose={onClose}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="break-all text-[14px] text-zinc-300">{s.email}</p>
          <p className="mt-0.5 text-[13px] text-zinc-500">No WebGran desde {day(s.joinedAt)}</p>
        </div>
        <a href={`mailto:${s.email}`} className={SECONDARY}><Mail className="h-4 w-4" aria-hidden />Enviar e-mail</a>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[8px] border border-white/[0.08] bg-white/[0.08] text-[14px] sm:grid-cols-3">
        <div className="bg-[#141519] px-4 py-3"><dt className="text-[13px] text-zinc-500">{on ? "Plano" : "Último plano"}</dt><dd className="mt-0.5 font-medium text-white">{s.planName ?? "Nenhum"}</dd></div>
        <div className="bg-[#141519] px-4 py-3"><dt className="text-[13px] text-zinc-500">{on ? "Vale até" : "Situação"}</dt><dd className="mt-0.5 font-medium tabular-nums text-white">{on ? day(s.until) : SUB_STATUS[s.status]}</dd></div>
        <div className="col-span-2 bg-[#141519] px-4 py-3 sm:col-span-1"><dt className="text-[13px] text-zinc-500">Total pago</dt><dd className="mt-0.5 font-medium tabular-nums text-white">{brl(s.paidCents)}</dd></div>
      </dl>

      {s.unpaid && <p className="rounded-[6px] border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-[14px] text-amber-100">Gerou um Pix de {brl(s.unpaid.amountCents)} do {s.unpaid.planName} em {day(s.unpaid.at)} e não pagou.</p>}

      <section>
        <h3 className="text-[14.5px] font-semibold text-white">Dar dias de cortesia</h3>
        <p className="mt-1 text-pretty text-[13.5px] text-zinc-400">{on ? "Os dias somam aos que faltam. Nada é cobrado." : "Libera o plano agora, sem cobrar."}</p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_120px] gap-3">
          <Field label="Plano">
            <select value={plan} onChange={(e) => { setPlan(e.target.value); change(); }} className={INPUT}>{data.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </Field>
          <Field label="Duração"><Affix inputMode="numeric" value={days} after="dias" onChange={(e) => { setDays(e.target.value.replace(/\D/g, "").slice(0, 4)); change(); }} /></Field>
        </div>
        {error && <p role="alert" className="mt-3 text-[13.5px] text-red-300">{error}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          {confirm ? (
            <>
              <button type="button" disabled={busy} onClick={() => act(() => (confirm === "grant" ? grantPlanAction(s.id, plan, n) : undoGrantAction(s.grantId!)), () => setConfirm(null))} className={PRIMARY}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{confirm === "grant" ? `Confirmar ${n} ${n === 1 ? "dia" : "dias"} de ${planName}` : "Confirmar: tirar a cortesia"}
              </button>
              <button type="button" onClick={() => setConfirm(null)} className={SECONDARY}>Cancelar</button>
            </>
          ) : (
            <>
              <button type="button" disabled={!plan || n < 1} onClick={() => setConfirm("grant")} className={PRIMARY}>Dar cortesia</button>
              {s.grantId && <button type="button" onClick={() => setConfirm("undo")} className={SECONDARY}>Desfazer a última</button>}
            </>
          )}
        </div>
      </section>

      <section>
        <h3 className="text-[14.5px] font-semibold text-white">Pagamentos</h3>
        {history.length === 0 ? (
          <p className="mt-1 text-[13.5px] text-zinc-400">Nenhum plano pago até hoje.</p>
        ) : (
          <ul className="mt-2 divide-y divide-white/[0.06]">
            {history.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5 text-[14px]">
                <span className="text-white">{p.planName}</span>
                <span className="tabular-nums text-zinc-500">{day(p.paidAt)}</span>
                {p.couponCode && <Tag tone="gray">{p.couponCode}</Tag>}
                <span className="ml-auto tabular-nums text-zinc-200">{brl(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Modal>
  );
}
