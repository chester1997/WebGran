"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MoreHorizontal, ShoppingCart, Check, Info, Heart } from "lucide-react";
import { useCart } from "@/components/miniapp/CartProvider";
import { botScopedKey } from "@/lib/miniapp/current-bot";
import { ProductCoverImage } from "../studio/components/ProductCoverImage";
import { XdsBuyButton, type XdsProduct } from "../xds/XdsCards";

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
  const [added, setAdded] = useState(false);
  const inCart = added || items.some((i) => i.id === product.id);
  const size = small ? "w-8 h-8" : "w-9 h-9";
  const icon = small ? "w-[17px] h-[17px]" : "w-[19px] h-[19px]";
  return (
    <button
      type="button"
      aria-label={inCart ? "No carrinho" : "Adicionar ao carrinho"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (inCart) return;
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
        setAdded(true);
      }}
      className={`shrink-0 ${size} rounded-[8px] flex items-center justify-center active:scale-95 transition ${
        inCart ? "bg-white/15 text-white" : "text-white hover:bg-white/10"
      }`}
    >
      {inCart ? <Check className={`${icon} xds-accent-text text-[#3b82f6]`} strokeWidth={2.4} /> : <ShoppingCart className={icon} strokeWidth={2} />}
    </button>
  );
}

/** "..." no canto do card: Ver detalhes e Minha lista */
function V2CardMenu({ storeSlug, product }: { storeSlug: string; product: XdsProduct }) {
  const [open, setOpen] = useState(false);
  const [inList, setInList] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const key = botScopedKey(`webgran_favorites_${storeSlug}`, storeSlug);

  useEffect(() => {
    if (!open) return;
    try {
      const list = JSON.parse(localStorage.getItem(key) || "[]");
      setInList(Array.isArray(list) && list.some((i: { id: string }) => i.id === product.id));
    } catch {}
    const close = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open, key, product.id]);

  const toggleList = () => {
    try {
      let list: { id: string }[] = JSON.parse(localStorage.getItem(key) || "[]");
      if (!Array.isArray(list)) list = [];
      if (list.some((i) => i.id === product.id)) list = list.filter((i) => i.id !== product.id);
      else list.push({ id: product.id, slug: product.slug, title: product.title, price: Number(product.price), coverUrl: product.coverUrl } as never);
      localStorage.setItem(key, JSON.stringify(list));
      setInList(list.some((i) => i.id === product.id));
    } catch {}
    setOpen(false);
  };

  return (
    <div ref={ref} className="absolute top-2 right-2 z-10">
      <button
        type="button"
        aria-label="Mais opções"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="w-8 h-8 rounded-[8px] bg-black/35 backdrop-blur-sm flex items-center justify-center text-white active:scale-95"
      >
        <MoreHorizontal className="w-[18px] h-[18px]" strokeWidth={2.2} />
      </button>
      {open && (
        <div className="absolute right-0 mt-1.5 w-[150px] rounded-[10px] bg-[#1c1d21] border border-white/[0.1] shadow-[0_12px_28px_rgba(0,0,0,0.6)] py-1 text-[13px]">
          <Link href={href(storeSlug, product)} className="flex items-center gap-2 px-3 py-2 text-zinc-100 hover:bg-white/[0.06]">
            <Info className="w-4 h-4 text-zinc-400" /> Ver detalhes
          </Link>
          <button type="button" onClick={toggleList} className="w-full flex items-center gap-2 px-3 py-2 text-left text-zinc-100 hover:bg-white/[0.06]">
            <Heart className={`w-4 h-4 ${inList ? "fill-current xds-accent-text text-[#3b82f6]" : "text-zinc-400"}`} />
            {inList ? "Tirar da lista" : "Minha lista"}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Card de capa do V2 (grande e pequeno): cantos arredondados, "..." no alto,
 * título e subtítulo embaixo à esquerda, preço à esquerda e carrinho à direita.
 */
export function V2PosterCard({ storeSlug, product, size = "small", className = "" }: { storeSlug: string; product: V2Product; size?: "small" | "large"; className?: string }) {
  const big = size === "large";
  return (
    <div className={`relative shrink-0 ${className || (big ? "w-[62%] max-w-[300px]" : "w-[40%] max-w-[180px]")} ${big ? "aspect-[3/4]" : "aspect-[2/3]"} rounded-[14px] overflow-hidden bg-zinc-900 ring-1 ring-white/[0.06]`}>
      <Link href={href(storeSlug, product)} aria-label={product.title} className="absolute inset-0 block">
        <ProductCoverImage src={product.coverUrl || product.bannerUrl} alt={product.title} aspectRatioClass="" className="w-full h-full object-cover" />
      </Link>
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[22%] bg-gradient-to-b from-black/40 to-transparent" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/95 via-black/60 to-transparent" />
      <V2CardMenu storeSlug={storeSlug} product={product} />
      <div className={`absolute inset-x-0 bottom-0 pointer-events-none ${big ? "p-3" : "p-2.5"}`}>
        <span className={`block font-bold text-white leading-tight truncate ${big ? "text-[17px]" : "text-[13.5px]"}`}>{product.title}</span>
        {product.subtitle && <span className={`block mt-0.5 text-zinc-300 truncate ${big ? "text-[12.5px]" : "text-[11px]"}`}>{product.subtitle}</span>}
        <div className={`flex items-center justify-between gap-2 ${big ? "mt-2" : "mt-1.5"}`}>
          <span className={`font-bold text-white ${big ? "text-[15px]" : "text-[12.5px]"}`}>{money(product.price)}</span>
          <span className="pointer-events-auto -mr-1">
            <V2CartIcon product={product} small={!big} />
          </span>
        </div>
      </div>
    </div>
  );
}

/** Fileira de capas do V2 (cards pequenos ou grandes) */
export function V2PosterRow({ storeSlug, title, products, size = "small" }: { storeSlug: string; title: string; products: V2Product[]; size?: "small" | "large" }) {
  if (products.length === 0) return null;
  return (
    <section className="w-full max-w-[560px] mx-auto">
      <V2SectionTitle>{title}</V2SectionTitle>
      <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 overscroll-x-contain xds-row">
        {products.map((p) => (
          <V2PosterCard key={p.id} storeSlug={storeSlug} product={p} size={size} />
        ))}
      </div>
    </section>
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
        className="relative w-full h-[230px] rounded-[16px] overflow-hidden bg-[#141417] ring-1 ring-white/[0.07]"
      >
        {/* Imagens empilhadas: a do produto atual aparece, as outras somem (troca suave) */}
        {products.map((it, i) => (
          <span
            key={it.id}
            aria-hidden={i !== index}
            className="absolute inset-y-0 right-0 w-[64%] transition-opacity duration-700"
            style={{ opacity: i === index ? 1 : 0 }}
          >
            <ProductCoverImage src={it.bannerUrl || it.coverUrl} alt="" aspectRatioClass="" priority={i === 0} className="w-full h-full object-cover" />
          </span>
        ))}
        {/* Degradê da esquerda (cobre a imagem até o meio) e de baixo */}
        <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,#141417_0%,#141417_36%,rgba(20,20,23,0.85)_50%,rgba(20,20,23,0.25)_72%,transparent_100%)]" />
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#141417]/70 to-transparent" />

        <div key={p.id} className="relative h-full w-[64%] p-4 flex flex-col justify-center animate-[v2fade_0.5s_ease]">
          {(p.tag || p.subtitle) && (
            <span className="self-start mb-2 px-2 py-[3px] rounded-[5px] bg-white/[0.12] text-[10.5px] font-semibold uppercase tracking-wide text-zinc-100">
              {p.tag || p.subtitle}
            </span>
          )}
          <Link href={href(storeSlug, p)} className="text-[20px] font-extrabold leading-[1.1] text-white line-clamp-2">
            {p.title}
          </Link>
          {p.synopsis && <p className="mt-1.5 text-[12px] leading-snug text-zinc-400 line-clamp-3">{p.synopsis}</p>}
          <XdsBuyButton storeSlug={storeSlug} product={p} className="mt-3 self-start min-w-[130px]" withPrice compact />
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
    <section className="w-full max-w-[560px] mx-auto">
      <V2SectionTitle>{title}</V2SectionTitle>
      <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 overscroll-x-contain xds-row">
        {products.map((p, i) => (
          <Link
            key={p.id}
            href={href(storeSlug, p)}
            aria-label={`${i + 1}. ${p.title}`}
            className="relative shrink-0 w-[72%] max-w-[320px] aspect-[4/5] rounded-[16px] overflow-hidden bg-[#141417] ring-1 ring-white/[0.07]"
          >
            <ProductCoverImage src={p.coverUrl || p.bannerUrl} alt={p.title} aspectRatioClass="" priority={i < 2} className="w-full h-full object-cover" />
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[50%] bg-gradient-to-t from-[#0b0b0e] via-[#0b0b0e]/75 to-transparent" />
            <span className="absolute inset-x-0 bottom-0 p-3.5 flex items-end gap-3">
              <span className="shrink-0 text-[78px] font-black leading-[0.78] tracking-[-0.06em] text-white drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)]">{i + 1}</span>
              <span className="min-w-0 pb-0.5">
                <span className="block text-[16px] font-bold leading-tight text-white line-clamp-2">{p.title}</span>
                <span className="mt-1.5 flex items-center gap-1.5 min-w-0">
                  {p.tag && <span className="shrink-0 px-1.5 py-[2px] rounded-[4px] bg-white/[0.16] text-[10px] font-semibold uppercase tracking-wide text-white">{p.tag}</span>}
                  <span className="truncate text-[12px] text-zinc-400">{[p.subtitle, money(p.price)].filter(Boolean).join(" · ")}</span>
                </span>
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
