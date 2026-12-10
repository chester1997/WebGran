"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, TriangleAlert } from "lucide-react";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { ConfirmDialog } from "@/components/seller-v2";
import { LeadSourceIcon } from "@/components/webstore/LeadSourceIcon";
import type { BotOption, Provider, TrackingRow } from "@/lib/integrations/shared";
import { removeTrackingAction, saveTrackingAction } from "../actions";
import { Alert, BTN, BTN2, Field, INPUT, Modal, SaveButton, SURFACE, Unavailable, type Msg } from "../ui";

const INFO: Record<Provider, { name: string; desc: string; idLabel?: string; tokenLabel: string; tokenHint: string }> = {
  utmify: {
    name: "UTMify",
    desc: "Envia cada pedido gerado e pago, com as UTMs do anúncio.",
    tokenLabel: "Credencial de API",
    tokenHint: "Na UTMify: Integrações → Webhooks → Credenciais de API.",
  },
  meta: {
    name: "Pixel Meta",
    desc: "Envia lead, pedido gerado e compra para o Facebook e o Instagram.",
    idLabel: "ID do pixel",
    tokenLabel: "Token da API de Conversões",
    tokenHint: "No Gerenciador de Eventos: Configurações → API de Conversões → Gerar token de acesso.",
  },
  tiktok: {
    name: "TikTok Ads",
    desc: "Envia lead, pedido gerado e compra para o TikTok.",
    idLabel: "ID do pixel",
    tokenLabel: "Token de acesso",
    tokenHint: "No TikTok Events Manager: Configurações do pixel → Events API → Gerar token.",
  },
};

function Brand({ p }: { p: Provider }) {
  return (
    <div className="w-[92px] shrink-0 self-stretch flex items-center justify-center bg-[#0b0c0f] border-r border-white/[0.06] text-white">
      {p === "utmify" ? (
        <svg viewBox="0 0 48 48" className="w-11 h-11" aria-hidden>
          <path d="M6 6h12v20a6 6 0 0 0 12 0V20h12v8a18 18 0 0 1-36 0z" fill="#fff" />
          <path d="M30 6h12v12z" fill="#3b82f6" />
        </svg>
      ) : p === "meta" ? (
        <svg viewBox="0 0 48 30" className="w-12 h-8" fill="none" stroke="#0866ff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 20C4 11 8 4 13 4c8 0 14 22 22 22 5 0 9-2 9-7 0-8-4-15-9-15-8 0-14 22-22 22-5 0-9-1-9-6z" />
        </svg>
      ) : (
        <LeadSourceIcon source="tiktok" size={38} />
      )}
    </div>
  );
}

export default function TrackingClient({ bots, accounts }: { bots: BotOption[]; accounts: TrackingRow[] | null }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [scope, setScope] = useState("all");
  const [edit, setEdit] = useState<Provider | null>(null);
  const [removing, setRemoving] = useState<TrackingRow | null>(null);
  const [pixel, setPixel] = useState("");
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [err, setErr] = useState<Msg>(null);

  const find = (p: Provider, s = scope) => accounts?.find((a) => a.provider === p && a.scope === s);
  const open = (p: Provider) => {
    setPixel(find(p)?.externalId || "");
    setToken("");
    setErr(null);
    setEdit(p);
  };
  const save = () =>
    start(async () => {
      const r = await saveTrackingAction({ provider: edit!, scope, externalId: pixel, token });
      if (!r.ok) return setErr({ ok: false, text: r.error });
      setEdit(null);
      setMsg({ ok: true, text: `${INFO[edit!].name}: conta vinculada. Os próximos eventos já são enviados.` });
      router.refresh();
    });
  const remove = () =>
    start(async () => {
      const r = await removeTrackingAction(removing!.id);
      setRemoving(null);
      setMsg(r.ok ? { ok: true, text: "Conta desvinculada." } : { ok: false, text: r.error });
      router.refresh();
    });

  const info = edit ? INFO[edit] : null;
  return (
    <div className="w-full pb-10 space-y-4">
      <SellerPageHeader title="Traqueamento" subtitle="Envie seus leads e vendas para as plataformas de anúncio." />
      {!accounts ? (
        <Unavailable />
      ) : (
        <>
          <Alert msg={msg} />
          <div className="flex items-center gap-3 flex-wrap">
            <label htmlFor="trk-scope" className="text-[13px] text-zinc-400">Enviar as vendas de</label>
            <select id="trk-scope" className={`${INPUT} !w-auto min-w-[220px]`} value={scope} onChange={(e) => { setScope(e.target.value); setMsg(null); }}>
              <option value="all">Todos os bots e a Loja Web</option>
              {bots.map((b) => <option key={b.id} value={b.id}>Só {b.label}</option>)}
              <option value="web">Só a Loja Web</option>
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(Object.keys(INFO) as Provider[]).map((p) => {
              const a = find(p);
              const inherited = !a && scope !== "all" && find(p, "all");
              return (
                <div key={p} className={`${SURFACE} overflow-hidden flex min-h-[150px] ${a ? "!border-[#3b82f6]/40" : ""}`}>
                  <Brand p={p} />
                  <div className="flex-1 min-w-0 p-4 flex flex-col">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-[15.5px] font-semibold text-white">{INFO[p].name}</h2>
                      {a && <span className="inline-flex items-center gap-1 text-[11.5px] text-[#60a5fa]"><CheckCircle2 className="w-3.5 h-3.5" /> Vinculada</span>}
                    </div>
                    <p className="mt-1 text-[12.5px] text-zinc-400">{INFO[p].desc}</p>
                    {a && (
                      <p className="mt-2 text-[12px] text-zinc-500">
                        {a.externalId ? `Pixel ${a.externalId} · ` : ""}{a.sent} enviados{a.failed ? ` · ${a.failed} com falha` : ""}
                      </p>
                    )}
                    {a?.lastError && (
                      <p className="mt-1 text-[11.5px] text-red-300 flex gap-1.5 [overflow-wrap:anywhere]"><TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-px" />{a.lastError.slice(0, 120)}</p>
                    )}
                    {inherited && <p className="mt-2 text-[12px] text-zinc-500">Usando a conta vinculada para todos.</p>}
                    <div className="mt-auto pt-3 flex flex-wrap gap-2">
                      <button type="button" className={a ? BTN2 : BTN} onClick={() => open(p)}>{a ? "Editar" : "Vincular conta"}</button>
                      {a && <button type="button" className={BTN2} onClick={() => setRemoving(a)}>Desvincular</button>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {info && (
        <Modal
          title={`Vincular ${info.name}`}
          onClose={() => setEdit(null)}
          footer={<><button type="button" className={BTN2} onClick={() => setEdit(null)}>Cancelar</button><SaveButton busy={busy} onClick={save}>Salvar</SaveButton></>}
        >
          <Alert msg={err} />
          {info.idLabel && <Field label={info.idLabel}><input className={INPUT} value={pixel} onChange={(e) => setPixel(e.target.value.trim())} maxLength={64} autoComplete="off" /></Field>}
          <Field label={info.tokenLabel} hint={find(edit!) ? "Já existe um salvo. Deixe em branco para manter." : info.tokenHint}>
            <input className={INPUT} type="password" value={token} onChange={(e) => setToken(e.target.value)} maxLength={1000} autoComplete="new-password" />
          </Field>
        </Modal>
      )}
      <ConfirmDialog isOpen={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} isLoading={busy} title="Desvincular conta" description="Os próximos leads e vendas deixam de ser enviados para essa conta." confirmLabel="Desvincular" />
    </div>
  );
}
