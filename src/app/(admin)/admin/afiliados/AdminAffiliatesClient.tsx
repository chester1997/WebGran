"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Clock, Copy, Loader2, Upload, XCircle } from "lucide-react";
import type { AdminAffiliateRow, AdminWithdrawalDTO } from "@/lib/affiliates/affiliate-service";
import { PIX_KEY_TYPES, formatCents } from "@/lib/affiliates/affiliate-shared";
import { uploadOptimizedImage } from "@/lib/image-optimizer";
import { markWithdrawalPaidAction, rejectWithdrawalAction } from "./actions";
import RatesPanel from "./RatesPanel";

const SURFACE = "rounded-[10px] border border-white/[0.07] bg-[#121316]";

function fmtDateTime(iso: string | null) {
  return iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
}

function CopyValue({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {}
      }}
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-[12px] text-zinc-200 hover:bg-white/[0.08]"
    >
      {done ? <Check className="w-3.5 h-3.5 text-[#60a5fa]" /> : <Copy className="w-3.5 h-3.5" />}
      {done ? "Copiado" : "Copiar"}
    </button>
  );
}

function PendingCard({ w }: { w: AdminWithdrawalDTO }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setErr(null);
    setUploading(true);
    try {
      const up = await uploadOptimizedImage(file, "store", { maxWidth: 1200, maxHeight: 2400, quality: 0.9 });
      setReceipt(up.url);
    } catch (e) {
      setErr((e as Error)?.message || "Falha ao enviar o comprovante.");
    } finally {
      setUploading(false);
    }
  };

  const confirm = () =>
    start(async () => {
      if (!receipt) return setErr("Envie o comprovante primeiro.");
      const r = await markWithdrawalPaidAction(w.id, receipt);
      if (!r.ok) return setErr(r.error);
      router.refresh();
    });

  const reject = () =>
    start(async () => {
      const r = await rejectWithdrawalAction(w.id, note);
      if (!r.ok) return setErr(r.error);
      router.refresh();
    });

  return (
    <div className={`${SURFACE} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold text-white">{w.affiliateName}</div>
          <div className="text-[12px] text-zinc-500">{w.affiliateEmail}</div>
          <div className="text-[12px] text-zinc-500 mt-0.5">Pedido em {fmtDateTime(w.requestedAt)}</div>
        </div>
        <div className="text-right">
          <div className="text-[24px] font-extrabold text-white tabular-nums leading-none">{formatCents(w.amountCents)}</div>
          <span className="mt-2 inline-flex items-center gap-1 h-6 px-2 rounded-[6px] bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-300">
            <Clock className="w-3 h-3" /> Aguardando PIX
          </span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-center rounded-[8px] bg-[#0b0c0f] border border-white/[0.07] p-3.5">
        <div className="min-w-0 text-[13px]">
          <div className="text-zinc-500 text-[11.5px]">
            Chave PIX ({PIX_KEY_TYPES.find((t) => t.id === w.pixKeyType)?.label || w.pixKeyType}) · Titular: {w.holderName}
          </div>
          <div className="text-white font-mono break-all mt-0.5">{w.pixKey}</div>
        </div>
        <CopyValue value={w.pixKey} />
      </div>

      {err && <p className="mt-3 text-[12.5px] text-red-300">{err}</p>}

      {rejecting ? (
        <div className="mt-4 space-y-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="Motivo da recusa (o afiliado verá essa mensagem)"
            className="w-full h-10 rounded-[6px] bg-[#0b0c0f] border border-white/[0.09] px-3 text-[13px] text-white outline-none focus:border-red-400/60"
          />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={reject} className="h-9 px-4 rounded-[6px] bg-red-500/90 hover:bg-red-500 text-white text-[13px] font-semibold disabled:opacity-50">
              Recusar saque
            </button>
            <button type="button" onClick={() => setRejecting(false)} className="h-9 px-4 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-zinc-300 text-[13px]">
              Voltar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="h-9 px-4 rounded-[6px] bg-white/[0.05] border border-white/[0.09] text-zinc-200 text-[13px] inline-flex items-center gap-2 hover:bg-white/[0.08] disabled:opacity-50"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : receipt ? <CheckCircle2 className="w-4 h-4 text-[#60a5fa]" /> : <Upload className="w-4 h-4" />}
            {receipt ? "Comprovante anexado" : "Anexar comprovante"}
          </button>
          {receipt && (
            <a href={receipt} target="_blank" rel="noreferrer" className="text-[12.5px] text-[#7fb0ff] hover:underline">
              ver
            </a>
          )}
          <button
            type="button"
            disabled={!receipt || busy}
            onClick={confirm}
            className="h-9 px-4 rounded-[6px] bg-[#3b82f6] hover:bg-[#2f74e6] text-white text-[13px] font-semibold inline-flex items-center gap-2 disabled:opacity-40"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Confirmar PIX enviado
          </button>
          <button type="button" onClick={() => setRejecting(true)} className="ml-auto h-9 px-3 text-[12.5px] text-zinc-500 hover:text-red-300">
            Recusar
          </button>
        </div>
      )}
    </div>
  );
}

const TABS = { referrers: "Indicadores", referred: "Indicados", withdrawals: "Saques" };
type Tab = keyof typeof TABS;

export default function AdminAffiliatesClient({ rows, error, people }: { rows: AdminWithdrawalDTO[]; error: string | null; people: AdminAffiliateRow[] | null }) {
  const [tab, setTab] = useState<Tab>("referrers");
  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status !== "pending");
  const pendingTotal = pending.reduce((a, r) => a + r.amountCents, 0);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1100px]">
      <div>
        <h1 className="text-[20px] font-bold text-white">Afiliados</h1>
        <p className="text-[13px] text-zinc-400 mt-1">
          {tab === "referrers"
            ? "Quanto cada vendedor ganha por venda de quem ele indica, e quanto os indicados dele pagam de taxa."
            : tab === "referred"
              ? "A taxa por venda de cada vendedor que entrou por indicação."
              : "Faça o PIX para a chave do afiliado, anexe o comprovante e confirme. Ele recebe o aviso e vê o comprovante no painel."}
        </p>
      </div>

      <div role="tablist" className="flex gap-1 border-b border-white/[0.08]">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px h-10 border-b-2 px-4 text-[13.5px] font-semibold ${tab === t ? "border-[#3b82f6] text-white" : "border-transparent text-zinc-500 hover:text-zinc-300"}`}
          >
            {TABS[t]}
            {t === "withdrawals" && pending.length > 0 && <span className="ml-2 text-[#93c5fd]">{pending.length}</span>}
          </button>
        ))}
      </div>

      {tab !== "withdrawals" && <RatesPanel key={tab} mode={tab} people={people} />}
      {tab === "withdrawals" && <>

      {error && <div className="rounded-[8px] px-4 py-3 text-[13px] bg-red-500/10 border border-red-500/30 text-red-300">{error}</div>}

      <div className="flex items-center gap-2 text-[13px] text-zinc-300">
        <span className="font-semibold text-white">Pendentes</span>
        <span className="h-6 px-2 rounded-[6px] bg-[#3b82f6]/15 border border-[#3b82f6]/30 text-[#93c5fd] text-[12px] inline-flex items-center">{pending.length}</span>
        {pending.length > 0 && <span className="text-zinc-500">· {formatCents(pendingTotal)} a pagar</span>}
      </div>

      {pending.length === 0 ? (
        <div className={`${SURFACE} px-5 py-8 text-center text-[13px] text-zinc-500`}>Nenhum saque aguardando pagamento.</div>
      ) : (
        <div className="space-y-3">
          {pending.map((w) => (
            <PendingCard key={w.id} w={w} />
          ))}
        </div>
      )}

      <div className={SURFACE}>
        <div className="px-5 py-4 border-b border-white/[0.06] text-[14px] font-semibold text-white">Histórico</div>
        {done.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-zinc-500">Nada por aqui ainda.</p>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {done.map((w) => (
              <div key={w.id} className="px-5 py-3 flex items-center justify-between gap-3 text-[13px]">
                <div className="min-w-0">
                  <div className="text-white truncate">{w.affiliateName}</div>
                  <div className="text-[11.5px] text-zinc-500">
                    {w.status === "paid" ? `Pago em ${fmtDateTime(w.paidAt)}` : `Recusado · ${w.adminNote || ""}`}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="tabular-nums text-white">{formatCents(w.amountCents)}</span>
                  {w.status === "paid" ? (
                    w.receiptUrl ? (
                      <a href={w.receiptUrl} target="_blank" rel="noreferrer" className="text-[12px] text-[#7fb0ff] hover:underline">
                        Comprovante
                      </a>
                    ) : null
                  ) : (
                    <XCircle className="w-4 h-4 text-red-300" />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </>}
    </div>
  );
}
