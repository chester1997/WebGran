"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { Check, Clapperboard, Copy, Film, Fingerprint, HardDrive, Loader2, Play, Server, Smartphone, X, Zap, type LucideIcon } from "lucide-react";

interface Plan { id: string; name: string; price: number; storageQuotaGb: number }
interface Invoice { paymentId: string; amount: string; qrCodeText: string; expiresAt: string; plan: string }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const space = (gb: number) => (gb === -1 ? "Ilimitado" : gb >= 1000 ? `${(gb / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} TB` : `${gb.toLocaleString("pt-BR", { maximumFractionDigits: gb < 10 ? 1 : 0 })} GB`);
/** "STARTER VÍDEO" → "Starter" */
const short = (name: string) => {
  const n = name.replace(/\s*v[íi]deos?\s*$/i, "").trim() || name;
  return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
};

const LOOK: { icon: LucideIcon; text: string; tile: string; glow: string; edge: string }[] = [
  { icon: Play, text: "Para começar a vender seus vídeos.", tile: "from-[#fafafa] to-[#8e8e97] text-[#18181b]", glow: "rgba(228,228,231,.15)", edge: "rgba(228,228,231,.5)" },
  { icon: Film, text: "Para quem publica conteúdo toda semana.", tile: "from-[#60a5fa] to-[#1d4ed8] text-white", glow: "rgba(59,130,246,.6)", edge: "rgba(147,197,253,1)" },
  { icon: Clapperboard, text: "Para catálogos grandes e vários produtos.", tile: "from-[#93c5fd] to-[#2f62b8] text-white", glow: "rgba(96,165,250,.24)", edge: "rgba(147,197,253,.7)" },
  { icon: Server, text: "Para operações com muito conteúdo.", tile: "from-[#a1a1aa] to-[#3f3f46] text-white", glow: "rgba(161,161,170,.2)", edge: "rgba(212,212,216,.6)" },
];
const FEATURED = 1;

const INCLUDED: { icon: LucideIcon; name: string }[] = [
  { icon: Zap, name: "Entrega automática" },
  { icon: Smartphone, name: "Player vertical e horizontal" },
  { icon: Fingerprint, name: "Marca-d'água" },
];

/** Planos da Biblioteca de Vídeos: cards, calculadora de espaço e pagamento por Pix. */
export default function VideoPlans({ currentPlanName, onPaid }: { currentPlanName?: string | null; onPaid: () => void }) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/seller/video-plans")
      .then((r) => r.json())
      .then((d) => alive && (d.success && Array.isArray(d.plans) ? setPlans(d.plans) : setFailed(true)))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const choose = async (plan: Plan) => {
    setError("");
    setBusyId(plan.id);
    try {
      const res = await fetch("/api/seller/video-subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId: plan.id }) });
      const d = await res.json();
      if (d.success) setInvoice({ ...d.invoice, plan: short(plan.name) });
      else setError(d.error || "Não foi possível gerar o Pix agora.");
    } catch {
      setError("Sem conexão. Tente de novo.");
    } finally {
      setBusyId(null);
    }
  };

  if (failed) return <div role="alert" className="rounded-[10px] border border-white/[0.08] bg-[#121316] px-6 py-10 text-center text-[14px] text-zinc-400">Não foi possível carregar os planos. Atualize a página.</div>;
  if (!plans) {
    return (
      <div aria-busy="true" aria-label="Carregando planos" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {LOOK.map((_, i) => <div key={i} className="h-[520px] animate-pulse rounded-[12px] border border-white/[0.06] bg-[#121215] motion-reduce:animate-none" />)}
      </div>
    );
  }
  if (!plans.length) return <div className="rounded-[10px] border border-white/[0.08] bg-[#121316] px-6 py-10 text-center text-[14px] text-zinc-400">Nenhum plano disponível no momento.</div>;

  const perGb = (p: Plan) => p.price / p.storageQuotaGb;

  return (
    <div>
      {error && <div role="alert" className="mb-4 rounded-[8px] border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-[13.5px] text-amber-200">{error}</div>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map((p, i) => {
          const look = LOOK[Math.min(i, LOOK.length - 1)];
          const Icon = look.icon;
          const featured = i === FEATURED;
          const current = !!currentPlanName && p.name.toLowerCase() === currentPlanName.toLowerCase();
          const [reais, cents] = p.price.toFixed(2).split(".");
          const saving = i > 0 && p.storageQuotaGb > 0 && plans[0].storageQuotaGb > 0 ? Math.round((1 - perGb(p) / perGb(plans[0])) * 100) : 0;
          return (
            <section
              key={p.id}
              aria-label={`Plano ${short(p.name)}`}
              className={`relative isolate flex flex-col overflow-hidden rounded-[12px] border px-6 pb-6 pt-6 ${featured ? "border-[#3b82f6]/45 bg-[#0f131c]" : "border-white/[0.08] bg-[#121215]"}`}
            >
              <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                <div className="absolute inset-x-0 top-0 h-[240px]" style={{ background: `radial-gradient(90% 100% at 40% 0%, ${look.glow}, transparent 75%)` }} />
                <div className="absolute left-0 top-0 h-[160px] w-[220px] opacity-60" style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.28) .8px, transparent 1px)", backgroundSize: "7px 7px", maskImage: "radial-gradient(closest-side, #000, transparent)", WebkitMaskImage: "radial-gradient(closest-side, #000, transparent)" }} />
                <div className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${look.edge} 40%, transparent)` }} />
                <Icon className="absolute -right-9 -top-7 h-[170px] w-[170px] -rotate-12 text-white" strokeWidth={0.25} style={{ opacity: featured ? 0.34 : 0.2, maskImage: "linear-gradient(200deg, #000 30%, transparent 85%)", WebkitMaskImage: "linear-gradient(200deg, #000 30%, transparent 85%)" }} />
              </div>

              <div className="flex items-start justify-between">
                <span className={`grid h-11 w-11 place-items-center rounded-[9px] bg-gradient-to-br shadow-[0_10px_24px_-8px_rgba(0,0,0,.9),inset_0_1px_0_rgba(255,255,255,.5)] ${look.tile}`}><Icon className="h-5 w-5" /></span>
                {current && <span className="rounded-[6px] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#0f131c]">Seu plano</span>}
              </div>

              <h3 className="mt-6 text-[20px] font-semibold tracking-tight text-white">{short(p.name)}</h3>
              <p className="mt-1 text-pretty text-[14px] leading-relaxed text-zinc-400 xl:min-h-[46px]">{look.text}</p>

              <p className="mt-5 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-[40px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-white">R$ {reais}<span className="text-[20px] tracking-normal">,{cents}</span></span>
                <span className="text-[14px] text-zinc-500">/mês</span>
              </p>
              <p className={`mt-3 text-[13.5px] ${saving > 0 ? "font-medium text-[#93c5fd]" : "text-zinc-400"}`}>
                {p.storageQuotaGb > 0 ? `${brl(perGb(p))} por GB${saving > 0 ? ` · ${saving}% menos` : ""}` : "Espaço sem limite"}
              </p>

              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => choose(p)}
                className={`mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-[7px] text-[14.5px] font-semibold text-white outline-none transition hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[#93c5fd] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121215] disabled:cursor-default disabled:opacity-60 ${
                  featured ? "bg-gradient-to-b from-[#5b9bff] to-[#2563eb] shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_10px_24px_-10px_rgba(37,99,235,.9)]" : "border border-white/[0.09] bg-gradient-to-b from-[#303036] to-[#25252a] shadow-[inset_0_1px_0_rgba(255,255,255,.08)]"
                }`}
              >
                {busyId === p.id && <Loader2 className="h-4 w-4 animate-spin" />}
                {current ? "Renovar 30 dias" : `Assinar ${short(p.name)}`}
              </button>

              <div className="mt-7 flex items-end justify-between border-t border-white/[0.07] pt-5">
                <div>
                  <p className="text-[12.5px] text-zinc-500">Armazenamento</p>
                  <p className="text-[22px] font-semibold leading-tight tracking-tight tabular-nums text-white">{space(p.storageQuotaGb)}</p>
                </div>
                <span aria-hidden className="flex flex-col-reverse gap-[3px] pb-1">
                  {plans.map((_, k) => <span key={k} className={`h-[5px] w-9 rounded-[2px] ${k <= i ? "bg-[#3b82f6]" : "bg-white/[0.08]"}`} />)}
                </span>
              </div>
              <ul className="mt-3 space-y-1 text-[14px]">
                {INCLUDED.map(({ icon: F, name }) => (
                  <li key={name} className="flex h-9 items-center gap-3 text-zinc-100">
                    <F className="h-[17px] w-[17px] shrink-0 text-zinc-400" strokeWidth={1.7} />
                    <span className="mr-auto">{name}</span>
                    <Check className="h-4 w-4 shrink-0 text-[#60a5fa]" strokeWidth={2.5} aria-label="Incluso" />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <SpaceCalculator plans={plans} busy={busyId !== null} onChoose={choose} />
      {invoice && <PixModal invoice={invoice} onClose={() => setInvoice(null)} onPaid={() => { setInvoice(null); onPaid(); }} />}
    </div>
  );
}

const SIZES = [
  { label: "Curtos", hint: "cerca de 50 MB cada", mb: 50 },
  { label: "Médios", hint: "cerca de 300 MB cada", mb: 300 },
  { label: "Longos", hint: "cerca de 1 GB cada", mb: 1024 },
];
const MAX_VIDEOS = 1000;

/** Quantos vídeos cabem em cada plano, e qual é o mais barato que dá conta. */
function SpaceCalculator({ plans, busy, onChoose }: { plans: Plan[]; busy: boolean; onChoose: (p: Plan) => void }) {
  const [n, setN] = useState(100);
  const [size, setSize] = useState(1);
  const need = (n * SIZES[size].mb) / 1024;
  const fits = (p: Plan) => p.storageQuotaGb === -1 || p.storageQuotaGb >= need;
  const best = plans.filter(fits).sort((a, b) => a.price - b.price)[0];

  return (
    <section aria-labelledby="video-calc" className="mt-5 grid gap-x-12 gap-y-7 rounded-[12px] border border-white/[0.08] bg-[#121316] px-6 py-7 sm:px-7 lg:grid-cols-[1fr_1.25fr]">
      <div>
        <h2 id="video-calc" className="text-[17px] font-semibold text-white">De quanto espaço você precisa?</h2>
        <fieldset className="mt-5">
          <legend className="text-[14px] text-zinc-400">Seus vídeos são</legend>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-[8px] border border-white/[0.08] bg-[#0b0c0f] p-1">
            {SIZES.map((s, i) => (
              <button key={s.label} type="button" aria-pressed={size === i} onClick={() => setSize(i)} className={`h-9 rounded-[6px] text-[13.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] ${size === i ? "bg-[#3b82f6] text-white" : "text-zinc-400 hover:text-white"}`}>{s.label}</button>
            ))}
          </div>
          <p className="mt-1.5 text-[12.5px] text-zinc-500">{SIZES[size].hint}</p>
        </fieldset>
        <label htmlFor="video-calc-n" className="mt-5 flex items-baseline justify-between text-[14px] text-zinc-400">
          Quantidade de vídeos
          <output htmlFor="video-calc-n" className="text-[26px] font-semibold tabular-nums tracking-tight text-white">{n.toLocaleString("pt-BR")}</output>
        </label>
        <input
          id="video-calc-n"
          type="range"
          min={10}
          max={MAX_VIDEOS}
          step={10}
          value={n}
          onChange={(e) => setN(Number(e.target.value))}
          style={{ background: `linear-gradient(90deg, #3b82f6 ${Math.round(((n - 10) / (MAX_VIDEOS - 10)) * 100)}%, rgba(255,255,255,.1) 0)` }}
          className="mt-4 h-1.5 w-full cursor-pointer appearance-none rounded-[3px] accent-[#3b82f6] outline-offset-8"
        />
      </div>

      <div className="flex flex-col justify-center">
        <p aria-live="polite" className="text-pretty text-[15px] leading-relaxed text-zinc-400">
          Você vai usar cerca de <b className="font-semibold text-white">{space(need)}</b>. {best ? <>O plano ideal é o <b className="font-semibold text-white">{short(best.name)}</b>.</> : "Passa do maior plano disponível."}
        </p>
        <ul className="mt-5 space-y-4">
          {plans.map((p) => {
            const used = p.storageQuotaGb === -1 ? 0 : (need / p.storageQuotaGb) * 100;
            const isBest = p === best;
            return (
              <li key={p.id}>
                <div className="mb-2 flex items-baseline justify-between text-[14px]">
                  <span className={isBest ? "font-semibold text-white" : "text-zinc-400"}>{short(p.name)}</span>
                  <span className="tabular-nums text-zinc-500">{fits(p) ? <><span className={isBest ? "text-white" : "text-zinc-300"}>{used < 1 ? "menos de 1" : Math.round(used)}%</span> de {space(p.storageQuotaGb)}</> : "Não cabe"}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-[3px] bg-white/[0.05]">
                  <div className={`h-full rounded-[3px] transition-[width] duration-200 motion-reduce:transition-none ${isBest ? "bg-[#3b82f6]" : fits(p) ? "bg-zinc-600" : "bg-zinc-800"}`} style={{ width: `${Math.min(100, Math.max(1, used))}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
        {best && (
          <button type="button" disabled={busy} onClick={() => onChoose(best)} className="mt-6 h-11 self-start rounded-[7px] border border-[#3b82f6]/40 bg-[#3b82f6]/12 px-5 text-[14px] font-semibold text-[#93c5fd] outline-none hover:bg-[#3b82f6]/20 focus-visible:ring-2 focus-visible:ring-[#3b82f6] disabled:opacity-60">
            Assinar {short(best.name)} por {brl(best.price)}
          </button>
        )}
      </div>
    </section>
  );
}

function PixModal({ invoice, onClose, onPaid }: { invoice: Invoice; onClose: () => void; onPaid: () => void }) {
  const [copied, setCopied] = useState(false);
  const [paid, setPaid] = useState(false);
  const [left, setLeft] = useState(() => new Date(invoice.expiresAt).getTime() - Date.now());

  // Confere o pagamento a cada 5 s enquanto a janela está aberta
  useEffect(() => {
    if (paid) return;
    let alive = true;
    let running = false;
    const timer = setInterval(async () => {
      setLeft(new Date(invoice.expiresAt).getTime() - Date.now());
      if (running || document.hidden) return;
      running = true;
      const d = await fetch("/api/seller/video-subscriptions/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paymentId: invoice.paymentId }) })
        .then((r) => r.json())
        .catch(() => null);
      running = false;
      if (alive && d?.success && d.status === "ACTIVE") setPaid(true);
    }, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [invoice, paid]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (paid ? onPaid() : onClose());
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [paid, onPaid, onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invoice.qrCodeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };
  const close = paid ? onPaid : onClose;
  const expired = left <= 0;

  return createPortal(
    <div className="fixed inset-0 z-[110] grid place-items-center overflow-y-auto bg-black/75 p-4" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label="Pagamento do plano" onClick={(e) => e.stopPropagation()} className="relative w-full max-w-[380px] rounded-[10px] border border-white/[0.1] bg-[#121316] p-6 text-center">
        <button type="button" onClick={close} aria-label="Fechar" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-[6px] text-zinc-500 hover:bg-white/[0.06] hover:text-white"><X className="h-4 w-4" /></button>
        {paid ? (
          <>
            <span className="mx-auto mt-2 grid h-14 w-14 place-items-center rounded-[10px] bg-[#3b82f6] text-white"><Check className="h-7 w-7" /></span>
            <h2 className="mt-4 text-[19px] font-semibold text-white">Plano {invoice.plan} ativado</h2>
            <p className="mt-1.5 text-[13.5px] text-zinc-400">Sua biblioteca está liberada por 30 dias.</p>
            <button type="button" onClick={onPaid} className="mt-6 h-11 w-full rounded-[6px] bg-[#3b82f6] text-[14px] font-semibold text-white hover:bg-[#2563eb]">Ir para a biblioteca</button>
          </>
        ) : (
          <>
            <h2 className="text-[17px] font-semibold text-white">Plano {invoice.plan}</h2>
            <p className="mt-1 text-[13.5px] text-zinc-400"><b className="text-white">{brl(Number(invoice.amount))}</b> por 30 dias</p>
            <div className={`mx-auto mt-5 w-fit rounded-[8px] bg-white p-3 ${expired ? "opacity-15" : ""}`}><QRCodeSVG value={invoice.qrCodeText} size={196} /></div>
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

/** Abertura da tela: o que a biblioteca faz, com os vídeos no player vertical e no horizontal. */
export function VideoLibraryHero({ expired }: { expired?: boolean }) {
  const steps = [
    { icon: Check, title: "Assine um plano" },
    { icon: HardDrive, title: "Envie seus vídeos" },
    { icon: Film, title: "Escolha os vídeos no produto" },
    { icon: Zap, title: "O cliente paga e já assiste" },
  ];
  return (
    <section className="relative isolate overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#0f131c]">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0" style={{ background: "radial-gradient(60% 130% at 78% 0%, rgba(59,130,246,.42), transparent 70%)" }} />
        <div className="absolute inset-y-0 right-0 w-[60%] opacity-70" style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.22) .8px, transparent 1px)", backgroundSize: "8px 8px", maskImage: "radial-gradient(closest-side, #000, transparent)", WebkitMaskImage: "radial-gradient(closest-side, #000, transparent)" }} />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#93c5fd] to-transparent" />
      </div>

      <div className="flex items-center justify-between gap-8 px-6 pt-8 sm:px-9 sm:pt-10">
        <div className="max-w-[540px] pb-8 sm:pb-10">
          <h2 className="text-balance text-[28px] font-semibold leading-[1.12] tracking-tight text-white sm:text-[38px]">{expired ? "Seu plano venceu. Renove e continue de onde parou." : "Venda seus vídeos e entregue na hora."}</h2>
          <p className="mt-4 max-w-[460px] text-pretty text-[15px] leading-relaxed text-zinc-400">
            {expired ? "Seus vídeos continuam guardados. Escolha um plano abaixo e a biblioteca volta assim que o Pix cair." : "Guarde seus vídeos aqui. Quando o cliente paga, ele assiste na hora, em pé como no Reels ou deitado em tela cheia, sem você fazer nada."}
          </p>
        </div>
        {/* Player horizontal atrás, vertical na frente */}
        <div aria-hidden className="relative hidden h-[270px] w-[500px] shrink-0 self-end overflow-hidden lg:block 2xl:mr-[6%]">
          <div className="absolute left-[10px] top-[44px] h-[218px] w-[388px] overflow-hidden rounded-[12px] border border-white/[0.16] bg-gradient-to-br from-[#26345a] to-[#0b1120] shadow-[0_24px_50px_-16px_rgba(0,0,0,.9)]">
            <div className="absolute inset-0 bg-[radial-gradient(70%_80%_at_30%_0%,rgba(147,197,253,.28),transparent)]" />
            <span className="absolute left-[134px] top-[72px] grid h-14 w-14 place-items-center rounded-full bg-white/20 text-white"><Play className="ml-0.5 h-5 w-5 fill-current" /></span>
            <div className="absolute inset-x-4 bottom-[18px] flex items-center gap-3">
              <div className="h-[3px] flex-1 rounded-[2px] bg-white/25"><div className="h-full w-1/3 rounded-[2px] bg-[#60a5fa]" /></div>
              <div className="w-[96px]" />
            </div>
          </div>
          <Phone className="right-[14px] top-[8px]" tone="from-[#5b9bff] to-[#1e3a8a]" />
        </div>
      </div>

      <ol className="grid grid-cols-2 gap-px border-t border-white/[0.07] bg-white/[0.06] xl:grid-cols-4">
        {steps.map(({ icon: I, title }, i) => (
          <li key={title} className="flex items-center gap-3 bg-[#0f131c] px-4 py-3.5 sm:px-7 sm:py-4">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[7px] border border-[#3b82f6]/30 bg-[#3b82f6]/12 text-[#93c5fd]"><I className="h-4 w-4" /></span>
            <span className="text-[13px] leading-snug text-zinc-200 sm:text-[14px]"><span className="tabular-nums text-zinc-500">{i + 1}.</span> {title}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Phone({ className, tone }: { className: string; tone: string }) {
  return (
    <div className={`absolute h-[270px] w-[146px] overflow-hidden rounded-[14px] border border-white/[0.2] bg-gradient-to-b shadow-[-18px_20px_44px_-10px_rgba(0,0,0,.85)] ${tone} ${className}`}>
      <div className="absolute inset-0 bg-[radial-gradient(80%_40%_at_50%_0%,rgba(255,255,255,.22),transparent)]" />
      <span className="absolute left-1/2 top-[88px] grid h-14 w-14 -translate-x-1/2 place-items-center rounded-full bg-white text-[#1d4ed8]"><Play className="ml-0.5 h-5 w-5 fill-current" /></span>
      <div className="absolute inset-x-3.5 top-[190px]">
        <div className="h-2 w-16 rounded-[2px] bg-white/70" />
        <div className="mt-1.5 h-2 w-24 rounded-[2px] bg-white/30" />
        <div className="mt-3 h-[3px] rounded-[2px] bg-white/25"><div className="h-full w-2/5 rounded-[2px] bg-white" /></div>
      </div>
    </div>
  );
}
