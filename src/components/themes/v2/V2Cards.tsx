"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "@/components/ui/PlainLink";
import { ShoppingCart, Check } from "lucide-react";
import { useCart } from "@/components/miniapp/CartProvider";
import { ProductCoverImage } from "../studio/components/ProductCoverImage";
import { XdsBuyButton, type XdsProduct } from "../xds/XdsCards";
import { V2RowArrows } from "./V2RowArrows";

/** Produto das seções do Tema V2: o do XDs + subtítulo (categoria), etiqueta e sinopse */
export interface V2Product extends XdsProduct {
  /** Linha abaixo do título (nome da categoria) */
  subtitle?: string | null;
  /** Etiqueta do produto (Dublado, Lançamento...) */
  tag?: string | null;
  synopsis?: string | null;
}

const money = (v: string | number) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
const href = (storeSlug: string, p: XdsProduct) => `/miniapp/${storeSlug}/product/${p.slug}`;

export function V2SectionTitle({ children }: { children: React.ReactNode }) {
  if (typeof children === "string" && !children.trim()) return null;
  return <h2 className="px-4 mb-3 text-[19px] font-bold tracking-tight text-white">{children}</h2>;
}

/** Carrinho do rodapé do card: ícone simples; vira um check quando o produto já está no carrinho */
function V2CartIcon({ product, small }: { product: XdsProduct; small?: boolean }) {
  const { items, addToCart } = useCart();
  // Ao tocar: adiciona, mostra um check com um "pulo" rápido e volta ao carrinho normal
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(false), 1100);
    return () => window.clearTimeout(t);
  }, [flash]);
  const size = small ? "w-8 h-8" : "w-9 h-9";
  const icon = small ? "w-[17px] h-[17px]" : "w-[19px] h-[19px]";
  return (
    <button
      type="button"
      aria-label="Adicionar ao carrinho"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setFlash(true);
        if (items.some((i) => i.id === product.id)) return;
        const price = Number(product.price);
        addToCart({
          id: String(product.id),
          slug: String(product.slug || ""),
          title: String(product.title || "Produto"),
          price: Number.isFinite(price) ? Math.max(0, price) : 0,
          quantity: 1,
          coverUrl: product.coverUrl || product.bannerUrl || null,
          storeId: "",
        });
      }}
      className={`shrink-0 ${size} rounded-[8px] flex items-center justify-center text-white hover:bg-white/10 active:scale-90 transition`}
    >
      {flash ? (
        <Check key="ok" className={`${icon} xds-accent-text text-[#3b82f6] animate-[v2pop_0.45s_cubic-bezier(0.3,1.6,0.5,1)]`} strokeWidth={2.6} />
      ) : (
        <ShoppingCart key="cart" className={`${icon} xds-accent-text animate-[v2in_0.25s_ease]`} strokeWidth={2} />
      )}
      <style>{`@keyframes v2pop{0%{transform:scale(0.3);opacity:0}60%{transform:scale(1.35);opacity:1}100%{transform:scale(1)}}@keyframes v2in{from{transform:scale(0.7);opacity:0}to{transform:none;opacity:1}}`}</style>
    </button>
  );
}

/**
 * Card de capa do V2 (grande e pequeno): cantos arredondados,
 * título e subtítulo embaixo à esquerda, preço à esquerda e carrinho à direita.
 */
export function V2PosterCard({ storeSlug, product, size = "small", className = "" }: { storeSlug: string; product: V2Product; size?: "small" | "large" | "glass" | "wide"; className?: string }) {
  if (size === "glass") return <V2GlassCard storeSlug={storeSlug} product={product} className={className} />;
  const wide = size === "wide";
  const big = size === "large" || wide;
  // grande: capa em pé esticada (2:3); pequeno: 3 por tela; horizontal: 16:9 com a imagem do banner
  const width = wide ? "w-[80%] max-w-[400px]" : big ? "w-[60%] max-w-[290px]" : "w-[calc((100%-24px)/3.15+2px)] max-w-[172px]";
  const mask = wide
    ? "linear-gradient(to bottom, #000 0%, #000 50%, rgba(0,0,0,0.6) 78%, rgba(0,0,0,0.25) 100%)"
    : "linear-gradient(to bottom, #000 0%, #000 42%, rgba(0,0,0,0.55) 66%, transparent 90%)";
  return (
    <div className={`relative shrink-0 ${className || width} ${wide ? "aspect-[16/9]" : "aspect-[2/3]"} rounded-[6px] overflow-hidden bg-[#0b0b0e]`}>
      {wide && product.tag && (
        <span className="pointer-events-none absolute z-10 top-2 left-2 px-1.5 py-[2px] rounded-[4px] bg-black/55 backdrop-blur-sm text-[10px] font-bold uppercase tracking-wide text-white">
          {product.tag}
        </span>
      )}
      <Link href={href(storeSlug, product)} aria-label={product.title} className="absolute inset-0 block" style={{ WebkitMaskImage: mask, maskImage: mask }}>
        <ProductCoverImage src={wide ? product.bannerUrl || product.coverUrl : product.coverUrl || product.bannerUrl} alt={product.title} aspectRatioClass="" className="w-full h-full object-cover" />
      </Link>
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-[linear-gradient(to_top,rgba(11,11,14,0.85)_0%,rgba(11,11,14,0.4)_55%,transparent_100%)]" />
      {wide ? (
        <div className="absolute inset-x-0 bottom-0 pointer-events-none p-3 flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold text-white leading-tight truncate">{product.title}</span>
            {product.subtitle && <span className="block mt-0.5 text-[11.5px] text-zinc-400 truncate">{product.subtitle}</span>}
          </div>
          <span className="shrink-0 text-[15px] font-bold text-white">{money(product.price)}</span>
          <span className="pointer-events-auto shrink-0 -mr-1">
            <V2CartIcon product={product} />
          </span>
        </div>
      ) : (
      <div className={`absolute inset-x-0 bottom-0 pointer-events-none ${big ? "p-3" : "p-2.5"}`}>
        <span className={`block font-semibold text-white leading-tight truncate ${big ? "text-[14px]" : "text-[11px]"}`}>{product.title}</span>
        {product.subtitle && <span className={`block mt-0.5 text-zinc-400 truncate ${big ? "text-[11.5px]" : "text-[10px]"}`}>{product.subtitle}</span>}
        <div className={`flex items-center justify-between gap-2 ${big ? "mt-2" : "mt-1.5"}`}>
          <span className={`font-bold text-white ${big ? "text-[15px]" : "text-[12.5px]"}`}>{money(product.price)}</span>
          <span className="pointer-events-auto -mr-1">
            <V2CartIcon product={product} small={!big} />
          </span>
        </div>
      </div>
      )}
    </div>
  );
}

/**
 * Card "vidro" do V2: capa inteira; a faixa de baixo é a própria capa desfocada (vidro fosco), com o nome em até 2 linhas.
 * Na divisa entre a capa e o vidro: o preço à esquerda (sem fundo) e o carrinho quadrado à direita.
 * O vidro é uma cópia desfocada e bem ampliada da capa (não backdrop-filter), então chega até a borda sem falha.
 */
const GLASS_TOP = 68; // % da altura onde começa o vidro
function V2GlassCard({ storeSlug, product, className = "" }: { storeSlug: string; product: V2Product; className?: string }) {
  const src = product.coverUrl || product.bannerUrl;
  return (
    <div className={`relative shrink-0 ${className || "w-[46%] max-w-[210px]"} aspect-[5/7] rounded-[6px] overflow-hidden bg-[#141417] isolate`}>
      <Link href={href(storeSlug, product)} aria-label={product.title} className="absolute inset-0 block">
        <ProductCoverImage src={src} alt={product.title} aspectRatioClass="" className="w-full h-full object-cover" />
      </Link>
      {/* Vidro: a mesma capa ampliada e desfocada (as bordas do desfoque ficam fora do card), só na faixa de baixo */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ clipPath: `inset(${GLASS_TOP}% 0 0 0)` }}>
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="absolute inset-0 w-full h-full object-cover scale-[1.6] origin-center blur-[12px]" />
        )}
        <span className="absolute inset-0 bg-[rgba(10,10,12,0.55)]" />
      </span>
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-px bg-white/[0.14]" style={{ top: `${GLASS_TOP}%` }} />
      {product.tag && (
        <span className="pointer-events-none absolute top-2 left-2 px-1.5 py-[2px] rounded-[4px] bg-black/55 backdrop-blur-sm text-[9.5px] font-bold uppercase tracking-wide text-white">
          {product.tag}
        </span>
      )}
      {/* Divisa: preço (sem fundo) à esquerda e carrinho quadrado à direita */}
      <span
        className="pointer-events-none absolute left-2.5 -translate-y-1/2 text-[16px] font-extrabold leading-none tracking-tight text-white whitespace-nowrap [text-shadow:0_1px_8px_rgba(0,0,0,0.85),0_0_2px_rgba(0,0,0,0.6)]"
        style={{ top: `${GLASS_TOP}%` }}
      >
        {money(product.price)}
      </span>
      <span className="absolute right-2 -translate-y-1/2 rounded-[7px] bg-[#141417]/80 backdrop-blur-sm border border-white/15 overflow-hidden" style={{ top: `${GLASS_TOP}%` }}>
        <V2CartIcon product={product} small />
      </span>
      {/* Nome no vidro, até 2 linhas */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 px-2.5 pb-2.5 flex items-end" style={{ top: `calc(${GLASS_TOP}% + 18px)` }}>
        <span className="block w-full text-[11.5px] font-semibold leading-[1.3] text-zinc-100 line-clamp-2">{product.title}</span>
      </div>
    </div>
  );
}

/** Fileira de capas do V2 (cards pequenos, grandes ou com vidro) */
export function V2PosterRow({ storeSlug, title, products, size = "small" }: { storeSlug: string; title: string; products: V2Product[]; size?: "small" | "large" | "glass" | "wide" }) {
  if (products.length === 0) return null;
  return (
    <V2RowArrows>
      <section className="w-full max-w-[560px] mx-auto">
        <V2SectionTitle>{title}</V2SectionTitle>
        <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 overscroll-x-contain xds-row">
          {products.map((p) => (
            <V2PosterCard key={p.id} storeSlug={storeSlug} product={p} size={size} />
          ))}
        </div>
      </section>
    </V2RowArrows>
  );
}

/**
 * Destaque do V2: um card só, com a imagem à direita sumindo num degradê escuro;
 * à esquerda, etiqueta, título, sinopse e Comprar. Troca sozinho a cada N segundos (sem setas nem bolinhas);
 * dá para passar com o dedo também.
 */
export function V2Featured({ storeSlug, products, seconds = 5 }: { storeSlug: string; products: V2Product[]; seconds?: number }) {
  const [index, setIndex] = useState(0);
  const paused = useRef(false);
  const touchX = useRef<number | null>(null);
  const count = products.length;

  useEffect(() => {
    if (count < 2) return;
    const ms = Math.min(30, Math.max(2, seconds)) * 1000;
    const t = setInterval(() => {
      if (paused.current || document.hidden) return;
      setIndex((i) => (i + 1) % count);
    }, ms);
    return () => clearInterval(t);
  }, [count, seconds, index]);

  if (count === 0) return null;
  const p = products[Math.min(index, count - 1)];

  return (
    <section className="w-full max-w-[560px] mx-auto px-4">
      <div
        onTouchStart={(e) => {
          paused.current = true;
          touchX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          const end = e.changedTouches[0]?.clientX;
          if (start != null && end != null && Math.abs(end - start) > 40 && count > 1) {
            setIndex((i) => (end < start ? (i + 1) % count : (i - 1 + count) % count));
          }
          touchX.current = null;
          window.setTimeout(() => (paused.current = false), 2500);
        }}
        className="relative w-full h-[280px] rounded-[6px] overflow-hidden bg-[#0b0b0e]"
      >
        {/* Imagens empilhadas: a do produto atual aparece, as outras somem (troca suave) */}
        {products.map((it, i) => (
          <span
            key={it.id}
            aria-hidden={i !== index}
            className="absolute inset-y-0 right-0 w-[78%] transition-opacity duration-700"
            style={{
              opacity: i === index ? 1 : 0,
              // A imagem some aos poucos para a esquerda e para baixo, no fundo da página (sem linha onde ela acaba)
              WebkitMaskImage: "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.25) 18%, rgba(0,0,0,0.7) 38%, #000 60%), linear-gradient(to top, transparent 0%, #000 35%)",
              WebkitMaskComposite: "source-in",
              maskImage: "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.25) 18%, rgba(0,0,0,0.7) 38%, #000 60%), linear-gradient(to top, transparent 0%, #000 35%)",
              maskComposite: "intersect",
            }}
          >
            <ProductCoverImage src={it.bannerUrl || it.coverUrl} alt="" aspectRatioClass="" priority={i === 0} className="w-full h-full object-cover object-center" />
          </span>
        ))}
        {/* Véu leve atrás do texto, para ler bem sobre a parte da imagem que ainda aparece */}
        <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,rgba(11,11,14,0.55)_0%,rgba(11,11,14,0.3)_45%,transparent_70%)]" />

        <div key={p.id} className="relative h-full w-[64%] p-4 pb-4 flex flex-col animate-[v2fade_0.5s_ease]">
          {(p.tag || p.subtitle) && (
            <span className="self-start mt-auto mb-2 px-2 py-[3px] rounded-[5px] bg-white/[0.12] text-[10.5px] font-semibold uppercase tracking-wide text-zinc-100">
              {p.tag || p.subtitle}
            </span>
          )}
          <Link href={href(storeSlug, p)} className={`text-[16px] font-extrabold leading-[1.15] text-white line-clamp-2 ${p.tag || p.subtitle ? "" : "mt-auto"}`}>
            {p.title}
          </Link>
          {p.synopsis && <p className="mt-1.5 text-[12px] leading-snug text-zinc-400 line-clamp-3">{p.synopsis}</p>}
          <XdsBuyButton storeSlug={storeSlug} product={p} className="mt-auto self-start min-w-[130px]" withPrice compact />
        </div>
      </div>
      <style>{`@keyframes v2fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}`}</style>
    </section>
  );
}

/**
 * Top 15 do V2: cards escuros grandes, número enorme embaixo à esquerda,
 * título ao lado do número e, abaixo, a etiqueta e a categoria. Sem "Mostrar mais".
 */
export function V2Top15({ storeSlug, title, products }: { storeSlug: string; title: string; products: V2Product[] }) {
  if (products.length === 0) return null;
  return (
    <V2RowArrows>
    <section className="w-full max-w-[560px] mx-auto">
      <V2SectionTitle>{title}</V2SectionTitle>
      <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 overscroll-x-contain xds-row">
        {products.map((p, i) => (
          <Link
            key={p.id}
            href={href(storeSlug, p)}
            aria-label={`${i + 1}. ${p.title}`}
            className="relative shrink-0 w-[72%] max-w-[320px] aspect-[4/5] rounded-[6px] overflow-hidden bg-[#0b0b0e]"
          >
            <span className="absolute inset-0 block" style={{ WebkitMaskImage: "linear-gradient(to bottom, #000 0%, #000 42%, rgba(0,0,0,0.55) 66%, transparent 90%)", maskImage: "linear-gradient(to bottom, #000 0%, #000 42%, rgba(0,0,0,0.55) 66%, transparent 90%)" }}>
              <ProductCoverImage src={p.coverUrl || p.bannerUrl} alt={p.title} aspectRatioClass="" priority={i < 2} className="w-full h-full object-cover" />
            </span>
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[55%] bg-[linear-gradient(to_top,rgba(11,11,14,0.85)_0%,rgba(11,11,14,0.4)_55%,transparent_100%)]" />
            {/* Número e texto com a mesma altura: o título (até 2 linhas) começa no topo do número e a etiqueta fecha na base */}
            <span className="absolute inset-x-0 bottom-0 p-3.5 flex items-stretch gap-3">
              <span className="shrink-0 h-[66px] flex items-end text-[90px] font-black leading-[0.73] tracking-[-0.06em] text-white drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)]">{i + 1}</span>
              <span className="min-w-0 h-[66px] flex flex-col justify-between">
                <span className="block text-[14px] font-extrabold uppercase leading-[1.12] text-white line-clamp-2">{p.title}</span>
                <span className="flex items-center gap-1.5 min-w-0">
                  {p.tag && <span className="shrink-0 px-1.5 py-[2px] rounded-[4px] bg-white/[0.16] text-[10px] font-semibold uppercase tracking-wide text-white">{p.tag}</span>}
                  <span className="truncate text-[12px] text-zinc-400">{[p.subtitle, money(p.price)].filter(Boolean).join(" · ")}</span>
                </span>
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
    </V2RowArrows>
  );
}
