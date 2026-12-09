"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { V2PosterCard, type V2Product } from "./V2Cards";

/** Uma aba da Coleção V2 já com os produtos prontos para mostrar */
export interface V2CollectionTab {
  key: string;
  /** Nome (aparece quando não há logo e no título da janela "Explorar tudo") */
  title: string;
  logoUrl: string | null;
  coverUrl: string | null;
  subtitle: string | null;
  products: V2Product[];
}

const ROW_LIMIT = 12;

/**
 * Coleção V2 do Tema Star: bloco alto com o fundo da aba escolhida, a logo (ou o nome) no meio,
 * o texto, "Explorar tudo" e a fileira de produtos. Com mais de uma aba, os botões ficam no topo
 * e cada um troca o fundo, a logo e os produtos.
 */
export function V2Collection({ storeSlug, tabs }: { storeSlug: string; tabs: V2CollectionTab[] }) {
  const list = tabs.filter((t) => t.products.length > 0);
  const [activeKey, setActiveKey] = useState(list[0]?.key);
  const [open, setOpen] = useState(false);
  if (list.length === 0) return null;
  const active = list.find((t) => t.key === activeKey) || list[0];
  const bgOf = (t: V2CollectionTab) => t.coverUrl || t.products[0]?.bannerUrl || t.products[0]?.coverUrl || null;

  return (
    <section className="relative w-full max-w-[560px] mx-auto overflow-hidden pb-6">
      <style>{`@keyframes v2fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}`}</style>
      {/* Fundos de todas as abas empilhados: troca suave ao escolher outra */}
      {list.map((t) => {
        const bg = bgOf(t);
        if (!bg) return null;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={t.key}
            src={bg}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${t.key === active.key ? "opacity-100" : "opacity-0"}`}
          />
        );
      })}
      {/* Some no fundo da página em cima e embaixo; mais escuro atrás dos produtos */}
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_bottom,#0b0b0e_0%,rgba(11,11,14,0.35)_14%,rgba(11,11,14,0.2)_40%,rgba(11,11,14,0.65)_72%,#0b0b0e_100%)]"
      />

      <div className="relative">
        {/* Abas */}
        {list.length > 1 && (
          <div className="flex gap-2 overflow-x-auto no-scrollbar px-4 pt-4 overscroll-x-contain">
            {list.map((t) => {
              const on = t.key === active.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveKey(t.key)}
                  aria-pressed={on}
                  className={`shrink-0 h-9 min-w-[64px] px-3.5 rounded-[6px] border flex items-center justify-center transition-colors ${
                    on ? "bg-white/25 border-white/60" : "bg-black/30 border-white/15 hover:bg-black/45"
                  }`}
                >
                  {t.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.logoUrl} alt={t.title} className={`h-5 max-w-[72px] object-contain transition-opacity ${on ? "opacity-100" : "opacity-60"}`} />
                  ) : (
                    <span className={`text-[12px] font-bold uppercase tracking-[0.08em] whitespace-nowrap ${on ? "text-white" : "text-zinc-300"}`}>{t.title}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Logo (ou nome), texto e Explorar tudo */}
        <div key={active.key} className={`flex flex-col items-center text-center px-6 animate-[v2fade_0.4s_ease] ${list.length > 1 ? "pt-10" : "pt-14"}`}>
          {active.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={active.logoUrl} alt={active.title} className="max-h-[96px] max-w-[72%] object-contain drop-shadow-[0_4px_18px_rgba(0,0,0,0.55)]" />
          ) : (
            active.title.trim() && <p className="text-[30px] font-extrabold uppercase leading-[1.05] tracking-tight text-white drop-shadow-lg">{active.title}</p>
          )}
          {active.subtitle && <p className="mt-3 text-[13px] font-medium text-zinc-100 drop-shadow">{active.subtitle}</p>}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-5 h-10 px-6 rounded-[6px] bg-black/35 hover:bg-black/50 border border-white/25 text-[12.5px] font-semibold uppercase tracking-[0.18em] text-white"
          >
            Explorar tudo
          </button>
        </div>

        {/* Produtos da aba */}
        <div key={`row-${active.key}`} className="mt-9 flex gap-3 overflow-x-auto no-scrollbar px-4 overscroll-x-contain xds-row animate-[v2fade_0.4s_ease]">
          {active.products.slice(0, ROW_LIMIT).map((p) => (
            <V2PosterCard key={p.id} storeSlug={storeSlug} product={p} size="small" />
          ))}
        </div>
      </div>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={active.title || "Coleção"}>
            <button type="button" aria-label="Fechar" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/70" />
            <div className="relative w-full max-w-[560px] max-h-[85dvh] flex flex-col rounded-t-[12px] bg-[#111114] border-t border-white/10 overflow-hidden">
              <div className="shrink-0 flex items-start gap-3 px-4 pt-4 pb-3 border-b border-white/[0.06]">
                <div className="mr-auto min-w-0">
                  <p className="text-[18px] font-bold text-white leading-tight truncate">{active.title || "Coleção"}</p>
                  <p className="text-[12px] text-zinc-400 mt-0.5">
                    {active.products.length} {active.products.length === 1 ? "título" : "títulos"}
                  </p>
                </div>
                <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-[calc(28px+env(safe-area-inset-bottom,0px))]">
                <div className="grid grid-cols-3 gap-2.5">
                  {active.products.map((p) => (
                    <V2PosterCard key={p.id} storeSlug={storeSlug} product={p} size="small" className="w-full" />
                  ))}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
