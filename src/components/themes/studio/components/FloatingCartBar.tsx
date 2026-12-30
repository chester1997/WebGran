"use client";

import React from "react";
import Link from "@/components/ui/PlainLink";
import { usePathname } from "next/navigation";
import { ShoppingCart, Gift, ArrowRight } from "lucide-react";
import { useCart } from "@/components/miniapp/CartProvider";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Degradê lilás da marca (faixa do combo e botão "Ver carrinho") */
const LILAC = "bg-gradient-to-r from-[#7c3aed] via-[#a855f7] to-[#c084fc]";

/**
 * Barra flutuante do carrinho, logo acima do menu de baixo do Mini App.
 * Aparece assim que há algo no carrinho: "N itens • total" e o botão Ver carrinho.
 * Quando um combo (oferta por volume) está aplicado, ganha por cima a faixa lilás
 * "Combo! N itens por R$ X" com o preço sem desconto riscado.
 * Some na própria tela do carrinho.
 */
export function FloatingCartBar({ storeSlug }: { storeSlug: string }) {
  const pathname = usePathname() || "";
  const { itemCount, total, subtotal, progressiveDiscount, progressivePromotion } = useCart();

  if (itemCount <= 0) return null;
  if (/\/(cart|checkout|order-status)(\/|$)/.test(pathname)) return null;

  const discount = Number(progressiveDiscount) || 0;
  const comboOn = discount > 0.004;
  const comboUnits =
    (progressivePromotion?.appliedTiers || []).reduce(
      (acc, t) => acc + (t.totalCoveredUnits ?? t.totalUnitsInTier ?? (t.minQuantity || 0) * (t.count ?? t.appliedCount ?? 1)),
      0
    ) || itemCount;
  const comboPrice = (progressivePromotion?.appliedTiers || []).reduce(
    (acc, t) => acc + (t.totalPriceCents ?? t.totalCostCents ?? (t.priceCents ?? t.tierPriceCents ?? 0) * (t.count ?? t.appliedCount ?? 1)),
    0
  ) / 100;
  const comboFull = comboPrice > 0 ? comboPrice + discount : subtotal;
  const label = itemCount === 1 ? "1 item" : `${itemCount} itens`;

  return (
    <>
    {/* Espaço no fim da rolagem para a barra não cobrir o último conteúdo */}
    <style>{`.studio-layout-root main{padding-bottom:calc(76px + 64px + env(safe-area-inset-bottom,0px))!important}`}</style>
    <div
      className="fixed left-0 right-0 z-[45] px-3 pointer-events-none animate-in slide-in-from-bottom-4 fade-in duration-300"
      style={{ bottom: "calc(64px + env(safe-area-inset-bottom, 0px) + 8px)" }}
    >
      <div className="pointer-events-auto mx-auto w-full max-w-[460px] rounded-2xl overflow-hidden bg-[#111214]/95 backdrop-blur-xl border border-white/[0.08] shadow-[0_10px_30px_rgba(0,0,0,0.6)]">
        {comboOn && (
          <div className={`${LILAC} px-3.5 py-2 flex items-center justify-between gap-2 text-white`}>
            <span className="flex items-center gap-2 min-w-0 text-[12.5px] font-bold truncate">
              <Gift className="w-4 h-4 shrink-0" strokeWidth={2.4} />
              <span className="truncate">
                Combo! {comboUnits} {comboUnits === 1 ? "item" : "itens"} por {brl(comboPrice > 0 ? comboPrice : total)}
              </span>
            </span>
            <span className="shrink-0 text-[11px] font-semibold text-white/75 line-through">{brl(comboFull)}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="flex items-center gap-2 min-w-0 text-[13.5px] font-bold text-white">
            <ShoppingCart className="w-4 h-4 text-zinc-300 shrink-0" strokeWidth={2.2} />
            <span className="truncate">
              {label} • {brl(total)}
            </span>
          </span>
          <Link
            href={`/miniapp/${storeSlug}/cart`}
            className={`${LILAC} shrink-0 h-9 px-4 rounded-full inline-flex items-center gap-1.5 text-[13px] font-bold text-white shadow-[0_4px_14px_rgba(168,85,247,0.45)] active:scale-[0.97] transition`}
          >
            Ver carrinho
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={2.6} />
          </Link>
        </div>
      </div>
    </div>
    </>
  );
}
