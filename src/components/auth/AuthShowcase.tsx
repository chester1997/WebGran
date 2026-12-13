import Image from "next/image";
import { CheckCircle2, Lock, RefreshCw, Zap, type LucideIcon } from "lucide-react";

/**
 * Lado esquerdo do login/cadastro: uma venda acontecendo no Telegram, contada uma vez ao abrir a página
 * (produto → Pix aprovado → acesso liberado → venda no painel). Tudo ilustrativo e só decoração.
 */
const POINTS: { icon: LucideIcon; t: string; s: string }[] = [
  { icon: Zap, t: "Pix aprovado na hora", s: "Confirmação automática" },
  { icon: Lock, t: "Entrega sozinha", s: "Grupo, vídeo ou arquivo" },
  { icon: RefreshCw, t: "Renovação automática", s: "Assinaturas em dia" },
];

const step = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

export function AuthShowcase() {
  return (
    <section className="relative isolate hidden lg:flex flex-col overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#0a0d14] px-10 xl:px-14 pt-10 pb-9 [@media(max-height:820px)]:pt-8 [@media(max-height:820px)]:pb-7 lg:sticky lg:top-3 lg:h-[calc(100dvh-24px)]">
      {/* Fundo: um único brilho azul e pontos que somem nas bordas */}
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(70%_55%_at_70%_58%,rgba(59,130,246,0.26),transparent_70%)]" />
        <div className="absolute inset-0 opacity-50 [background-image:radial-gradient(rgba(255,255,255,.22)_.8px,transparent_1px)] [background-size:9px_9px] [mask-image:radial-gradient(60%_55%_at_70%_58%,#000,transparent)]" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#93c5fd]/60 to-transparent" />
      </div>

      <a href="/" className="flex items-center gap-2.5 self-start">
        <Image src="/logo-webgran-icon.png" alt="" width={32} height={32} priority className="w-8 h-8 object-contain" />
        <span className="text-[18px] font-extrabold tracking-tight text-white">WebGran</span>
      </a>

      <div className="mt-[clamp(28px,6vh,64px)] max-w-[520px]">
        <h2 className="wg-auth-in text-balance text-[40px] xl:text-[46px] [@media(max-height:820px)]:text-[34px] leading-[1.05] font-bold tracking-[-0.025em] text-white" style={step(0)}>
          Seu bot vende.
          <br />
          <span className="text-zinc-500">Você só acompanha.</span>
        </h2>
        <p className="wg-auth-in mt-4 max-w-[420px] text-[15px] leading-relaxed text-zinc-400" style={step(60)}>
          Pix aprovado, acesso liberado e assinatura renovada sozinhos, direto no Telegram.
        </p>
      </div>

      {/* A venda acontecendo (só ilustração) */}
      <div aria-hidden className="relative flex flex-1 items-center justify-center min-h-[400px] mt-6 [@media(max-height:820px)]:mt-3 [@media(max-height:820px)]:min-h-[340px]">
        <div className="relative h-[430px] w-[600px] shrink-0 [@media(max-height:820px)]:scale-[0.8] [@media(min-height:880px)_and_(min-width:1500px)]:scale-[1.12] [@media(min-height:1000px)_and_(min-width:1700px)]:scale-[1.25]">
        <div className="wg-auth-in absolute left-[10px] top-0 w-[310px] rounded-[16px] border border-white/[0.1] bg-[#0e1220] shadow-[0_40px_80px_-30px_rgba(0,0,0,.95)] overflow-hidden" style={step(120)}>
          <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-4 py-3">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#60a5fa] to-[#1d4ed8] text-[12px] font-bold text-white">L</span>
            <span className="leading-tight">
              <span className="block text-[13px] font-semibold text-white">Sua Loja</span>
              <span className="block text-[11px] text-[#7fb0ff]">bot</span>
            </span>
          </div>
          <div className="space-y-2 p-3 text-[12.5px]">
            <div className="wg-auth-in max-w-[86%] overflow-hidden rounded-[12px] rounded-tl-[4px] bg-[#182033]" style={step(320)}>
              <div className="h-[74px] bg-[linear-gradient(135deg,#1e3a8a,#3b82f6_60%,#93c5fd)]" />
              <div className="px-3 py-2.5">
                <p className="font-semibold text-white">Pacote VIP · 30 dias</p>
                <p className="mt-0.5 text-zinc-400">R$ 29,90 no Pix</p>
              </div>
              <div className="border-t border-white/[0.06] py-2 text-center font-semibold text-[#7fb0ff]">Pagar via Pix</div>
            </div>
            <div className="wg-auth-in ml-auto w-fit rounded-[12px] rounded-tr-[4px] bg-[#2563eb] px-3 py-2 text-white" style={step(900)}>
              Paguei ✅
            </div>
            <div className="wg-auth-in max-w-[86%] rounded-[12px] rounded-tl-[4px] bg-[#182033] px-3 py-2.5 text-zinc-200" style={step(1350)}>
              <p className="flex items-center gap-1.5 font-semibold text-white"><CheckCircle2 className="h-4 w-4 text-[#60a5fa]" /> Pagamento aprovado</p>
              <p className="mt-0.5 text-zinc-400">Seu acesso já está liberado.</p>
              <div className="mt-2 rounded-[7px] bg-white/[0.06] py-1.5 text-center font-semibold text-[#7fb0ff]">Entrar no grupo VIP</div>
            </div>
          </div>
        </div>

        <div className="wg-auth-in absolute left-[350px] top-[56px] flex w-[240px] items-center gap-3 rounded-[12px] border border-white/[0.09] bg-[#0f131c]/90 px-3.5 py-3 backdrop-blur-md shadow-[0_24px_50px_-20px_rgba(0,0,0,.9)]" style={step(1550)}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#3b82f6]/15 text-[#60a5fa]"><CheckCircle2 className="h-[18px] w-[18px]" /></span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[13px] font-semibold text-white">Acesso liberado</span>
            <span className="block truncate text-[11.5px] text-zinc-500">Cliente entrou no grupo VIP</span>
          </span>
          <span className="text-[11px] text-zinc-500">agora</span>
        </div>

        <div className="wg-auth-in absolute left-[300px] top-[250px] w-[270px] rounded-[14px] border border-white/[0.1] bg-[#0f131c]/95 p-4 backdrop-blur-md shadow-[0_30px_70px_-24px_rgba(0,0,0,.95),0_0_0_1px_rgba(59,130,246,.08)]" style={step(1750)}>
          <p className="text-[12px] text-zinc-500">Vendas hoje</p>
          <p className="mt-1 text-[26px] font-semibold leading-none tracking-tight tabular-nums text-white">R$ 1.278,80</p>
          <div className="mt-3 flex h-[42px] items-end gap-[5px]">
            {[38, 52, 30, 64, 48, 72, 58, 86, 100].map((h, i) => (
              <span key={i} className={`flex-1 rounded-[2px] ${i === 8 ? "bg-[#3b82f6]" : "bg-white/[0.1]"}`} style={{ height: `${h}%` }} />
            ))}
          </div>
          <p className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-2.5 text-[12px]">
            <span className="text-zinc-400">Pacote VIP</span>
            <span className="font-semibold tabular-nums text-[#93c5fd]">+ R$ 29,90</span>
          </p>
        </div>
        </div>
      </div>

      <ul aria-label="O que o WebGran faz" className="mt-6 [@media(max-height:820px)]:mt-3 [@media(max-height:820px)]:pt-4 grid grid-cols-3 gap-6 border-t border-white/[0.07] pt-6">
        {POINTS.map(({ icon: I, t, s }) => (
          <li key={t} className="flex items-start gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[#3b82f6]/25 bg-[#3b82f6]/10 text-[#7fb0ff]"><I className="h-4 w-4" /></span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-zinc-100">{t}</span>
              <span className="block text-[12px] text-zinc-500">{s}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
