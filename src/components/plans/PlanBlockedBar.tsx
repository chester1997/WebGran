import Link from "next/link";
import { Lock } from "lucide-react";

/** Faixa fixa do painel quando o Start/Pro venceu: dá para ver tudo, mas não mexer. */
export default function PlanBlockedBar({ plan }: { plan: string }) {
  return (
    <div role="alert" className="sticky top-0 z-40 mb-5 flex flex-col gap-3.5 rounded-[8px] border border-[#3b82f6]/50 bg-[#101b30] px-4 py-3.5 shadow-[0_16px_32px_-12px_rgba(0,0,0,.9)] sm:flex-row sm:items-center">
      <Lock className="hidden h-5 w-5 shrink-0 text-[#93c5fd] sm:block" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold text-white">Seu plano {plan} venceu</p>
        <p className="mt-0.5 text-pretty text-[13.5px] leading-relaxed text-zinc-300">O painel está só para consulta e suas vendas estão pausadas. Renove ou mude para o Free para liberar.</p>
      </div>
      <Link href="/seller/assinatura" className="flex h-10 shrink-0 items-center justify-center rounded-[6px] bg-[#2563eb] px-4 text-[14px] font-semibold text-white outline-none transition-[background-color,transform] duration-150 hover:bg-[#3b82f6] focus-visible:ring-2 focus-visible:ring-[#93c5fd] active:scale-[0.98]">
        Liberar minha conta
      </Link>
    </div>
  );
}
