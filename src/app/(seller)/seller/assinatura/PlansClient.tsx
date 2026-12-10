"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Crown, Loader2, Lock, Percent, Rocket, X, type LucideIcon } from "lucide-react";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { LOCKED_ON_START, PLAN_NAME, PLAN_PRICE_CENTS, type PaidPlanId, type PlanId, type PlanView } from "@/lib/plans/plans";
import { checkPlanPixAction, chooseFreeAction, createPlanPixAction, testPlanAction } from "./actions";

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

interface Pix { id: string; pixCode: string; amountCents: number; expiresAt: string; plan: PaidPlanId }

const CARDS: { id: PlanId; icon: LucideIcon; text: string; tile: string; glow: string; edge: string; divider: string; items: string[] }[] = [
  {
    id: "free",
    icon: Percent,
    text: "Sem mensalidade. Você só paga quando vende.",
    tile: "from-[#f4f4f5] to-[#8b8b93] text-[#18181b]",
    glow: "rgba(212,212,216,.20)",
    edge: "rgba(228,228,231,.55)",
    divider: "Tudo liberado",
    items: ["Bots e Mini App", ...LOCKED_ON_START],
  },
  {
    id: "start",
    icon: Rocket,
    text: "Valor fixo por mês e nenhuma taxa por venda.",
    tile: "from-[#7dd3fc] to-[#0369a1] text-white",
    glow: "rgba(56,189,248,.26)",
    edge: "rgba(56,189,248,.65)",
    divider: "O que vem no Start",
    items: ["Bots e Mini App", "Vendas sem taxa"],
  },
  {
    id: "pro",
    icon: Crown,
    text: "A plataforma completa, sem taxa por venda.",
    tile: "from-[#60a5fa] to-[#1d4ed8] text-white",
    glow: "rgba(59,130,246,.50)",
    edge: "rgba(96,165,250,.95)",
    divider: "Tudo do Start, mais",
    items: LOCKED_ON_START,
  },
];

export default function PlansClient({ view, feeLabel, isOwner, choosing = false }: { view: PlanView; feeLabel: string; isOwner: boolean; choosing?: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [error, setError] = useState("");
  const [pix, setPix] = useState<Pix | null>(null);

  // Na escolha do cadastro o painel inteiro recarrega já liberado; na aba, só atualiza a tela e o menu.
  const done = () => {
    setPix(null);
    if (choosing) return window.location.assign("/seller");
    window.dispatchEvent(new Event("seller-profile-updated"));
    router.refresh();
  };

  const act = (plan: PlanId, fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setError("");
    setBusyPlan(plan);
    start(async () => {
      const r = await fn().catch(() => ({ ok: false as const, error: "Sem conexão. Tente de novo." }));
      if (!r.ok) setError(r.error);
    });
  };

  const choose = (plan: PlanId) =>
    act(plan, async () => {
      if (plan === "free") {
        const r = await chooseFreeAction();
        if (r.ok) done();
        return r;
      }
      const r = await createPlanPixAction(plan);
      if (r.ok) setPix({ ...r.pix, plan });
      return r;
    });

  const test = (plan: PlanId) =>
    act(plan, async () => {
      const r = await testPlanAction(plan);
      if (r.ok) done();
      return r;
    });

  const button = (id: PlanId): { label: string; disabled?: boolean } => {
    const current = view.plan === id && !view.mustChoose && !choosing;
    if (id === "free") {
      if (current) return { label: "Seu plano atual", disabled: true };
      return view.plan === "free" ? { label: "Começar no Free" } : { label: "Volta sozinho ao vencer", disabled: true };
    }
    if (view.plan === id) return { label: "Renovar por mais 30 dias" };
    if (id === "start" && view.plan === "pro") return { label: "Disponível ao vencer o Pro", disabled: true };
    return { label: id === "pro" && view.plan === "start" ? "Mudar para o Pro" : `Assinar ${PLAN_NAME[id]}` };
  };

  return (
    <div className={`mx-auto w-full max-w-[1120px] pb-12 ${choosing ? "pt-4 sm:pt-10" : ""}`}>
      {choosing ? (
        <header className="mb-8 text-center sm:mb-12">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-webgran-icon.png" alt="WebGran" className="mx-auto h-11 w-11 rounded-[8px]" />
          <h1 className="mt-5 bg-gradient-to-b from-white to-zinc-400 bg-clip-text text-[30px] font-semibold leading-tight tracking-tight text-transparent sm:text-[42px]">Escolha seu plano</h1>
          <p className="mx-auto mt-3 max-w-[440px] text-[14.5px] leading-relaxed text-zinc-400">Pague só quando vender ou assine um valor fixo por mês. Dá para mudar depois.</p>
        </header>
      ) : (
        <SellerPageHeader title="Assinatura" subtitle="Pague só quando vender ou assine um valor fixo por mês." />
      )}

      {!view.ready && <Notice>Rode a migration <b>0051_seller_plans.sql</b> no Neon para ativar a assinatura.</Notice>}
      {error && <Notice>{error}</Notice>}

      {!choosing && view.ready && (
        <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-[8px] border border-white/[0.08] bg-[#121316] px-5 py-4">
          <p className="mr-auto text-[14px] text-zinc-400">
            Seu plano: <b className="font-semibold text-white">{PLAN_NAME[view.plan]}</b>
            {view.plan === "free" && <span> · {feeLabel} por venda</span>}
          </p>
          {view.until && <p className="text-[13.5px] text-zinc-400">Vale até <span className="text-white">{day(view.until)}</span></p>}
          {view.expired && <p className="text-[13.5px] text-amber-300">O plano {PLAN_NAME[view.expired]} venceu. A conta voltou para o Free.</p>}
        </div>
      )}

      <div className="grid items-center gap-4 lg:grid-cols-[1fr_1fr_1.12fr] lg:gap-5">
        {CARDS.map((c) => {
          const pro = c.id === "pro";
          const b = button(c.id);
          const loading = busy && busyPlan === c.id;
          const Icon = c.icon;
          return (
            <section
              key={c.id}
              aria-label={`Plano ${PLAN_NAME[c.id]}`}
              className={`relative isolate flex flex-col overflow-hidden rounded-[10px] border bg-[#121215] px-6 ${pro ? "order-first border-white/[0.12] py-8 shadow-[0_30px_80px_-30px_rgba(37,99,235,.55)] lg:order-none lg:min-h-[680px]" : "border-white/[0.08] py-7 lg:min-h-[630px]"}`}
            >
              <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                <div className="absolute inset-x-0 top-0 h-[230px]" style={{ background: `radial-gradient(90% 100% at 45% 0%, ${c.glow}, transparent 72%)` }} />
                <div className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${c.edge} 45%, transparent)` }} />
                <svg viewBox="0 0 120 120" className="absolute -right-5 -top-4 w-[150px] opacity-70" fill="none">
                  <circle cx="60" cy="60" r="58" stroke="rgba(255,255,255,.10)" />
                  <path d="M60 2a58 58 0 0 1 0 116Z" fill="rgba(255,255,255,.035)" />
                  <path d="M60 2v116" stroke="rgba(255,255,255,.08)" />
                </svg>
              </div>

              <div className="flex items-start justify-between">
                <span className={`grid h-10 w-10 place-items-center rounded-[8px] bg-gradient-to-br shadow-[0_8px_20px_-6px_rgba(0,0,0,.8),inset_0_1px_0_rgba(255,255,255,.5)] ${c.tile}`}><Icon className="h-5 w-5" /></span>
                {pro && <span className="rounded-[6px] border border-white/[0.14] bg-black/40 px-2.5 py-1 text-[11.5px] font-semibold text-white">Mais completo</span>}
              </div>

              <h2 className={`mt-5 font-semibold text-white ${pro ? "text-[22px]" : "text-[18px]"}`}>{PLAN_NAME[c.id]}</h2>
              <p className="mt-1.5 min-h-[40px] text-[13.5px] leading-relaxed text-zinc-400">{c.text}</p>

              <p className="mt-5 flex items-baseline gap-1.5">
                <span className={`font-semibold tracking-tight text-white ${pro ? "text-[42px]" : "text-[34px]"}`}>R$ {PLAN_PRICE_CENTS[c.id] / 100}</span>
                <span className="text-[14px] text-zinc-500">/mês</span>
              </p>
              <p className="mt-1 text-[13px] text-zinc-300">{c.id === "free" ? `+ ${feeLabel} por venda` : "Sem taxa por venda"}</p>

              <button
                type="button"
                disabled={busy || b.disabled || !view.ready}
                onClick={() => choose(c.id)}
                className={`mt-6 flex h-12 items-center justify-center gap-2 rounded-[6px] text-[14.5px] font-semibold transition-colors disabled:cursor-default ${
                  pro ? "bg-gradient-to-b from-[#4f93ff] to-[#2563eb] text-white hover:from-[#3b82f6] hover:to-[#1d4ed8] disabled:opacity-50" : "border border-white/[0.09] bg-white/[0.07] text-white hover:bg-white/[0.12] disabled:text-zinc-500 disabled:hover:bg-white/[0.07]"
                }`}
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {b.label}
              </button>

              <div className="my-6 flex items-center gap-3 text-[11.5px] font-medium text-zinc-500">
                <span className="h-px flex-1 bg-white/[0.08]" />{c.divider}<span className="h-px flex-1 bg-white/[0.08]" />
              </div>

              <ul className="space-y-3 text-[13.5px]">
                {c.items.map((t) => (
                  <li key={t} className="flex items-center gap-2.5 text-zinc-200"><Check className="h-4 w-4 shrink-0 text-[#60a5fa]" />{t}</li>
                ))}
                {c.id === "start" && LOCKED_ON_START.map((t) => (
                  <li key={t} className="flex items-center gap-2.5 text-zinc-500"><Lock className="h-3.5 w-4 shrink-0" /><span className="sr-only">Não incluso: </span>{t}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {isOwner && view.ready && !choosing && (
        <div className="mt-6 flex flex-wrap items-center gap-2 rounded-[8px] border border-dashed border-white/[0.14] px-5 py-4">
          <p className="mr-auto text-[13px] text-zinc-400">Teste sem pagar (só a sua conta vê isto)</p>
          {CARDS.map((c) => (
            <button key={c.id} type="button" disabled={busy || view.plan === c.id} onClick={() => test(c.id)} className="h-9 rounded-[6px] border border-white/[0.1] px-3.5 text-[13px] text-zinc-200 hover:bg-white/[0.06] disabled:opacity-40">
              {PLAN_NAME[c.id]}
            </button>
          ))}
        </div>
      )}

      {!choosing && view.payments.length > 0 && (
        <section className="mt-6 rounded-[8px] border border-white/[0.08] bg-[#121316]">
          <h2 className="border-b border-white/[0.06] px-5 py-4 text-[14px] font-semibold text-white">Pagamentos</h2>
          <ul className="divide-y divide-white/[0.05]">
            {view.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-4 px-5 py-3 text-[13.5px]">
                <span className="text-white">{PLAN_NAME[p.plan]}</span>
                <span className="text-zinc-500">{day(p.paidAt)}</span>
                <span className="ml-auto text-zinc-200">{brl(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pix && <PixModal pix={pix} onClose={() => setPix(null)} onPaid={done} />}
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <div role="alert" className="mb-5 rounded-[8px] border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-[13.5px] text-amber-200">{children}</div>;
}

function PixModal({ pix, onClose, onPaid }: { pix: Pix; onClose: () => void; onPaid: () => void }) {
  const [copied, setCopied] = useState(false);
  const [paid, setPaid] = useState(false);
  const [left, setLeft] = useState(() => new Date(pix.expiresAt).getTime() - Date.now());

  // Confere o pagamento a cada 5 s enquanto a janela está aberta
  useEffect(() => {
    if (paid) return;
    let alive = true;
    let running = false;
    const timer = setInterval(async () => {
      setLeft(new Date(pix.expiresAt).getTime() - Date.now());
      if (running || document.hidden) return;
      running = true;
      const r = await checkPlanPixAction(pix.id).catch(() => null);
      running = false;
      if (alive && r?.ok && r.paid) setPaid(true);
    }, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [pix, paid]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (paid ? onPaid() : onClose());
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [paid, onPaid, onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pix.pixCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };
  const expired = left <= 0;

  return createPortal(
    <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-black/75 p-4" onClick={paid ? onPaid : onClose}>
      <div role="dialog" aria-modal="true" aria-label="Pagamento do plano" onClick={(e) => e.stopPropagation()} className="relative w-full max-w-[380px] rounded-[10px] border border-white/[0.1] bg-[#121316] p-6 text-center">
        <button type="button" onClick={paid ? onPaid : onClose} aria-label="Fechar" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-[6px] text-zinc-500 hover:bg-white/[0.06] hover:text-white"><X className="h-4 w-4" /></button>
        {paid ? (
          <>
            <span className="mx-auto mt-2 grid h-14 w-14 place-items-center rounded-[10px] bg-[#3b82f6] text-white"><Check className="h-7 w-7" /></span>
            <h2 className="mt-4 text-[19px] font-semibold text-white">Plano {PLAN_NAME[pix.plan]} ativado</h2>
            <p className="mt-1.5 text-[13.5px] text-zinc-400">Pagamento confirmado. Vale por 30 dias.</p>
            <button type="button" onClick={onPaid} className="mt-6 h-11 w-full rounded-[6px] bg-[#3b82f6] text-[14px] font-semibold text-white hover:bg-[#2563eb]">Continuar</button>
          </>
        ) : (
          <>
            <h2 className="text-[17px] font-semibold text-white">Plano {PLAN_NAME[pix.plan]}</h2>
            <p className="mt-1 text-[13.5px] text-zinc-400"><b className="text-white">{brl(pix.amountCents)}</b> por 30 dias</p>
            <div className={`mx-auto mt-5 w-fit rounded-[8px] bg-white p-3 ${expired ? "opacity-15" : ""}`}><QRCodeSVG value={pix.pixCode} size={196} /></div>
            {expired ? (
              <p className="mt-4 text-[13.5px] text-amber-300">Este Pix venceu. Feche e gere outro.</p>
            ) : (
              <>
                <button type="button" onClick={copy} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-[6px] bg-[#3b82f6] text-[14px] font-semibold text-white hover:bg-[#2563eb]">
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Código copiado" : "Copiar código Pix"}
                </button>
                <p className="mt-4 flex items-center justify-center gap-2 text-[12.5px] text-zinc-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Aguardando o pagamento · vence em {Math.max(1, Math.ceil(left / 60000))} min</p>
              </>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
