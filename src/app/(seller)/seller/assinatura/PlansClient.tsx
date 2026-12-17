"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { BellRing, Bot, Check, Copy, Crosshair, Crown, Film, Gem, Gift, Globe, Link2, Loader2, Lock, MessageCircleReply, Palette, Percent, Repeat2, Rocket, Smartphone, TicketPercent, Webhook, Workflow, X, type LucideIcon } from "lucide-react";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { brl, couponText, PLAN_FEATURES, periodLabel, planQuote, planRate, type Coupon, type Plan, type PlanFeature, type PlanId, type PlanView } from "@/lib/plans/plans";
import { applyCouponAction, checkPlanPixAction, chooseFreeAction, createPlanPixAction, testPlanAction } from "./actions";

const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

interface Pix { id: string; pixCode: string; amountCents: number; days: number; expiresAt: string; planName: string }

interface Look { icon: LucideIcon; tile: string; glow: string; edge: string }
const LOOKS: Record<"free" | "basic" | "best", Look> = {
  free: { icon: Percent, tile: "from-[#fafafa] to-[#8e8e97] text-[#18181b]", glow: "rgba(228,228,231,.15)", edge: "rgba(228,228,231,.5)" },
  basic: { icon: Rocket, tile: "from-[#93c5fd] to-[#2f62b8] text-white", glow: "rgba(96,165,250,.24)", edge: "rgba(147,197,253,.7)" },
  best: { icon: Crown, tile: "from-[#60a5fa] to-[#1d4ed8] text-white", glow: "rgba(59,130,246,.6)", edge: "rgba(147,197,253,1)" },
};

const FREE_PLAN: Omit<Plan, "features"> = { id: "free", name: "Free", description: "Comece sem mensalidade e pague só quando vender.", priceCents: 0, days: 30, active: true };

const ICONS: Record<PlanFeature, LucideIcon> = {
  bots: Bot, videos: Film, flows: Workflow, repost: Repeat2, webstore: Globe, recovery: MessageCircleReply, tracking: Crosshair, links: Link2,
  webhooks: Webhook, affiliates: Gift, themes: Palette, personalization: Smartphone, notifications: BellRing,
};

export default function PlansClient({ view, feeCents, sales, isOwner, choosing = false }: { view: PlanView; feeCents: number; sales: number; isOwner: boolean; choosing?: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [error, setError] = useState("");
  const [pix, setPix] = useState<Pix | null>(null);
  const [typed, setTyped] = useState<Coupon | null>(null);
  const coupon = typed ?? view.coupon;

  const free: Plan = { ...FREE_PLAN, features: view.freeFeatures };
  const plans = [free, ...view.plans];
  // Recurso que nenhum plano libera ainda (Repost em teste) não aparece
  const shown = PLAN_FEATURES.filter((f) => plans.some((p) => p.features.includes(f.key)));
  // Destaque: o que libera mais recursos; no empate, o mais caro (view.plans vem do mais barato ao mais caro)
  const best = view.plans.reduce<Plan | null>((a, p) => (!a || p.features.length >= a.features.length ? p : a), null);
  const look = (id: PlanId): Look => (id === "free" ? LOOKS.free : id === best?.id ? LOOKS.best : id === "start" || id === view.plans[0]?.id ? LOOKS.basic : { ...LOOKS.basic, icon: Gem });

  // Na escolha do cadastro o painel inteiro recarrega já liberado; na aba, só atualiza a tela e o menu.
  const done = () => {
    setPix(null);
    setTyped(null);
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

  const choose = ({ id, name }: Plan) =>
    act(id, async () => {
      if (id === "free") {
        const r = await chooseFreeAction();
        if (r.ok) done();
        return r;
      }
      const r = await createPlanPixAction(id, typed?.code ?? null);
      if (r.ok) setPix({ ...r.pix, planName: name });
      return r;
    });

  const test = (plan: PlanId) =>
    act(plan, async () => {
      const r = await testPlanAction(plan);
      if (r.ok) done();
      return r;
    });

  const button = ({ id, name, days, ...p }: Plan): { label: string; disabled?: boolean } => {
    const current = view.plan === id && !view.mustChoose && !view.expired && !choosing;
    if (id === "free") {
      if (current) return { label: "Plano atual", disabled: true };
      if (view.expired) return { label: "Mudar para o Free" };
      return view.plan === "free" ? { label: "Começar no Free" } : { label: "Disponível ao vencer", disabled: true };
    }
    if (view.plan === id || view.expired === name) return { label: `Renovar ${days} dias` };
    if (planRate({ days, ...p }) < view.rate) return { label: "Disponível ao vencer", disabled: true };
    return { label: view.plan !== "free" ? `Mudar para o ${name}` : `Assinar ${name}` };
  };

  const CurrentIcon = look(view.plan).icon;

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

      {!view.ready && <Notice>Não foi possível carregar os planos agora. Atualize a página em instantes.</Notice>}
      {error && <Notice>{error}</Notice>}
      {!choosing && view.expired && <Notice>Seu plano {view.expired} venceu. O painel está bloqueado e as vendas estão pausadas até você renovar, assinar outro plano ou mudar para o Free.</Notice>}

      {!choosing && view.ready && (
        <section aria-label="Seu plano" className="mb-5 grid gap-px overflow-hidden rounded-[10px] border border-white/[0.08] bg-white/[0.07] grid-cols-2 sm:grid-cols-3">
          <div className="col-span-2 flex items-center gap-3.5 bg-[#121316] sm:col-span-1 px-5 py-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] border border-[#3b82f6]/30 bg-[#3b82f6]/12 text-[#93c5fd]"><CurrentIcon className="h-5 w-5" /></span>
            <div><p className="text-[12.5px] text-zinc-500">Seu plano</p><p className="text-[16px] font-semibold text-white">{view.expired ? `${view.expired} (vencido)` : view.planName}</p></div>
          </div>
          <div className="bg-[#121316] px-5 py-4">
            <p className="text-[12.5px] text-zinc-500">{view.expired ? "Vendas" : view.until ? "Vale até" : "Taxa por venda"}</p>
            <p className="text-[16px] font-semibold tabular-nums text-white">{view.expired ? "Pausadas" : view.until ? day(view.until) : brl(feeCents)}</p>
          </div>
          <div className="bg-[#121316] px-5 py-4">
            <p className="text-[12.5px] text-zinc-500">Vendas em 30 dias</p>
            <p className="text-[16px] font-semibold tabular-nums text-white">
              {sales.toLocaleString("pt-BR")}
              {view.plan === "free" && !view.expired && sales > 0 && <span className="block text-[13px] sm:ml-2 sm:inline-block font-normal text-zinc-500">cerca de {brl(sales * feeCents)} em taxas</span>}
            </p>
          </div>
        </section>
      )}

      {view.ready && view.plans.length > 0 && (
        <CouponBar key={coupon?.code ?? ""} coupon={coupon} plans={view.plans} used={view.plans.some((p) => planQuote(p, view, coupon).couponCents > 0)} onApply={setTyped} onRemove={typed ? () => setTyped(null) : null} centered={choosing} />
      )}

      <div className={`grid gap-4 lg:gap-5 ${plans.length === 2 ? "lg:grid-cols-2" : plans.length === 4 ? "sm:grid-cols-2" : "lg:grid-cols-3"}`}>
        {plans.map((c) => {
          const pro = c.id === best?.id && best.features.length >= free.features.length;
          const l = look(c.id);
          const current = !choosing && !view.mustChoose && !view.expired && view.plan === c.id;
          const b = button(c);
          const loading = busy && busyPlan === c.id;
          const Icon = l.icon;
          const quote = c.id === "free" ? { totalCents: 0, referralCents: 0, creditCents: 0, couponCents: 0 } : planQuote(c, view, coupon);
          const off = quote.referralCents + quote.creditCents + quote.couponCents;
          return (
            <section
              key={c.id}
              aria-label={`Plano ${c.name}`}
              className={`relative isolate flex flex-col overflow-hidden rounded-[12px] border px-6 pb-7 pt-6 sm:px-7 ${pro ? "order-first border-[#3b82f6]/45 bg-[#0f131c] lg:order-none" : "border-white/[0.08] bg-[#121215]"}`}
            >
              {/* Luz no topo, pontinhos e o ícone grande cortado no canto */}
              <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                <div className="absolute inset-x-0 top-0 h-[260px]" style={{ background: `radial-gradient(85% 100% at 40% 0%, ${l.glow}, transparent 75%)` }} />
                <div
                  className="absolute left-0 top-0 h-[170px] w-[240px] opacity-60"
                  style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.28) .8px, transparent 1px)", backgroundSize: "7px 7px", maskImage: "radial-gradient(closest-side, #000, transparent)", WebkitMaskImage: "radial-gradient(closest-side, #000, transparent)" }}
                />
                <div className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${l.edge} 40%, transparent)` }} />
                <Icon className="absolute -right-9 -top-7 h-[190px] w-[190px] -rotate-12 text-white" strokeWidth={0.25} style={{ opacity: pro ? 0.34 : 0.2, maskImage: "linear-gradient(200deg, #000 30%, transparent 85%)", WebkitMaskImage: "linear-gradient(200deg, #000 30%, transparent 85%)" }} />
              </div>

              <div className="flex items-start justify-between">
                <span className={`grid h-11 w-11 place-items-center rounded-[9px] bg-gradient-to-br shadow-[0_10px_24px_-8px_rgba(0,0,0,.9),inset_0_1px_0_rgba(255,255,255,.5)] ${l.tile}`}><Icon className="h-5 w-5" /></span>
                {(current || pro) && (
                  <span className={`rounded-[6px] px-2.5 py-1 text-[12px] font-semibold ${current ? "bg-white text-[#0f131c]" : "border border-white/[0.16] bg-[#0f1b33] text-white"}`}>{current ? "Seu plano" : "Mais completo"}</span>
                )}
              </div>

              <h2 className="mt-6 text-[20px] font-semibold tracking-tight text-white">{c.name}</h2>
              <p className="mt-1 text-pretty text-[14px] leading-relaxed text-zinc-400 lg:min-h-[46px]">{c.description}</p>

              <p className="mt-5 flex items-baseline gap-1.5">
                <span className="text-[44px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-white">R$ {short(quote.totalCents)}</span>
                {off > 0 && <s className="text-[16px] tabular-nums text-zinc-500">{short(c.priceCents)}</s>}
                <span className="text-[14px] text-zinc-500">{off > 0 ? (c.days === 30 ? "neste mês" : `por ${c.days} dias`) : periodLabel(c.days)}</span>
              </p>
              <p className={`mt-3 text-[13.5px] ${c.id === "free" ? "text-zinc-300" : "font-medium text-[#93c5fd]"}`}>{c.id === "free" ? `+ ${brl(feeCents)} por venda` : "Sem taxa por venda"}</p>
              {off > 0 && <p className="mt-1 text-[13.5px] text-zinc-300">{brl(off)} de desconto {quote.couponCents ? "com o cupom" : quote.creditCents ? "por indicar" : "por ter sido indicado"}</p>}
              {c.id === "free" && (view.referralCents + view.creditCents > 0 || coupon) && <p aria-hidden className="mt-1 hidden text-[13.5px] lg:block">&nbsp;</p>}

              <button
                type="button"
                disabled={busy || b.disabled || !view.ready}
                onClick={() => choose(c)}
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
                {shown.map((f) => {
                  const off = !c.features.includes(f.key);
                  const F = ICONS[f.key];
                  return (
                    <li key={f.key} className={`flex h-9 items-center gap-3 ${off ? "text-zinc-500" : "text-zinc-100"}`}>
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

      <Simulator plans={plans} feeCents={feeCents} sales={sales} />

      {!choosing && view.payments.length > 0 && (
        <section className="mt-5 rounded-[10px] border border-white/[0.08] bg-[#121316]">
          <h2 className="border-b border-white/[0.06] px-6 py-4 text-[15px] font-semibold text-white">Pagamentos</h2>
          <ul className="divide-y divide-white/[0.05]">
            {view.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-4 px-6 py-3.5 text-[14px]">
                <span className="min-w-14 text-white">{p.planName}</span>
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
          {plans.map((c) => (
            <button key={c.id} type="button" disabled={busy || view.plan === c.id} onClick={() => test(c.id)} className="h-9 rounded-[6px] border border-white/[0.1] px-3.5 text-[13px] text-zinc-300 hover:bg-white/[0.06] disabled:opacity-40">
              {c.name}
            </button>
          ))}
        </div>
      )}

      {pix && <PixModal pix={pix} onClose={() => setPix(null)} onPaid={done} />}
    </div>
  );
}

const MAX_SALES = 1500;

/** "250" ou "249,90" */
const short = (cents: number) => (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: cents % 100 ? 2 : 0 });

/** Quanto cada plano custa por mês (30 dias) para a quantidade de vendas escolhida. */
function Simulator({ plans, feeCents, sales }: { plans: Plan[]; feeCents: number; sales: number }) {
  const [n, setN] = useState(() => Math.min(MAX_SALES, Math.round((sales || 300) / 10) * 10));
  const cost = (p: Plan) => (p.id === "free" ? n * feeCents : Math.round(planRate(p) * 30));
  const cheapest = (list: Plan[]) => list.reduce((a, p) => (cost(p) < cost(a) ? p : a));
  const max = Math.max(...plans.map(cost));
  const low = cheapest(plans);
  // Custa o mesmo e tem mais recursos: ganha o mais completo
  const most = Math.max(...plans.map((p) => p.features.length));
  const full = cheapest(plans.filter((p) => p.features.length === most));
  const all = cost(full) <= cost(low);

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
          {all ? (
            <>O <b className="font-semibold text-white">{full.name}</b> é o mais barato e também o mais completo.</>
          ) : (
            <>O <b className="font-semibold text-white">{low.name}</b> é o mais barato. Para ter mais recursos, o <b className="font-semibold text-white">{full.name}</b> custa <b className="font-semibold text-white">{brl(cost(full) - cost(low))}</b> a mais por mês.</>
          )}
        </p>
      </div>
      <ul className="flex flex-col justify-center gap-5">
        {plans.map((p) => (
          <li key={p.id}>
            <div className="mb-2 flex items-baseline justify-between text-[14px]">
              <span className="text-zinc-300">{p.name}</span>
              <span className="tabular-nums text-white">{brl(cost(p))}<span className="text-zinc-500">/mês</span></span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-[3px] bg-white/[0.05]">
              <div className={`h-full rounded-[3px] transition-[width] duration-200 motion-reduce:transition-none ${cost(p) === cost(low) ? "bg-[#3b82f6]" : "bg-zinc-600"}`} style={{ width: `${max ? (cost(p) / max) * 100 : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CouponBar({ coupon, plans, used, onApply, onRemove, centered }: { coupon: Coupon | null; plans: Plan[]; used: boolean; onApply: (c: Coupon) => void; onRemove: (() => void) | null; centered: boolean }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    start(async () => {
      const r = await applyCouponAction(code).catch(() => ({ ok: false as const, error: "Sem conexão. Tente de novo." }));
      if (r.ok) onApply(r.coupon);
      else setError(r.error);
    });
  };
  const box = `mb-5 ${centered ? "mx-auto max-w-[520px]" : ""}`;

  if (coupon) {
    const names = plans.filter((p) => coupon.plans.includes(p.id)).map((p) => p.name);
    const time = coupon.left === null ? "em todos os pagamentos" : coupon.left === 1 ? "neste pagamento" : `nos próximos ${coupon.left} pagamentos`;
    return (
      <div role="status" className={`${box} flex items-center gap-3.5 rounded-[8px] border border-[#3b82f6]/40 bg-[#3b82f6]/[0.12] px-4 py-3`}>
        <TicketPercent className="h-5 w-5 shrink-0 text-[#93c5fd]" aria-hidden />
        <p className="min-w-0 flex-1 text-[14px] leading-relaxed text-zinc-300">
          <b className="break-all font-semibold text-white">{coupon.code}</b>{" "}
          {used ? <>{couponText(coupon)} de desconto {time}{names.length > 0 && `, no ${names.join(" e no ")}`}.</> : coupon.plans.length > 0 && !names.length ? "não vale para os planos à venda." : "não foi usado: seu desconto por indicação é maior e os dois não somam."}
        </p>
        {onRemove && <button type="button" onClick={onRemove} aria-label="Tirar cupom" className="grid h-9 w-9 shrink-0 place-items-center rounded-[6px] text-zinc-400 hover:bg-white/[0.08] hover:text-white"><X className="h-4 w-4" /></button>}
      </div>
    );
  }
  return (
    <form onSubmit={submit} className={box}>
      <div className={`flex gap-2 ${centered ? "" : "max-w-[420px]"}`}>
        <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(""); }} maxLength={30} autoComplete="off" aria-label="Cupom de desconto" placeholder="Cupom de desconto"
          className="h-11 min-w-0 flex-1 rounded-[7px] border border-white/[0.1] bg-[#121316] px-3.5 text-[16px] uppercase text-white outline-none transition-colors placeholder:normal-case placeholder:text-zinc-500 focus:border-[#3b82f6] sm:text-[14.5px]" />
        <button type="submit" disabled={busy || !code.trim()} className="flex h-11 items-center gap-2 rounded-[7px] border border-white/[0.1] bg-[#25252a] px-5 text-[14px] font-semibold text-white transition hover:brightness-125 disabled:opacity-50">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}Aplicar
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-[13.5px] text-amber-200">{error}</p>}
    </form>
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
            <h2 className="mt-4 text-[19px] font-semibold text-white">Plano {pix.planName} ativado</h2>
            <p className="mt-1.5 text-[13.5px] text-zinc-400">Pagamento confirmado. Vale por {pix.days} dias.</p>
            <button type="button" onClick={onPaid} className="mt-6 h-11 w-full rounded-[6px] bg-[#3b82f6] text-[14px] font-semibold text-white hover:bg-[#2563eb]">Continuar</button>
          </>
        ) : (
          <>
            <h2 className="text-[17px] font-semibold text-white">Plano {pix.planName}</h2>
            <p className="mt-1 text-[13.5px] text-zinc-400"><b className="text-white">{brl(pix.amountCents)}</b> por {pix.days} dias</p>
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
