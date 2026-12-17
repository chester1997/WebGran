"use client";

import { useState } from "react";
import { Pencil, Plus, TicketPercent } from "lucide-react";
import { COUPON_STATE, couponError, couponState, dayEnd, dayStart, isoDay, parseDiscount, type AdminCoupon, type AdminPlan } from "@/lib/plans/plan-admin-shared";
import { brl, couponText, normalizeCoupon, planQuote } from "@/lib/plans/plans";
import { deleteCouponAction, saveCouponAction, setCouponActiveAction } from "./actions";
import { Affix, CARD, Check, day, Field, INPUT, Modal, PRIMARY, SaveFooter, SECONDARY, Segments, Tag, useAct } from "./ui";

const cyclesText = (n: number | null) => (n === null ? "em todos os pagamentos" : n === 1 ? "só no primeiro pagamento" : `nos ${n} primeiros pagamentos`);
const period = (c: AdminCoupon) => (c.startsAt && c.endsAt ? `De ${day(c.startsAt)} a ${day(c.endsAt)}` : c.startsAt ? `A partir de ${day(c.startsAt)}` : c.endsAt ? `Até ${day(c.endsAt)}` : "Sem data para acabar");

export default function CouponsTab({ coupons, plans, now }: { coupons: AdminCoupon[]; plans: AdminPlan[]; now: string }) {
  const [edit, setEdit] = useState<AdminCoupon | "new" | null>(null);
  const { busy, error, act } = useAct();
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-pretty text-[14px] text-zinc-400">O vendedor digita o código em Conta → Assinatura. O cupom não soma com o desconto de indicação: vale o maior.</p>
        <button type="button" onClick={() => setEdit("new")} className={PRIMARY}><Plus className="h-4 w-4" aria-hidden />Criar cupom</button>
      </div>
      {error && <p role="alert" className="text-[14px] text-red-300">{error}</p>}
      {coupons.length === 0 ? (
        <div className={`${CARD} px-6 py-14 text-center`}>
          <TicketPercent className="mx-auto h-7 w-7 text-zinc-600" aria-hidden />
          <p className="mt-3 text-[15px] font-medium text-white">Nenhum cupom ainda</p>
          <p className="mx-auto mt-1 max-w-[380px] text-pretty text-[14px] text-zinc-400">Crie um para o lançamento, por exemplo 50% nos 6 primeiros pagamentos.</p>
        </div>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {coupons.map((c) => {
            const state = couponState(c, new Date(now));
            const names = plans.filter((p) => c.plans.includes(p.id)).map((p) => p.name).join(", ");
            return (
              <li key={c.id} className={`${CARD} flex flex-col p-5 sm:p-6`}>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="min-w-0 break-all text-[17px] font-semibold text-white">{c.code}</h3>
                  <Tag tone={state === "on" ? "blue" : state === "soon" ? "amber" : "gray"}>{COUPON_STATE[state]}</Tag>
                </div>
                <p className="mt-1.5 text-[14.5px] text-zinc-200">{couponText(c)} de desconto {cyclesText(c.cycles)}</p>
                <p className="mt-1 text-[13.5px] text-zinc-500">{period(c)} · {names || "Todos os planos"}</p>
                <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-white/[0.07] pt-4 text-[14px]">
                  <div><dt className="text-[13px] text-zinc-500">Usaram</dt><dd className="mt-0.5 font-medium tabular-nums text-white">{c.sellers}{c.maxUses !== null && <span className="text-zinc-500"> de {c.maxUses}</span>}</dd></div>
                  <div><dt className="text-[13px] text-zinc-500">Descontado</dt><dd className="mt-0.5 font-medium tabular-nums text-white">{brl(c.discountCents)}</dd></div>
                  <div><dt className="text-[13px] text-zinc-500">Recebido</dt><dd className="mt-0.5 font-medium tabular-nums text-white">{brl(c.paidCents)}</dd></div>
                </dl>
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <button type="button" onClick={() => setEdit(c)} className={SECONDARY}><Pencil className="h-4 w-4" aria-hidden />Editar</button>
                  <button type="button" disabled={busy} onClick={() => act(() => setCouponActiveAction(c.id, !c.active))} className={SECONDARY}>{c.active ? "Desligar" : "Ligar"}</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {edit && <CouponModal coupon={edit === "new" ? null : edit} plans={plans} onClose={() => setEdit(null)} />}
    </div>
  );
}

function CouponModal({ coupon, plans, onClose }: { coupon: AdminCoupon | null; plans: AdminPlan[]; onClose: () => void }) {
  const { busy, error, setError, act } = useAct();
  const [code, setCode] = useState(coupon?.code ?? "");
  const [kind, setKind] = useState<"percent" | "fixed">(coupon?.kind ?? "percent");
  const [value, setValue] = useState(coupon ? (coupon.kind === "fixed" ? (coupon.value / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : String(coupon.value)) : "");
  const [span, setSpan] = useState<"some" | "all">(coupon && coupon.cycles === null ? "all" : "some");
  const [cycles, setCycles] = useState(String(coupon?.cycles ?? 1));
  const [maxUses, setMaxUses] = useState(coupon?.maxUses ? String(coupon.maxUses) : "");
  const [from, setFrom] = useState(isoDay(coupon?.startsAt ?? null));
  const [to, setTo] = useState(isoDay(coupon?.endsAt ?? null));
  const [only, setOnly] = useState<string[]>(coupon?.plans ?? []);
  const [removing, setRemoving] = useState(false);

  const off = parseDiscount(kind, value);
  const preview = off > 0
    ? plans.filter((p) => p.active && (!only.length || only.includes(p.id))).map((p) => `${p.name} ${brl(planQuote(p, { referralCents: 0, creditCents: 0 }, { id: "", code: "", kind, value: off, plans: [], left: null }).totalCents)}`)
    : [];

  const submit = () => {
    const next = { id: coupon?.id, code: normalizeCoupon(code), kind, value: off, plans: only, cycles: span === "all" ? null : Number(cycles), maxUses: maxUses ? Number(maxUses) : null, startsAt: dayStart(from), endsAt: dayEnd(to) };
    const problem = couponError(next);
    if (problem) return setError(problem);
    act(() => saveCouponAction(next), onClose);
  };

  return (
    <Modal title={coupon ? `Editar ${coupon.code}` : "Criar cupom"} onClose={onClose} onSubmit={submit} footer={<SaveFooter busy={busy} error={error} label={coupon ? "Salvar cupom" : "Criar cupom"} onClose={onClose} />}>
      <Field label="Código"><input data-autofocus value={code} maxLength={30} autoComplete="off" onChange={(e) => setCode(normalizeCoupon(e.target.value))} placeholder="Ex.: LANCAMENTO" className={INPUT} /></Field>
      <div>
        <p className="mb-2 text-[13.5px] font-medium text-zinc-200">Desconto</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Segments label="Tipo de desconto" value={kind} options={[["percent", "Em %"], ["fixed", "Em R$"]]} onChange={(k) => { setKind(k); setValue(""); }} />
          <Affix aria-label="Valor do desconto" before={kind === "fixed" ? "R$" : undefined} after={kind === "percent" ? "%" : undefined} inputMode="decimal" value={value} placeholder={kind === "fixed" ? "0,00" : "0"} onChange={(e) => setValue(e.target.value)} />
        </div>
        {preview.length > 0 && <p className="mt-2 text-[13.5px] text-zinc-400">O vendedor paga: {preview.join(" · ")}</p>}
      </div>
      <div>
        <p className="mb-2 text-[13.5px] font-medium text-zinc-200">Em quantos pagamentos vale</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Segments label="Em quantos pagamentos vale" value={span} options={[["some", "Nos primeiros"], ["all", "Em todos"]]} onChange={setSpan} />
          {span === "some" && <Affix aria-label="Quantidade de pagamentos" after={cycles === "1" ? "pagamento" : "pagamentos"} inputMode="numeric" value={cycles} onChange={(e) => setCycles(e.target.value.replace(/\D/g, "").slice(0, 3))} />}
        </div>
        <p className="mt-2 text-pretty text-[13px] leading-snug text-zinc-500">Nas renovações o desconto entra sozinho, mesmo que o cupom já tenha vencido ou sido desligado.</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Começa em" hint="Vazio: vale desde já."><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={INPUT} /></Field>
        <Field label="Termina em" hint="Último dia para começar a usar."><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={INPUT} /></Field>
      </div>
      <Field label="Quantos vendedores podem usar"><input inputMode="numeric" value={maxUses} autoComplete="off" onChange={(e) => setMaxUses(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Sem limite" className={INPUT} /></Field>
      <fieldset>
        <legend className="mb-2 text-[13.5px] font-medium text-zinc-200">Planos em que vale</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Check checked={!only.length} onChange={() => setOnly([])}>Todos os planos</Check>
          {plans.map((p) => <Check key={p.id} checked={only.includes(p.id)} onChange={(v) => setOnly(v ? [...only, p.id] : only.filter((x) => x !== p.id))}>{p.name}</Check>)}
        </div>
      </fieldset>
      {coupon && coupon.payments === 0 && (
        removing
          ? <div className="flex flex-wrap gap-2.5"><button type="button" disabled={busy} onClick={() => act(() => deleteCouponAction(coupon.id), onClose)} className={`${SECONDARY} !text-red-300`}>Confirmar exclusão</button><button type="button" onClick={() => setRemoving(false)} className={SECONDARY}>Manter</button></div>
          : <button type="button" onClick={() => setRemoving(true)} className="text-[14px] text-red-300 hover:underline">Excluir cupom</button>
      )}
    </Modal>
  );
}
