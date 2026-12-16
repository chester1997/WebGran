"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Bot, Check, Copy, Crosshair, Crown, Film, Link2, Loader2, Lock, Percent, Rocket, Webhook, Workflow, X, type LucideIcon } from "lucide-react";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { PLAN_NAME, planQuote, type PaidPlanId, type PlanId, type PlanPrices, type PlanView } from "@/lib/plans/plans";
import { checkPlanPixAction, chooseFreeAction, createPlanPixAction, testPlanAction } from "./actions";

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

interface Pix { id: string; pixCode: string; amountCents: number; expiresAt: string; plan: PaidPlanId }

const CARDS: { id: PlanId; icon: LucideIcon; text: string; tile: string; glow: string; edge: string }[] = [
  { id: "free", icon: Percent, text: "Comece sem mensalidade e pague só quando vender.", tile: "from-[#fafafa] to-[#8e8e97] text-[#18181b]", glow: "rgba(228,228,231,.15)", edge: "rgba(228,228,231,.5)" },
  { id: "start", icon: Rocket, text: "Valor fixo para quem já vende todo dia.", tile: "from-[#93c5fd] to-[#2f62b8] text-white", glow: "rgba(96,165,250,.24)", edge: "rgba(147,197,253,.7)" },
  { id: "pro", icon: Crown, text: "A plataforma completa para escalar suas vendas.", tile: "from-[#60a5fa] to-[#1d4ed8] text-white", glow: "rgba(59,130,246,.6)", edge: "rgba(147,197,253,1)" },
];

const FEATURES: { icon: LucideIcon; name: string; pro: boolean }[] = [
  { icon: Bot, name: "Bots e Mini App", pro: false },
  { icon: Crosshair, name: "Traqueamento", pro: true },
  { icon: Link2, name: "Links de Traqueamento", pro: true },
  { icon: Webhook, name: "Webhooks", pro: true },
  { icon: Film, name: "Biblioteca de Vídeos", pro: true },
  { icon: Workflow, name: "Meus Fluxos", pro: true },
];

export default function PlansClient({ view, feeCents, sales, isOwner, choosing = false }: { view: PlanView; feeCents: number; sales: number; isOwner: boolean; choosing?: boolean }) {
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
      if (current) return { label: "Plano atual", disabled: true };
      return view.plan === "free" ? { label: "Começar no Free" } : { label: "Ao vencer, volta para cá", disabled: true };
    }
    if (view.plan === id) return { label: "Renovar 30 dias" };
    if (id === "start" && view.plan === "pro") return { label: "Disponível ao vencer", disabled: true };
    return { label: id === "pro" && view.plan === "start" ? "Mudar para o Pro" : `Assinar ${PLAN_NAME[id]}` };
  };

  const CurrentIcon = CARDS.find((c) => c.id === view.plan)!.icon;

  return (
    <div className={`mx-auto w-full max-w-[1180px] pb-12 ${choosing ? "pt-4 sm:pt-10" : ""}`}>
      {choosing ? (
        <header className="mb-8 text-center sm:mb-12">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-webgran-icon.png" alt="WebGran" className="mx-auto h-11 w-11 rounded-[8px]" />
          <h1 className="mt-5 text-balance bg-gradient-to-b from-white to-zinc-400 bg-clip-text text-[30px] font-semibold leading-tight tracking-tight text-transparent sm:text-[42px]">Escolha seu plano</h1>
          <p className="mx-auto mt-3 max-w-[440px] text-balance text-[14.5px] leading-relaxed text-zinc-400">Pague só quando vender ou assine um valor fixo por mês. Dá para mudar depois.</p>
        </header>
      ) : (
        <SellerPageHeader title="Assinatura" subtitle="Pague só quando vender ou assine um valor fixo por mês." />
      )}

      {!view.ready && <Notice>Rode a migration <b>0051_seller_plans.sql</b> no Neon para ativar a assinatura.</Notice>}
      {error && <Notice>{error}</Notice>}
      {!choosing && view.expired && <Notice>Seu plano {PLAN_NAME[view.expired]} venceu e a conta voltou para o Free. Renove para parar de pagar taxa por venda.</Notice>}

      {!choosing && view.ready && (
        <section aria-label="Seu plano" className="mb-5 grid gap-px overflow-hidden rounded-[10px] border border-white/[0.08] bg-white/[0.07] grid-cols-2 sm:grid-cols-3">
          <div className="col-span-2 flex items-center gap-3.5 bg-[#121316] sm:col-span-1 px-5 py-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] border border-[#3b82f6]/30 bg-[#3b82f6]/12 text-[#93c5fd]"><CurrentIcon className="h-5 w-5" /></span>
            <div><p className="text-[12.5px] text-zinc-500">Seu plano</p><p className="text-[16px] font-semibold text-white">{PLAN_NAME[view.plan]}</p></div>
          </div>
          <div className="bg-[#121316] px-5 py-4">
            <p className="text-[12.5px] text-zinc-500">{view.until ? "Vale até" : "Taxa por venda"}</p>
            <p className="text-[16px] font-semibold tabular-nums text-white">{view.until ? day(view.until) : brl(feeCents)}</p>
          </div>
          <div className="bg-[#121316] px-5 py-4">
            <p className="text-[12.5px] text-zinc-500">Vendas em 30 dias</p>
            <p className="text-[16px] font-semibold tabular-nums text-white">
              {sales.toLocaleString("pt-BR")}
              {view.plan === "free" && sales > 0 && <span className="block text-[13px] sm:ml-2 sm:inline-block font-normal text-zinc-500">cerca de {brl(sales * feeCents)} em taxas</span>}
            </p>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-5">
        {CARDS.map((c) => {
          const pro = c.id === "pro";
          const current = !choosing && !view.mustChoose && view.plan === c.id;
          const b = button(c.id);
          const loading = busy && busyPlan === c.id;
          const Icon = c.icon;
          const quote = planQuote(c.id, view, view.prices);
          const off = quote.referralCents + quote.creditCents;
          return (
            <section
              key={c.id}
              aria-label={`Plano ${PLAN_NAME[c.id]}`}
              className={`relative isolate flex flex-col overflow-hidden rounded-[12px] border px-6 pb-7 pt-6 sm:px-7 ${pro ? "order-first border-[#3b82f6]/45 bg-[#0f131c] lg:order-none" : "border-white/[0.08] bg-[#121215]"}`}
            >
              {/* Luz no topo, pontinhos e o ícone grande cortado no canto */}
              <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                <div className="absolute inset-x-0 top-0 h-[260px]" style={{ background: `radial-gradient(85% 100% at 40% 0%, ${c.glow}, transparent 75%)` }} />
                <div
                  className="absolute left-0 top-0 h-[170px] w-[240px] opacity-60"
                  style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.28) .8px, transparent 1px)", backgroundSize: "7px 7px", maskImage: "radial-gradient(closest-side, #000, transparent)", WebkitMaskImage: "radial-gradient(closest-side, #000, transparent)" }}
                />
                <div className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${c.edge} 40%, transparent)` }} />
                <Icon className="absolute -right-9 -top-7 h-[190px] w-[190px] -rotate-12 text-white" strokeWidth={0.25} style={{ opacity: pro ? 0.34 : 0.2, maskImage: "linear-gradient(200deg, #000 30%, transparent 85%)", WebkitMaskImage: "linear-gradient(200deg, #000 30%, transparent 85%)" }} />
              </div>

              <div className="flex items-start justify-between">
                <span className={`grid h-11 w-11 place-items-center rounded-[9px] bg-gradient-to-br shadow-[0_10px_24px_-8px_rgba(0,0,0,.9),inset_0_1px_0_rgba(255,255,255,.5)] ${c.tile}`}><Icon className="h-5 w-5" /></span>
                {(current || pro) && (
                  <span className={`rounded-[6px] px-2.5 py-1 text-[12px] font-semibold ${current ? "bg-white text-[#0f131c]" : "border border-white/[0.16] bg-[#0f1b33] text-white"}`}>{current ? "Seu plano" : "Mais completo"}</span>
                )}
              </div>

              <h2 className="mt-6 text-[20px] font-semibold tracking-tight text-white">{PLAN_NAME[c.id]}</h2>
              <p className="mt-1 text-pretty text-[14px] leading-relaxed text-zinc-400 lg:min-h-[46px]">{c.text}</p>

              <p className="mt-5 flex items-baseline gap-1.5">
                <span className="text-[44px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-white">R$ {(quote.totalCents / 100).toLocaleString("pt-BR")}</span>
                {off > 0 && <s className="text-[16px] tabular-nums text-zinc-500">{(view.prices[c.id] / 100).toLocaleString("pt-BR")}</s>}
                <span className="text-[14px] text-zinc-500">{off > 0 ? "neste mês" : "/mês"}</span>
              </p>
              <p className={`mt-3 text-[13.5px] ${c.id === "free" ? "text-zinc-300" : "font-medium text-[#93c5fd]"}`}>{c.id === "free" ? `+ ${brl(feeCents)} por venda` : "Sem taxa por venda"}</p>
              {off > 0 && <p className="mt-1 text-[13.5px] text-zinc-300">{brl(off)} de desconto {quote.creditCents ? "por indicar" : "por ter sido indicado"}</p>}
              {c.id === "free" && view.referralCents + view.creditCents > 0 && <p aria-hidden className="mt-1 hidden text-[13.5px] lg:block">&nbsp;</p>}

              <button
                type="button"
                disabled={busy || b.disabled || !view.ready}
                onClick={() => choose(c.id)}
                className={`mt-6 flex h-12 items-center justify-center gap-2 rounded-[7px] text-[14.5px] font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-[#93c5fd] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121215] disabled:cursor-default ${
                  b.disabled
                    ? "border border-white/[0.07] bg-transparent text-zinc-500"
                    : pro
                      ? "bg-gradient-to-b from-[#5b9bff] to-[#2563eb] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_10px_24px_-10px_rgba(37,99,235,.9)] hover:brightness-110 disabled:opacity-60"
                      : "border border-white/[0.09] bg-gradient-to-b from-[#303036] to-[#25252a] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.08)] hover:brightness-125 disabled:opacity-60"
                }`}
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {b.label}
              </button>

              <ul className="mt-7 space-y-1 border-t border-white/[0.07] pt-5 text-[14px]">
                {FEATURES.map((f) => {
                  const off = f.pro && c.id === "start";
                  const F = f.icon;
                  return (
                    <li key={f.name} className={`flex h-9 items-center gap-3 ${off ? "text-zinc-500" : "text-zinc-100"}`}>
                      <F className={`h-[17px] w-[17px] shrink-0 ${off ? "text-zinc-600" : "text-zinc-400"}`} strokeWidth={1.7} />
                      <span className="mr-auto">{f.name}</span>
                      {off ? <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-600" aria-label="Não incluso" /> : <Check className="h-4 w-4 shrink-0 text-[#60a5fa]" strokeWidth={2.5} aria-label="Incluso" />}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <Simulator prices={view.prices} feeCents={feeCents} sales={sales} />

      {!choosing && view.payments.length > 0 && (
        <section className="mt-5 rounded-[10px] border border-white/[0.08] bg-[#121316]">
          <h2 className="border-b border-white/[0.06] px-6 py-4 text-[15px] font-semibold text-white">Pagamentos</h2>
          <ul className="divide-y divide-white/[0.05]">
            {view.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-4 px-6 py-3.5 text-[14px]">
                <span className="w-14 text-white">{PLAN_NAME[p.plan]}</span>
                <span className="tabular-nums text-zinc-500">{day(p.paidAt)}</span>
                <span className="ml-auto tabular-nums text-zinc-200">{brl(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isOwner && view.ready && !choosing && (
        <div className="mt-5 flex flex-wrap items-center gap-2 px-1">
          <p className="mr-auto text-[13px] text-zinc-500">Teste sem pagar (só a sua conta vê isto)</p>
          {CARDS.map((c) => (
            <button key={c.id} type="button" disabled={busy || view.plan === c.id} onClick={() => test(c.id)} className="h-9 rounded-[6px] border border-white/[0.1] px-3.5 text-[13px] text-zinc-300 hover:bg-white/[0.06] disabled:opacity-40">
              {PLAN_NAME[c.id]}
            </button>
          ))}
        </div>
      )}

      {pix && <PixModal pix={pix} onClose={() => setPix(null)} onPaid={done} />}
    </div>
  );
}

const MAX_SALES = 1500;

/** Quanto cada plano custa para a quantidade de vendas escolhida. */
function Simulator({ prices, feeCents, sales }: { prices: PlanPrices; feeCents: number; sales: number }) {
  const [n, setN] = useState(() => Math.min(MAX_SALES, Math.round((sales || 300) / 10) * 10));
  const cost: Record<PlanId, number> = { free: n * feeCents, start: prices.start, pro: prices.pro };
  const max = Math.max(...Object.values(cost));
  const full: PlanId = cost.pro < cost.free ? "pro" : "free";

  return (
    <section aria-labelledby="sim" className="mt-5 grid gap-x-12 gap-y-7 rounded-[12px] border border-white/[0.08] bg-[#121316] px-6 py-7 sm:px-7 lg:grid-cols-[1fr_1.25fr]">
      <div>
        <h2 id="sim" className="text-[17px] font-semibold text-white">Qual sai mais barato para você?</h2>
        <label htmlFor="sim-n" className="mt-5 flex items-baseline justify-between text-[14px] text-zinc-400">
          Vendas por mês
          <output htmlFor="sim-n" className="text-[26px] font-semibold tabular-nums tracking-tight text-white">{n.toLocaleString("pt-BR")}</output>
        </label>
        <input id="sim-n" type="range" min={0} max={MAX_SALES} step={10} value={n} onChange={(e) => setN(Number(e.target.value))} style={{ background: `linear-gradient(90deg, #3b82f6 ${Math.round((n / MAX_SALES) * 100)}%, rgba(255,255,255,.1) 0)` }}
          className="mt-4 h-1.5 w-full cursor-pointer appearance-none rounded-[3px] accent-[#3b82f6] outline-offset-8"
        />
        <p aria-live="polite" className="mt-4 text-pretty text-[14px] leading-relaxed text-zinc-400">
          {full === "pro" && cost.pro <= cost.start ? (
            <>O <b className="font-semibold text-white">Pro</b> é o mais barato e já vem com tudo liberado.</>
          ) : cost.start < cost.free && full === "free" ? (
            <>O <b className="font-semibold text-white">Start</b> é o mais barato. Com tudo liberado, o <b className="font-semibold text-white">Free</b> {cost.free < cost.pro ? "ainda custa menos que o Pro" : "e o Pro custam o mesmo"}.</>
          ) : full === "pro" ? (
            <>O <b className="font-semibold text-white">Start</b> é o mais barato. Para ter tudo liberado, o <b className="font-semibold text-white">Pro</b> custa <b className="font-semibold text-white">{brl(cost.free - cost.pro)}</b> a menos que o Free por mês.</>
          ) : (
            <>Com essa quantidade, o <b className="font-semibold text-white">Free</b> é o mais barato e já vem com tudo liberado.</>
          )}
        </p>
      </div>
      <ul className="flex flex-col justify-center gap-5">
        {CARDS.map(({ id }) => (
          <li key={id}>
            <div className="mb-2 flex items-baseline justify-between text-[14px]">
              <span className="text-zinc-300">{PLAN_NAME[id]}</span>
              <span className="tabular-nums text-white">{brl(cost[id])}<span className="text-zinc-500">/mês</span></span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-[3px] bg-white/[0.05]">
              <div className={`h-full rounded-[3px] transition-[width] duration-200 motion-reduce:transition-none ${cost[id] === Math.min(...Object.values(cost)) ? "bg-[#3b82f6]" : "bg-zinc-600"}`} style={{ width: `${max ? (cost[id] / max) * 100 : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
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
