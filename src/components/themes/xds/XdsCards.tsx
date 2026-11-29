"use client";

import { createPortal } from "react-dom";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { ProductCoverImage } from "../studio/components/ProductCoverImage";

/** Produto mínimo usado pelas seções do Tema XDs */
export interface XdsProduct {
  id: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  bannerUrl?: string | null;
  price: string | number;
}

const money = (v: string | number) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
const href = (storeSlug: string, p: XdsProduct) => `/miniapp/${storeSlug}/product/${p.slug}`;

export function XdsSectionTitle({ children }: { children: React.ReactNode }) {
  if (typeof children === "string" && !children.trim()) return null;
  return <h2 className="px-4 mb-2.5 text-[19px] font-semibold tracking-tight text-white">{children}</h2>;
}

/* ------------------------------------------------------------------ */
/* Fileira de capas: cards pequenos (Minha lista) ou grandes (Adicionados) */
/* ------------------------------------------------------------------ */
export function XdsPosterRow({ storeSlug, title, products, size = "small" }: { storeSlug: string; title: string; products: XdsProduct[]; size?: "small" | "large" }) {
  if (products.length === 0) return null;
  const big = size === "large";
  return (
    <section className="w-full max-w-[560px] mx-auto">
      <XdsSectionTitle>{title}</XdsSectionTitle>
      <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-4 snap-x snap-mandatory scroll-px-4">
        {products.map((p) => (
          <Link
            key={p.id}
            href={href(storeSlug, p)}
            className={`snap-start shrink-0 block rounded-[8px] overflow-hidden bg-zinc-900 ring-1 ring-white/[0.06] active:scale-[0.98] transition-transform ${
              big ? "w-[58%] max-w-[300px] aspect-[3/4]" : "w-[31%] max-w-[160px] aspect-[2/3]"
            }`}
          >
            <ProductCoverImage src={p.coverUrl} alt={p.title} aspectRatioClass="" className="w-full h-full object-cover" />
          </Link>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Destaque: cards grandes que passam sozinhos, com os vizinhos aparecendo */
/* ------------------------------------------------------------------ */
export function XdsFeatured({ storeSlug, products, seconds = 5 }: { storeSlug: string; products: XdsProduct[]; seconds?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const paused = useRef(false);

  const goTo = useCallback((i: number) => {
    const el = ref.current;
    if (!el) return;
    const card = el.children[i] as HTMLElement | undefined;
    if (!card) return;
    el.scrollTo({ left: card.offsetLeft - (el.clientWidth - card.clientWidth) / 2, behavior: "smooth" });
  }, []);

  // Acompanha qual card está no centro
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const center = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      let bestDist = Infinity;
      Array.from(el.children).forEach((c, i) => {
        const card = c as HTMLElement;
        const d = Math.abs(card.offsetLeft + card.clientWidth / 2 - center);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      setIndex(best);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Troca automática
  useEffect(() => {
    if (products.length < 2) return;
    const ms = Math.min(30, Math.max(2, seconds)) * 1000;
    const t = setInterval(() => {
      if (paused.current || document.hidden) return;
      goTo((index + 1) % products.length);
    }, ms);
    return () => clearInterval(t);
  }, [index, products.length, seconds, goTo]);

  if (products.length === 0) return null;

  const pause = () => {
    paused.current = true;
  };
  const resume = () => {
    window.setTimeout(() => {
      paused.current = false;
    }, 2500);
  };

  return (
    <section className="w-full max-w-[560px] mx-auto">
      <div
        ref={ref}
        onTouchStart={pause}
        onTouchEnd={resume}
        onMouseEnter={pause}
        onMouseLeave={resume}
        className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory px-[16px] scroll-px-[16px]"
      >
        {products.map((p, i) => (
          <Link
            key={p.id}
            href={href(storeSlug, p)}
            aria-label={p.title}
            className="relative snap-center shrink-0 w-[calc(100%-32px)] aspect-[3/4] rounded-[12px] overflow-hidden bg-zinc-900 ring-1 ring-white/[0.08]"
          >
            <ProductCoverImage src={p.coverUrl || p.bannerUrl} alt={p.title} aspectRatioClass="" priority={i === 0} className="w-full h-full object-cover" />
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
            <span className="absolute inset-x-0 bottom-0 p-4 text-center">
              <span className="block text-[21px] font-extrabold uppercase tracking-wide text-white leading-tight line-clamp-2 drop-shadow">{p.title}</span>
              <span className="block mt-1.5 text-[13px] text-zinc-200">{money(p.price)}</span>
            </span>
          </Link>
        ))}
      </div>
      {products.length > 1 && (
        <div className="flex justify-center gap-1.5 mt-2.5" aria-hidden="true">
          {products.map((p, i) => (
            <span key={p.id} className={`h-1 rounded-full transition-all ${i === index ? "w-4 bg-white" : "w-1 bg-white/30"}`} />
          ))}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Coleção: imagem de fundo, nome, subtítulo, "Detalhes" e os produtos     */
/* ------------------------------------------------------------------ */
export function XdsCollection({ storeSlug, title, subtitle, coverUrl, products }: { storeSlug: string; title: string; subtitle: string | null; coverUrl: string | null; products: XdsProduct[] }) {
  const [open, setOpen] = useState(false);
  if (products.length === 0) return null;
  const bg = coverUrl || products[0]?.bannerUrl || products[0]?.coverUrl || null;

  return (
    <section className="w-full max-w-[560px] mx-auto">
      <div className="relative">
        <div className="relative h-[250px] overflow-hidden">
          {bg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bg} alt="" aria-hidden="true" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover" />
          )}
          <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/40 to-[#0d0e10]" />
          <div className="relative h-full flex flex-col items-center justify-start pt-12 px-6 text-center">
            {title.trim() && <p className="text-[26px] font-extrabold uppercase leading-[1.05] tracking-tight text-white drop-shadow-lg">{title}</p>}
            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.3em] text-zinc-200">{subtitle || "Coleção"}</p>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="mt-5 h-10 px-6 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-[13px] font-semibold uppercase tracking-[0.15em] text-white"
            >
              Detalhes
            </button>
          </div>
        </div>
        <div className="relative -mt-16 flex gap-2.5 overflow-x-auto no-scrollbar px-4 snap-x snap-mandatory scroll-px-4">
          {products.map((p) => (
            <Link key={p.id} href={href(storeSlug, p)} className="snap-start shrink-0 w-[36%] max-w-[180px] aspect-[2/3] rounded-[8px] overflow-hidden bg-zinc-900 ring-1 ring-white/[0.08] shadow-xl">
              <ProductCoverImage src={p.coverUrl} alt={p.title} aspectRatioClass="" className="w-full h-full object-cover" />
            </Link>
          ))}
        </div>
      </div>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title.trim() || subtitle || "Coleção"}>
            <button type="button" aria-label="Fechar" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/70" />
            <div className="relative w-full max-w-[560px] max-h-[85dvh] flex flex-col rounded-t-[16px] bg-[#141518] border-t border-white/10 overflow-hidden">
              {/* Nome e X fixos; só os produtos rolam por baixo */}
              <div className="shrink-0 flex items-start gap-3 px-4 pt-4 pb-3 border-b border-white/[0.06] bg-[#141518]">
                <div className="mr-auto min-w-0">
                  <p className="text-[18px] font-bold text-white leading-tight">{title.trim() || subtitle || "Coleção"}</p>
                  <p className="text-[12px] text-zinc-400 mt-0.5">
                    {subtitle || "Coleção"} · {products.length} {products.length === 1 ? "título" : "títulos"}
                  </p>
                </div>
                <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-[calc(28px+env(safe-area-inset-bottom,0px))]">
                <div className="grid grid-cols-3 gap-2.5">
                  {products.map((p) => (
                    <Link key={p.id} href={href(storeSlug, p)} className="block">
                      <span className="block aspect-[2/3] rounded-[8px] overflow-hidden bg-zinc-900 ring-1 ring-white/[0.06]">
                        <ProductCoverImage src={p.coverUrl} alt={p.title} aspectRatioClass="" className="w-full h-full object-cover" />
                      </span>
                      <span className="block mt-1.5 text-[11.5px] font-medium text-zinc-200 leading-tight line-clamp-2">{p.title}</span>
                      <span className="block text-[11px] text-zinc-500">{money(p.price)}</span>
                    </Link>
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

/* ------------------------------------------------------------------ */
/* Top 15: cards maiores com o emblema do número no canto da capa         */
/* ------------------------------------------------------------------ */
export function XdsTop15({ storeSlug, title, products, badgeColor }: { storeSlug: string; title: string; products: XdsProduct[]; badgeColor: string }) {
  if (products.length === 0) return null;
  const color = /^#[0-9a-f]{6}$/i.test(badgeColor) ? badgeColor : "#3B82F6";
  return (
    <section className="w-full max-w-[560px] mx-auto">
      <XdsSectionTitle>{title}</XdsSectionTitle>
      <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-4 snap-x snap-mandatory scroll-px-4">
        {products.map((p, i) => (
          <Link
            key={p.id}
            href={href(storeSlug, p)}
            className="relative snap-start shrink-0 w-[62%] max-w-[300px] aspect-[2/3] rounded-[10px] overflow-hidden bg-zinc-900 ring-1 ring-white/[0.08]"
          >
            <ProductCoverImage src={p.coverUrl} alt={p.title} aspectRatioClass="" className="w-full h-full object-cover" />
            {/* Emblema: canto superior esquerdo inteiro, fechado por um arco curvado para dentro (a capa avança sobre o canto) */}
            <svg aria-hidden="true" viewBox="0 0 100 150" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <linearGradient id={`xds-top-${i}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor={`color-mix(in srgb, ${color} 45%, #02060a)`} />
                  <stop offset="1" stopColor={`color-mix(in srgb, ${color} 22%, #02060a)`} />
                </linearGradient>
              </defs>
              <path d="M0,0 H50 A84,84 0 0,0 0,62 Z" fill={`url(#xds-top-${i})`} />
              <path d="M50,0 A84,84 0 0,0 0,62" fill="none" stroke={`color-mix(in srgb, ${color} 55%, transparent)`} strokeWidth="1" vectorEffect="non-scaling-stroke" />
            </svg>
            <span
              aria-hidden="true"
              className="absolute left-[6.5%] top-[3.5%] text-[34px] font-extrabold leading-none tracking-tight"
              style={{
                backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${color} 40%, #fff) 0%, ${color} 100%)`,
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
                filter: `drop-shadow(0 0 5px color-mix(in srgb, ${color} 60%, transparent))`,
              }}
            >
              {i + 1}
            </span>
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[38%] bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
            <span className="absolute inset-x-0 bottom-0 p-3">
              <span className="block text-[14px] font-bold text-white leading-tight line-clamp-2">{p.title}</span>
              <span className="block mt-1 text-[12px] text-zinc-300">{money(p.price)}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
