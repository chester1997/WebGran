import Link from "next/link";
import { CalendarClock } from "lucide-react";
import type { PlanNotice } from "@/lib/plans/plan-notice";

/** Faixa no topo do painel quando o Start/Pro está para vencer (3 dias) ou acabou de vencer. */
export default function PlanNoticeBar({ notice }: { notice: PlanNotice }) {
  return (
    <div role="status" className="mb-5 flex flex-col gap-3.5 rounded-[8px] border border-[#3b82f6]/40 bg-[#3b82f6]/[0.12] px-4 py-3.5 sm:flex-row sm:items-center">
      <CalendarClock className="hidden h-5 w-5 shrink-0 text-[#93c5fd] sm:block" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold text-white">{notice.title}</p>
        <p className="mt-0.5 text-pretty text-[13.5px] leading-relaxed text-zinc-300">{notice.text}</p>
      </div>
      <Link href="/seller/assinatura" className="flex h-10 shrink-0 items-center justify-center rounded-[6px] bg-[#2563eb] px-4 text-[14px] font-semibold text-white outline-none transition-[background-color,transform] duration-150 hover:bg-[#3b82f6] focus-visible:ring-2 focus-visible:ring-[#93c5fd] active:scale-[0.98]">
        Renovar plano
      </Link>
    </div>
  );
}
