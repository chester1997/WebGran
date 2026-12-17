import Link from "next/link";
import { Lock } from "lucide-react";

/** Recurso fora do plano da conta. plans: nomes dos planos à venda que têm o recurso. */
export default function PlanLocked({ feature, plans }: { feature: string; plans: string[] }) {
  const list = plans.length > 1 ? `${plans.slice(0, -1).join(", ")} e ${plans[plans.length - 1]}` : plans[0];
  return (
    <div className="mx-auto max-w-[520px] pt-6 sm:pt-14">
      <div className="relative overflow-hidden rounded-[10px] border border-white/[0.08] bg-[#121316] px-6 py-10 text-center">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40" style={{ background: "radial-gradient(60% 100% at 50% 0%, rgba(59,130,246,.28), transparent)" }} />
        <div className="relative">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-[10px] border border-[#3b82f6]/40 bg-[#3b82f6]/15 text-[#93c5fd]"><Lock className="h-5 w-5" /></span>
          <h2 className="mt-4 text-[19px] font-semibold text-white">{feature} não está no seu plano</h2>
          <p className="mx-auto mt-2 max-w-[400px] text-[13.5px] leading-relaxed text-zinc-400">
            {list ? `${plans.length > 1 ? "Os planos" : "O plano"} ${list} ${plans.length > 1 ? "liberam" : "libera"} este recurso.` : "Veja os planos disponíveis em Assinatura."}
          </p>
          <Link href="/seller/assinatura" className="mt-6 inline-flex h-11 items-center rounded-[6px] bg-[#3b82f6] px-5 text-[14px] font-semibold text-white hover:bg-[#2563eb]">Ver planos</Link>
        </div>
      </div>
    </div>
  );
}
