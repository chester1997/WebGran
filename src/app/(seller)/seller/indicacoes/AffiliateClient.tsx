"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Gift, Loader2, Receipt, Users, Wallet, KeyRound, ArrowUpRight, Clock, XCircle, CheckCircle2 } from "lucide-react";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import type { AffiliateDashboard } from "@/lib/affiliates/affiliate-service";
import {
  AFFILIATE_MIN_WITHDRAW_CENTS,
  PIX_KEY_TYPES,
  formatCents,
  type PixKeyType,
} from "@/lib/affiliates/affiliate-shared";
import { PLANS_RELEASED } from "@/lib/plans/plans";
import { requestWithdrawalAction, savePayoutAccountAction } from "./actions";

const SURFACE = "rounded-[10px] border border-white/[0.07] bg-[#121316]";
const INPUT =
  "w-full h-10 rounded-[6px] bg-[#0b0c0f] border border-white/[0.09] px-3 text-[13.5px] text-white placeholder:text-zinc-600 outline-none focus:border-[#3b82f6]/70";
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function CopyButton({ value, label }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {}
      }}
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-[12.5px] text-zinc-200 hover:bg-white/[0.08] shrink-0"
    >
      {done ? <Check className="w-3.5 h-3.5 text-[#60a5fa]" /> : <Copy className="w-3.5 h-3.5" />}
      {done ? "Copiado" : label || "Copiar"}
    </button>
  );
}

function CardTitle({ icon: I, children, right }: { icon: typeof Gift; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
      <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
        <I className="w-4 h-4 text-[#60a5fa]" />
        {children}
      </div>
      {right}
    </div>
  );
}

function fmtDate(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
}

export default function AffiliateClient({ data }: { data: AffiliateDashboard | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [editingPix, setEditingPix] = useState(!data?.payoutAccount);
  const [pixType, setPixType] = useState<PixKeyType>(data?.payoutAccount?.pixKeyType || "cpf");
  const [pixKey, setPixKey] = useState(data?.payoutAccount?.pixKey || "");
  const [holder, setHolder] = useState(data?.payoutAccount?.holderName || "");
  const [hover, setHover] = useState<number | null>(null);

  const link = data ? `https://www.webgran.online/register?ref=${data.code}` : "";

  if (!data) {
    return (
      <div className="w-full">
        <div className={`${SURFACE} p-6 text-[13.5px] text-zinc-400`}>
          Não foi possível carregar o programa de indicação. Se a migration <code className="text-zinc-200">0048_affiliates</code> ainda não
          foi aplicada no banco, rode-a e recarregue a página.
        </div>
      </div>
    );
  }

  const progress = Math.min(100, Math.round((data.availableCents / AFFILIATE_MIN_WITHDRAW_CENTS) * 100));
  const canWithdraw = data.availableCents >= AFFILIATE_MIN_WITHDRAW_CENTS && data.pendingCents === 0 && !!data.payoutAccount;
  const maxMonth = Math.max(1, ...data.monthly.map((m) => m.earnedCents));
  const currentMonth = new Date().getMonth();

  const savePix = () =>
    start(async () => {
      setMsg(null);
      const r = await savePayoutAccountAction({ type: pixType, key: pixKey, holderName: holder });
      if (!r.ok) return setMsg({ type: "err", text: r.error });
      setEditingPix(false);
      setMsg({ type: "ok", text: "Chave PIX salva." });
      router.refresh();
    });

  const withdraw = () =>
    start(async () => {
      setMsg(null);
      const r = await requestWithdrawalAction();
      if (!r.ok) return setMsg({ type: "err", text: r.error });
      setMsg({ type: "ok", text: "Saque solicitado! Você será avisado quando o PIX for enviado." });
      router.refresh();
    });

  return (
    <div className="w-full max-w-full pb-10 space-y-4">
      <SellerPageHeader
        title="Indique e ganhe"
        subtitle={
          <>
            Ganhe <span className="text-white font-semibold">{formatCents(data.rates.commissionCents)}</span> por cada venda dos vendedores que você
            indicar. Quem entra com o seu código paga só <span className="text-white font-semibold">{formatCents(data.rates.referredFeeCents)}</span> de taxa por
            venda.
          </>
        }
      />

      {msg && (
        <div
          className={`rounded-[8px] px-4 py-2.5 text-[13px] border ${
            msg.type === "ok" ? "bg-[#3b82f6]/10 border-[#3b82f6]/30 text-[#93c5fd]" : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr_1fr] gap-4">
        {/* Código e link */}
        <div className={SURFACE}>
          <CardTitle icon={Gift}>Seu código de indicação</CardTitle>
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-12 px-5 rounded-[8px] bg-[#3b82f6]/10 border border-[#3b82f6]/30 flex items-center text-[22px] font-extrabold tracking-[0.3em] text-white">
                {data.code}
              </div>
              <CopyButton value={data.code} label="Copiar código" />
            </div>
            <div>
              <p className="text-[12.5px] text-zinc-400 mb-1.5">Ou envie seu link pessoal (o código já vem preenchido):</p>
              <div className="flex items-center gap-2 h-11 pl-3 pr-1.5 rounded-[8px] bg-[#0b0c0f] border border-white/[0.08]">
                <span className="flex-1 truncate text-[13px] text-zinc-300">{link}</span>
                <CopyButton value={link} />
              </div>
            </div>
            <p className="text-[12px] text-zinc-500">
              A comissão cai no seu saldo a cada venda aprovada do indicado. O saque fica liberado a partir de{" "}
              {formatCents(AFFILIATE_MIN_WITHDRAW_CENTS)}.
              {PLANS_RELEASED && " Quando um indicado assina o Start ou o Pro, você ganha R$ 50 de desconto no seu próximo plano e ele paga R$ 30 a menos no primeiro mês."}
            </p>
          </div>
        </div>

        {/* Saldo */}
        <div className={`${SURFACE} flex flex-col`}>
          <CardTitle icon={Wallet}>Disponível para saque</CardTitle>
          <div className="p-5 flex-1 flex flex-col">
            <div className="text-[30px] font-extrabold text-white tabular-nums leading-none">{formatCents(data.availableCents)}</div>
            <div className="mt-4">
              <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                <div className="h-full bg-[#3b82f6] rounded-full transition-all" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1.5 text-[12px] text-zinc-500">
                {data.availableCents >= AFFILIATE_MIN_WITHDRAW_CENTS
                  ? "Saque liberado"
                  : `Faltam ${formatCents(AFFILIATE_MIN_WITHDRAW_CENTS - data.availableCents)} para liberar o saque`}
              </p>
            </div>
            {data.pendingCents > 0 && (
              <p className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-amber-300">
                <Clock className="w-3.5 h-3.5" /> Saque de {formatCents(data.pendingCents)} em análise
              </p>
            )}
            <button
              type="button"
              disabled={!canWithdraw || pending}
              onClick={withdraw}
              className="mt-5 h-10 rounded-[6px] bg-[#3b82f6] hover:bg-[#2f74e6] disabled:opacity-40 disabled:hover:bg-[#3b82f6] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2"
            >
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
              Solicitar saque via PIX
            </button>
            {!data.payoutAccount && <p className="mt-2 text-[11.5px] text-zinc-500 text-center">Cadastre sua chave PIX para sacar.</p>}
          </div>
        </div>

        {/* Números */}
        <div className="grid grid-rows-2 gap-4">
          <div className={SURFACE}>
            <CardTitle icon={Users}>Cadastros realizados</CardTitle>
            <div className="px-5 py-4 flex items-baseline gap-2">
              <span className="text-[26px] font-extrabold text-white tabular-nums">{data.referrals.length}</span>
              <span className="text-[12.5px] text-zinc-500">{data.salesCount} vendas geradas</span>
            </div>
          </div>
          <div className={SURFACE}>
            <CardTitle icon={Receipt}>Total recebido</CardTitle>
            <div className="px-5 py-4 flex items-baseline gap-2">
              <span className="text-[26px] font-extrabold text-white tabular-nums">{formatCents(data.paidCents)}</span>
              <span className="text-[12.5px] text-zinc-500">de {formatCents(data.earnedCents)} ganhos</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.6fr] gap-4">
        {/* Chave PIX */}
        <div className={SURFACE}>
          <CardTitle
            icon={KeyRound}
            right={
              data.payoutAccount && !editingPix ? (
                <button type="button" onClick={() => setEditingPix(true)} className="text-[12.5px] text-[#7fb0ff] hover:underline">
                  Alterar
                </button>
              ) : null
            }
          >
            Conta para saque (PIX)
          </CardTitle>
          <div className="p-5">
            {data.payoutAccount && !editingPix ? (
              <div className="space-y-2 text-[13.5px]">
                <div className="flex justify-between gap-3">
                  <span className="text-zinc-500">Tipo</span>
                  <span className="text-white">{PIX_KEY_TYPES.find((t) => t.id === data.payoutAccount!.pixKeyType)?.label}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-zinc-500">Chave</span>
                  <span className="text-white truncate">{data.payoutAccount.pixKey}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-zinc-500">Titular</span>
                  <span className="text-white truncate">{data.payoutAccount.holderName}</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {PIX_KEY_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPixType(t.id)}
                      className={`h-8 px-3 rounded-[6px] text-[12.5px] border ${
                        pixType === t.id ? "bg-[#3b82f6]/15 border-[#3b82f6]/50 text-white" : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <input className={INPUT} placeholder="Sua chave PIX" value={pixKey} onChange={(e) => setPixKey(e.target.value)} maxLength={120} />
                <input className={INPUT} placeholder="Nome completo do titular" value={holder} onChange={(e) => setHolder(e.target.value)} maxLength={80} />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={savePix}
                    className="h-10 px-4 rounded-[6px] bg-[#3b82f6] hover:bg-[#2f74e6] disabled:opacity-50 text-white text-[13.5px] font-semibold inline-flex items-center gap-2"
                  >
                    {pending && <Loader2 className="w-4 h-4 animate-spin" />}
                    Salvar chave PIX
                  </button>
                  {data.payoutAccount && (
                    <button type="button" onClick={() => setEditingPix(false)} className="h-10 px-4 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-zinc-300 text-[13.5px]">
                      Cancelar
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Ganhos por mês */}
        <div className={SURFACE}>
          <CardTitle icon={Wallet} right={<span className="text-[12px] text-zinc-500">{new Date().getFullYear()}</span>}>
            Ganhos por mês
          </CardTitle>
          <div className="px-5 pt-5 pb-4">
            <div className="relative h-[160px] flex items-end gap-1.5 sm:gap-2.5 border-b border-white/[0.08]">
              {data.monthly.map((m, i) => {
                const h = m.earnedCents > 0 ? Math.max(4, Math.round((m.earnedCents / maxMonth) * 150)) : 0;
                return (
                  <div
                    key={m.month}
                    className="relative flex-1 h-full flex items-end justify-center"
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                  >
                    {hover === i && (
                      <div className="absolute bottom-full mb-1 z-10 whitespace-nowrap rounded-[6px] bg-[#1c1e23] border border-white/[0.1] px-2.5 py-1.5 text-[11.5px] text-zinc-200 shadow-lg">
                        <div className="font-semibold text-white">{MONTHS[i]}</div>
                        <div>Ganhos: {formatCents(m.earnedCents)}</div>
                        <div className="text-zinc-400">Sacado: {formatCents(m.paidCents)}</div>
                      </div>
                    )}
                    <div
                      className={`w-full max-w-[44px] rounded-t-[4px] ${i === currentMonth ? "bg-[#3b82f6]" : "bg-[#3b82f6]/45"} ${hover === i ? "brightness-125" : ""}`}
                      style={{ height: h }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex gap-1.5 sm:gap-2.5 mt-1.5">
              {MONTHS.map((m) => (
                <span key={m} className="flex-1 text-center text-[10.5px] text-zinc-500">
                  {m}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Indicados */}
        <div className={SURFACE}>
          <CardTitle icon={Users}>Seus indicados</CardTitle>
          {data.referrals.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-zinc-500">Nenhum cadastro com o seu código ainda.</p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {data.referrals.map((r, i) => (
                <div key={i} className="px-5 py-3 flex items-center justify-between gap-3 text-[13px]">
                  <div className="min-w-0">
                    <div className="text-white truncate">{r.name}</div>
                    <div className="text-[11.5px] text-zinc-500">Desde {fmtDate(r.joinedAt)}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-white tabular-nums">{formatCents(r.earnedCents)}</div>
                    <div className="text-[11.5px] text-zinc-500">{r.salesCount} vendas</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Saques */}
        <div className={SURFACE}>
          <CardTitle icon={Receipt}>Histórico de saques</CardTitle>
          {data.withdrawals.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-zinc-500">Nenhum saque solicitado ainda.</p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {data.withdrawals.map((w) => (
                <div key={w.id} className="px-5 py-3 flex items-center justify-between gap-3 text-[13px]">
                  <div className="min-w-0">
                    <div className="text-white tabular-nums">{formatCents(w.amountCents)}</div>
                    <div className="text-[11.5px] text-zinc-500">
                      Pedido em {fmtDate(w.requestedAt)}
                      {w.paidAt ? ` · Pago em ${fmtDate(w.paidAt)}` : ""}
                    </div>
                    {w.status === "rejected" && w.adminNote && <div className="text-[11.5px] text-red-300 mt-0.5">{w.adminNote}</div>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {w.status === "paid" && w.receiptUrl && (
                      <a
                        href={w.receiptUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="h-8 px-3 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-[12px] text-zinc-200 hover:bg-white/[0.08] inline-flex items-center"
                      >
                        Comprovante
                      </a>
                    )}
                    {w.status === "pending" && (
                      <span className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] bg-amber-500/10 border border-amber-500/25 text-[11.5px] text-amber-300">
                        <Clock className="w-3 h-3" /> Em análise
                      </span>
                    )}
                    {w.status === "paid" && (
                      <span className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] bg-[#3b82f6]/10 border border-[#3b82f6]/30 text-[11.5px] text-[#93c5fd]">
                        <CheckCircle2 className="w-3 h-3" /> Pago
                      </span>
                    )}
                    {w.status === "rejected" && (
                      <span className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] bg-red-500/10 border border-red-500/25 text-[11.5px] text-red-300">
                        <XCircle className="w-3 h-3" /> Recusado
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
