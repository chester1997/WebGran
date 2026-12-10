"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, History, Pencil, Plus, RotateCw, Send, ShieldCheck, Trash2, Webhook } from "lucide-react";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { ConfirmDialog } from "@/components/seller-v2";
import { EVENT_KINDS, EVENT_LABEL, type DeliveryRow, type EventKind, type WebhookRow } from "@/lib/integrations/shared";
import { deleteWebhookAction, retryDeliveryAction, saveWebhookAction, setWebhookActiveAction, testWebhookAction, webhookDetailsAction } from "../actions";
import { Alert, BTN, BTN2, CopyButton, Field, ICON_BTN, INPUT, Modal, Pick, SaveButton, Stat, SURFACE, Toggle, Unavailable, type Msg } from "../ui";

const sampleBase = {
  id: "6f1c2d1e-8a53-4b0e-9d57-0c5a1f7a2b34",
  time: 1782316783254,
  bot: { id: "b7c9…", username: "meu_bot" },
  customer: { telegram_id: "123456789", name: "Maria Silva", username: "mariasilva" },
};
const sampleTracking = { tracking: { utm_source: "FB", utm_campaign: "Campanha|123" }, link: "Campanha de dezembro" };
const sampleOrder = (paid: boolean) => ({
  id: "0a4e…",
  total: 29.9,
  currency: "BRL",
  payment_method: "pix",
  created_at: "2026-12-10T18:00:00.000Z",
  paid_at: paid ? "2026-12-10T18:02:11.000Z" : null,
  items: [{ id: "c21f…", name: "Plano VIP", quantity: 1, price: 29.9 }],
});
const SAMPLES: [string, string, object][] = [
  ["health_check", "Teste de conexão", { event: "health_check", time: 1782316783254 }],
  ["lead", EVENT_LABEL.lead, { event: "lead", ...sampleBase, order: null, ...sampleTracking }],
  ["order_created", EVENT_LABEL.order_created, { event: "order_created", ...sampleBase, order: sampleOrder(false), ...sampleTracking }],
  ["payment_approved", EVENT_LABEL.payment_approved, { event: "payment_approved", ...sampleBase, order: sampleOrder(true), ...sampleTracking }],
];
const STATUS: Record<string, [string, string]> = {
  success: ["Entregue", "text-[#93c5fd] bg-[#3b82f6]/10 border-[#3b82f6]/30"],
  failed: ["Falhou", "text-red-300 bg-red-500/10 border-red-500/30"],
  pending: ["Na fila", "text-amber-300 bg-amber-500/10 border-amber-500/30"],
  sending: ["Enviando", "text-amber-300 bg-amber-500/10 border-amber-500/30"],
};
type Draft = { id?: string; name: string; url: string; events: EventKind[] };
type Details = { hook: WebhookRow; secret: string; deliveries: DeliveryRow[] };

export default function WebhooksClient({ webhooks }: { webhooks: WebhookRow[] | null }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<WebhookRow | null>(null);
  const [details, setDetails] = useState<Details | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [sample, setSample] = useState("health_check");
  const [openSample, setOpenSample] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [err, setErr] = useState<Msg>(null);

  const list = webhooks || [];
  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okText?: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (okText ? { ok: true, text: okText } : null) : { ok: false, text: r.error });
      router.refresh();
    });
  const save = () =>
    start(async () => {
      const r = await saveWebhookAction(draft!);
      if (!r.ok) return setErr({ ok: false, text: r.error });
      setDraft(null);
      setMsg({ ok: true, text: "Webhook salvo." });
      router.refresh();
    });
  const load = async (hook: WebhookRow) => {
    const r = await webhookDetailsAction(hook.id);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setDetails({ hook, secret: r.secret, deliveries: r.deliveries });
  };
  const retry = (id: string) =>
    start(async () => {
      await retryDeliveryAction(id);
      if (details) await load(details.hook);
      router.refresh();
    });
  const create = () => {
    setErr(null);
    setDraft({ name: "", url: "", events: [...EVENT_KINDS] });
  };
  const json = JSON.stringify(SAMPLES.find(([k]) => k === sample)![2], null, 2);
  const active = list.filter((w) => w.active);

  return (
    <div className="w-full pb-10 space-y-4">
      <SellerPageHeader
        title="Webhooks"
        subtitle="Avise outros sistemas quando algo acontecer na sua loja."
        actions={webhooks ? <button type="button" className={BTN} onClick={create}><Plus className="w-4 h-4" /> Novo webhook</button> : undefined}
      />
      {!webhooks ? (
        <Unavailable />
      ) : (
        <>
          <Alert msg={msg} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Stat label="Webhooks ativos" value={active.length} />
            <Stat label="Eventos monitorados" value={new Set(active.flatMap((w) => w.events)).size} />
            <Stat label="Total enviados" value={list.reduce((n, w) => n + w.sent, 0)} />
          </div>

          <div className={SURFACE}>
            <div className="px-5 py-4 border-b border-white/[0.06] text-[14px] font-semibold text-white">Seus webhooks</div>
            {list.length === 0 ? (
              <div className="px-6 py-12 flex flex-col items-center text-center">
                <Webhook className="w-7 h-7 text-[#60a5fa]" />
                <p className="mt-3 text-[15px] font-semibold text-white">Nenhum webhook cadastrado</p>
                <p className="mt-1 text-[13px] text-zinc-500">Crie um webhook para receber os eventos da sua loja.</p>
                <button type="button" className={`${BTN} mt-4`} onClick={create}><Plus className="w-4 h-4" /> Novo webhook</button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {list.map((w) => (
                  <div key={w.id} className="px-5 py-4 flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-[14px] text-white truncate">{w.name}</div>
                      <div className="text-[12px] text-zinc-500 truncate">{w.url}</div>
                    </div>
                    <div className="lg:w-[300px] text-[12.5px] text-zinc-400">{w.events.map((e) => EVENT_LABEL[e]).join(", ")}</div>
                    <div className="lg:w-[130px] text-[12.5px] text-zinc-400 tabular-nums">
                      {w.sent} entregues
                      {w.failed > 0 && <span className="block text-red-300">{w.failed} com falha</span>}
                    </div>
                    <div className="flex items-center gap-1">
                      <Toggle on={w.active} disabled={busy} label={w.active ? "Desligar webhook" : "Ligar webhook"} onChange={(v) => act(() => setWebhookActiveAction(w.id, v))} />
                      <button type="button" title="Testar conexão" aria-label="Testar conexão" disabled={busy} className={`${ICON_BTN} ml-1`} onClick={() => act(() => testWebhookAction(w.id), `Teste enviado para ${w.name}. O servidor respondeu certo.`)}><Send className="w-4 h-4" /></button>
                      <button type="button" title="Entregas e assinatura" aria-label="Entregas e assinatura" disabled={busy} className={ICON_BTN} onClick={() => start(async () => { setShowSecret(false); await load(w); })}><History className="w-4 h-4" /></button>
                      <button type="button" title="Editar" aria-label="Editar" className={ICON_BTN} onClick={() => { setErr(null); setDraft({ id: w.id, name: w.name, url: w.url, events: w.events }); }}><Pencil className="w-4 h-4" /></button>
                      <button type="button" title="Excluir" aria-label="Excluir" className={ICON_BTN} onClick={() => setRemoving(w)}><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`${SURFACE} px-5 py-4 flex gap-3`}>
            <ShieldCheck className="w-5 h-5 text-[#60a5fa] shrink-0 mt-0.5" />
            <div className="text-[13px] text-zinc-400 min-w-0">
              <p className="font-semibold text-white">Entregas assinadas</p>
              <p className="mt-0.5 max-w-[95ch] break-words">
                Cada envio leva a assinatura HMAC-SHA256 de <code className="text-zinc-200">timestamp.corpo</code> em <code className="text-zinc-200">x-webgran-signature</code>, e o timestamp em <code className="text-zinc-200">x-webgran-timestamp</code>. Se o seu servidor não responder, tentamos de novo por até 8 horas. O mesmo evento pode chegar mais de uma vez: use o campo <code className="text-zinc-200">id</code> para ignorar repetidos.
              </p>
            </div>
          </div>

          <div className={SURFACE}>
            <button type="button" aria-expanded={openSample} onClick={() => setOpenSample(!openSample)} className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left">
              <span>
                <span className="block text-[14px] font-semibold text-white">Exemplo de payload</span>
                <span className="block text-[12.5px] text-zinc-500">Veja o que o seu servidor recebe em cada evento.</span>
              </span>
              <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform ${openSample ? "rotate-180" : ""}`} />
            </button>
            {openSample && (
              <div className="px-5 pb-5 space-y-3">
                <div className="flex flex-wrap gap-1.5">{SAMPLES.map(([k, label]) => <Pick key={k} on={sample === k} onClick={() => setSample(k)}>{label}</Pick>)}</div>
                <div className="relative">
                  <pre className="rounded-[8px] bg-[#0b0c0f] border border-white/[0.08] p-4 text-[12px] leading-relaxed text-zinc-200 overflow-x-auto">{json}</pre>
                  <div className="absolute top-2 right-2"><CopyButton value={json} /></div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {draft && (
        <Modal
          title={draft.id ? "Editar webhook" : "Novo webhook"}
          onClose={() => setDraft(null)}
          footer={<><button type="button" className={BTN2} onClick={() => setDraft(null)}>Cancelar</button><SaveButton busy={busy} onClick={save}>{busy ? "Testando..." : "Testar e salvar"}</SaveButton></>}
        >
          <Alert msg={err} />
          <Field label="Nome"><input className={INPUT} placeholder="Ex.: Meu CRM" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="URL" hint="Precisa começar com https:// e responder ao teste na hora de salvar.">
            <input className={INPUT} type="url" placeholder="https://" value={draft.url} maxLength={500} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
          </Field>
          <div>
            <p className="text-[12.5px] font-medium text-zinc-300 mb-1.5">Enviar quando houver</p>
            <div className="flex flex-wrap gap-1.5">
              {EVENT_KINDS.map((k) => (
                <Pick key={k} on={draft.events.includes(k)} onClick={() => setDraft({ ...draft, events: draft.events.includes(k) ? draft.events.filter((e) => e !== k) : [...draft.events, k] })}>{EVENT_LABEL[k]}</Pick>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {details && (
        <Modal wide title={details.hook.name} onClose={() => setDetails(null)}>
          <div>
            <p className="text-[12.5px] font-medium text-zinc-300 mb-1.5">Chave de assinatura</p>
            <div className="flex items-center gap-2 h-11 pl-3 pr-1.5 rounded-[8px] bg-[#0b0c0f] border border-white/[0.08]">
              <code className="flex-1 truncate text-[12px] text-zinc-300">{showSecret ? details.secret : "whsec_••••••••••••••••"}</code>
              <button type="button" className={`${BTN2} !h-8`} onClick={() => setShowSecret(!showSecret)}>{showSecret ? "Ocultar" : "Mostrar"}</button>
              <CopyButton value={details.secret} />
            </div>
          </div>
          <div>
            <p className="text-[12.5px] font-medium text-zinc-300 mb-1.5">Últimas entregas</p>
            {details.deliveries.length === 0 ? (
              <p className="text-[13px] text-zinc-500 py-4">Nenhum evento enviado ainda.</p>
            ) : (
              <div className="rounded-[8px] border border-white/[0.07] divide-y divide-white/[0.05]">
                {details.deliveries.map((d) => {
                  const [label, cls] = STATUS[d.status] || [d.status, "text-zinc-300 border-white/10"];
                  return (
                    <div key={d.id} className="px-3.5 py-2.5 flex items-center gap-3 text-[12.5px]">
                      <div className="flex-1 min-w-0">
                        <div className="text-white">{EVENT_LABEL[d.kind as EventKind] || d.kind}</div>
                        <div className="text-zinc-500 truncate">
                          {d.createdAt && new Date(d.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {d.attempts} {d.attempts === 1 ? "tentativa" : "tentativas"}
                          {d.lastError ? ` · ${d.lastError}` : d.lastStatus ? ` · ${d.lastStatus}` : ""}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-[6px] border text-[11.5px] shrink-0 ${cls}`}>{label}</span>
                      {(d.status === "failed" || d.status === "pending") && (
                        <button type="button" title="Tentar de novo" aria-label="Tentar de novo" disabled={busy} className={ICON_BTN} onClick={() => retry(d.id)}><RotateCw className="w-4 h-4" /></button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Modal>
      )}
      <ConfirmDialog
        isOpen={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => { const w = removing!; setRemoving(null); act(() => deleteWebhookAction(w.id), "Webhook excluído."); }}
        title="Excluir webhook"
        description="Ele para de receber eventos e o histórico de entregas é apagado."
        confirmLabel="Excluir"
      />
    </div>
  );
}
