"use client";

import { useState } from "react";
import { Check as CheckIcon, Lock, Pencil, Plus } from "lucide-react";
import type { AdminPlan } from "@/lib/plans/plan-admin-shared";
import { ALL_FEATURES, brl, parseBRL, periodLabel, PLAN_FEATURES, planError } from "@/lib/plans/plans";
import { deletePlanAction, savePlanAction, setPlanActiveAction } from "./actions";
import { Affix, CARD, Check, Field, INPUT, Modal, PRIMARY, SaveFooter, SECONDARY, Tag, useAct } from "./ui";

export default function PlansTab({ plans }: { plans: AdminPlan[] }) {
  const [edit, setEdit] = useState<AdminPlan | "new" | null>(null);
  const { busy, error, act } = useAct();
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-pretty text-[14px] text-zinc-400">Preço novo vale para os próximos pagamentos. Quem já pagou usa até o fim.</p>
        <button type="button" onClick={() => setEdit("new")} className={PRIMARY}><Plus className="h-4 w-4" aria-hidden />Criar plano</button>
      </div>
      {error && <p role="alert" className="text-[14px] text-red-300">{error}</p>}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((p) => (
          <li key={p.id} className={`${CARD} flex flex-col p-5 sm:p-6`}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 break-words text-[17px] font-semibold text-white">{p.name}</h3>
              <Tag tone={p.active ? "blue" : "gray"}>{p.active ? "À venda" : "Fora da venda"}</Tag>
            </div>
            <p className="mt-2 text-[26px] font-semibold tabular-nums tracking-tight text-white">{brl(p.priceCents)} <span className="text-[14px] font-normal tracking-normal text-zinc-500">{periodLabel(p.days)}</span></p>
            <p className="mt-1 text-[14px] text-zinc-400">{p.subscribers === 1 ? "1 assinante" : `${p.subscribers} assinantes`}</p>
            <ul className="mb-6 mt-5 space-y-2 border-t border-white/[0.07] pt-4 text-[14px]">
              {PLAN_FEATURES.map((f) => {
                const on = p.features.includes(f.key);
                return (
                  <li key={f.key} className={`flex items-center gap-2.5 ${on ? "text-zinc-200" : "text-zinc-500"}`}>
                    {on ? <CheckIcon className="h-4 w-4 text-[#60a5fa]" aria-label="Incluso" /> : <Lock className="h-3.5 w-4" aria-label="Bloqueado" />}{f.name}
                  </li>
                );
              })}
            </ul>
            <div className="mt-auto flex flex-wrap gap-2.5">
              <button type="button" onClick={() => setEdit(p)} className={SECONDARY}><Pencil className="h-4 w-4" aria-hidden />Editar</button>
              <button type="button" disabled={busy} onClick={() => act(() => setPlanActiveAction(p.id, !p.active))} className={SECONDARY}>{p.active ? "Tirar da venda" : "Colocar à venda"}</button>
            </div>
          </li>
        ))}
      </ul>
      {edit && <PlanModal plan={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PlanModal({ plan, onClose }: { plan: AdminPlan | null; onClose: () => void }) {
  const { busy, error, setError, act } = useAct();
  const [name, setName] = useState(plan?.name ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [price, setPrice] = useState(plan ? (plan.priceCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "");
  const [days, setDays] = useState(String(plan?.days ?? 30));
  const [features, setFeatures] = useState(plan?.features ?? ALL_FEATURES);
  const [removing, setRemoving] = useState(false);

  const submit = () => {
    const next = { id: plan?.id, name, description, priceCents: parseBRL(price), days: Number(days), features };
    const problem = planError(next);
    if (problem) return setError(problem);
    act(() => savePlanAction(next), onClose);
  };
  return (
    <Modal title={plan ? `Editar ${plan.name}` : "Criar plano"} onClose={onClose} onSubmit={submit} footer={<SaveFooter busy={busy} error={error} label={plan ? "Salvar plano" : "Criar plano"} onClose={onClose} />}>
      <Field label="Nome"><input data-autofocus value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} placeholder="Ex.: Pro anual" className={INPUT} /></Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Preço"><Affix before="R$" inputMode="decimal" value={price} placeholder="0,00" onChange={(e) => setPrice(e.target.value)} /></Field>
        <Field label="Cada pagamento libera"><Affix after="dias" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 4))} /></Field>
      </div>
      <Field label="Frase do cartão" hint="Aparece embaixo do nome, na tela de planos do vendedor."><input value={description} maxLength={120} autoComplete="off" onChange={(e) => setDescription(e.target.value)} className={INPUT} /></Field>
      <fieldset>
        <legend className="mb-2 text-[13.5px] font-medium text-zinc-200">Recursos liberados</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {PLAN_FEATURES.map((f) => <Check key={f.key} checked={features.includes(f.key)} onChange={(v) => setFeatures(v ? [...features, f.key] : features.filter((x) => x !== f.key))}>{f.name}</Check>)}
        </div>
        {plan && plan.subscribers > 0 && <p className="mt-2 text-pretty text-[13px] leading-snug text-zinc-500">Mudar os recursos vale na hora também para quem já assina este plano.</p>}
      </fieldset>
      {plan && !plan.used && (
        removing
          ? <div className="flex flex-wrap gap-2.5"><button type="button" disabled={busy} onClick={() => act(() => deletePlanAction(plan.id), onClose)} className={`${SECONDARY} !text-red-300`}>Confirmar exclusão</button><button type="button" onClick={() => setRemoving(false)} className={SECONDARY}>Manter</button></div>
          : <button type="button" onClick={() => setRemoving(true)} className="text-[14px] text-red-300 hover:underline">Excluir plano</button>
      )}
    </Modal>
  );
}
