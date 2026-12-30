"use client";

import { createPortal } from "react-dom";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { watchPayment } from "@/lib/orders/watch-payment";
import Link from "@/components/ui/PlainLink";
import { X, ShoppingBag, ShoppingCart, Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { createCheckoutSession } from "@/app/miniapp/[slug]/cart/actions";
import { PixPaymentModal } from "@/components/payments/PixPaymentModal";
import { useCart } from "@/components/miniapp/CartProvider";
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

/** Botão de carrinho dos cards: quadrado branco; vira um check quando o produto já está no carrinho */
export function XdsCartButton({ product, size = "md" }: { product: XdsProduct; size?: "sm" | "md" }) {
  const { items, addToCart } = useCart();
  const [added, setAdded] = useState(false);
  const inCart = added || items.some((i) => i.id === product.id);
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
      className={`shrink-0 ${size === "sm" ? "w-7 h-7 rounded-[6px]" : "w-8 h-8 rounded-[7px]"} flex items-center justify-center active:scale-95 transition ${
        inCart ? "bg-black/60 text-white ring-1 ring-white/25" : "xds-accent bg-white text-[#0d0e10] hover:bg-zinc-200"
      }`}
    >
      {inCart ? (
        <Check className={size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4"} strokeWidth={2.4} />
      ) : (
        <ShoppingCart className={size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4"} strokeWidth={2.2} />
      )}
    </button>
  );
}

/** Comprar direto do card: gera o PIX na hora; pago, abre a página do produto já liberada */
export function XdsBuyButton({ storeSlug, product, className = "", icon = true, withPrice = false, compact = false }: { storeSlug: string; product: XdsProduct; className?: string; /** Sem ícone nas janelas que sobem (botão estreito) */ icon?: boolean; /** Preço dentro do botão: "Comprar · R$ 10,00" */ withPrice?: boolean; /** Letra menor para cards estreitos (grade de 3 na janela da Coleção) */ compact?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pix, setPix] = useState<{ orderId: string; qrCode: string; qrCodeBase64: string; amount: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pix?.orderId) return;
    return watchPayment(async () => {
      try {
        const res = await fetch(`/api/orders/${pix.orderId}/status`);
        if (!res.ok) return false;
        const data = await res.json();
        if (data.status === "paid") {
          setOpen(false);
          router.push(href(storeSlug, product));
          return true;
        }
      } catch {}
      return false;
    });
  }, [pix?.orderId, router, storeSlug, product]);

  const buy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (pix) return setOpen(true);
    setBusy(true);
    setError(null);
    try {
      const r = await createCheckoutSession(storeSlug, [{ id: product.id, quantity: 1 }]);
      if (r.success && r.pix && r.orderId) {
        setPix({ orderId: r.orderId, qrCode: r.pix.qrCode, qrCodeBase64: r.pix.qrCodeBase64, amount: Number(product.price) });
        setOpen(true);
      } else setError(r.error || "Não foi possível gerar o PIX.");
    } catch {
      setError("Erro de conexão.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={buy}
        disabled={busy}
        title={error || undefined}
        className={`xds-accent h-8 rounded-[7px] bg-white text-[#0d0e10] font-bold flex items-center justify-center active:scale-[0.97] transition disabled:opacity-70 ${
          withPrice ? `whitespace-nowrap overflow-hidden ${compact ? "px-1 gap-[3px] text-[10.5px] tracking-[-0.02em]" : "px-1.5 gap-1 text-[11.5px] tracking-[-0.01em]"}` : "gap-1.5 text-[12.5px]"
        } ${className}`}
      >
        {busy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <>
            {icon && !withPrice && <ShoppingBag className="w-3.5 h-3.5 shrink-0" strokeWidth={2.3} />}
            {pix ? "Ver PIX" : error ? "Tentar de novo" : "Comprar"}
            {withPrice && !pix && !error && (
              <>
                <span aria-hidden="true" className="w-px h-3 bg-current opacity-25 shrink-0" />
                <span className="tabular-nums">{money(product.price)}</span>
              </>
            )}
          </>
        )}
      </button>
      <PixPaymentModal
        isOpen={open && Boolean(pix)}
        onClose={() => setOpen(false)}
        pixCode={pix?.qrCode}
        qrCodeBase64={pix?.qrCodeBase64}
        amount={pix?.amount}
        orderId={pix?.orderId}
        productTitle={product.title}
        status="pending"
      />
    </>
  );
}

/**
 * Card de produto do Tema XDs, sem título:
 * - "below": preço e carrinho no rodapé da capa (com degradê) e o botão Comprar largo embaixo
 * - "overlay": preço e carrinho pequeno por cima da capa, no rodapé (Top 15 e cards grandes)
 * - "plain": só a capa (fileira da Coleção)
 */
function XdsProductCard({
  storeSlug,
  product,
  widthClass,
  aspectClass,
  cover,
  variant = "below",
  radiusClass = "rounded-[8px]",
}: {
  storeSlug: string;
  product: XdsProduct;
  widthClass: string;
  aspectClass: string;
  cover?: React.ReactNode;
  variant?: "below" | "overlay" | "plain";
  /** Tema Star usa cantos mais leves */
  radiusClass?: string;
}) {
  return (
    <div className={`shrink-0 ${widthClass}`}>
      <div className={`relative w-full ${aspectClass} ${radiusClass} overflow-hidden bg-zinc-900 ring-1 ring-white/[0.06]`}>
        <Link href={href(storeSlug, product)} aria-label={product.title} className="absolute inset-0 block">
          <ProductCoverImage src={product.coverUrl} alt={product.title} aspectRatioClass="" className="w-full h-full object-cover" />
        </Link>
        {cover}
        {variant === "below" && (
          <>
            {/* Carrinho no canto superior; o preço vai para o botão Comprar */}
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[28%] bg-gradient-to-b from-black/45 to-transparent" />
            <span className="absolute top-2 right-2">
              <XdsCartButton product={product} size="sm" />
            </span>
          </>
        )}
        {variant === "overlay" && (
          <>
            {/* Degradê preto leve de baixo para cima, para o preço e o carrinho lerem bem sobre a capa */}
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[38%] bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-end justify-between gap-2 pointer-events-none">
              <span className="text-[13.5px] font-bold text-white drop-shadow">{money(product.price)}</span>
              <span className="pointer-events-auto">
                <XdsCartButton product={product} size="sm" />
              </span>
            </div>
          </>
        )}
      </div>
      {variant === "below" && (
        <>
          {/* Título entre a capa e o Comprar: sempre 1 linha (com "…"), para os botões ficarem alinhados */}
          <Link href={href(storeSlug, product)} className="mt-1.5 block truncate text-[11px] font-semibold leading-[1.35] text-zinc-100">
            {product.title}
          </Link>
          <XdsBuyButton storeSlug={storeSlug} product={product} className="mt-1.5 w-full" withPrice />
        </>
      )}
    </div>
  );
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
      <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-4 overscroll-x-contain xds-row">
        {products.map((p) => (
          <XdsProductCard
            key={p.id}
            storeSlug={storeSlug}
            product={p}
            widthClass={big ? "w-[58%] max-w-[300px]" : "w-[36%] max-w-[170px]"}
            aspectClass={big ? "aspect-[3/4]" : "aspect-[2/3]"}
            variant={big ? "overlay" : "below"}
          />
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
    // Mede no máximo uma vez por quadro (sem travar o dedo)
    let frame = 0;
    const measure = () => {
      frame = 0;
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
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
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
        className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory px-[16px] scroll-px-[16px] overscroll-x-contain xds-row"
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
/* Coleção: imagem de fundo, nome, subtítulo, "Ver mais" e os produtos      */
/* A fileira mostra só os 10 primeiros; "Ver mais" abre a lista completa.   */
/* ------------------------------------------------------------------ */
/** Quantos títulos a fileira da Coleção mostra; o resto aparece em "Ver mais" */
const COLLECTION_ROW_LIMIT = 10;

export function XdsCollection({ storeSlug, title, subtitle, coverUrl, products, boxed = false }: { storeSlug: string; title: string; subtitle: string | null; coverUrl: string | null; products: XdsProduct[]; /** Tema V2: a imagem preenche o bloco todo (em cima e atrás dos produtos), com linha em cima e embaixo */ boxed?: boolean }) {
  const [open, setOpen] = useState(false);
  if (products.length === 0) return null;
  const bg = coverUrl || products[0]?.bannerUrl || products[0]?.coverUrl || null;

  return (
    <section className={`w-full max-w-[560px] mx-auto ${boxed ? "relative overflow-hidden border-y border-white/[0.1] pb-5" : ""}`}>
      {boxed && bg && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={bg} alt="" aria-hidden="true" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover" />
          <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.35)_0%,rgba(0,0,0,0.25)_35%,rgba(0,0,0,0.6)_70%,rgba(0,0,0,0.78)_100%)]" />
        </>
      )}
      <div className="relative">
        <div className="relative h-[250px] overflow-hidden">
          {bg && !boxed && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bg}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover"
              // A imagem some aos poucos no fundo da página (sem faixa marcada onde ela acaba)
              style={{
                WebkitMaskImage: "linear-gradient(to bottom, #000 0%, #000 42%, rgba(0,0,0,0.75) 62%, rgba(0,0,0,0.35) 80%, transparent 100%)",
                maskImage: "linear-gradient(to bottom, #000 0%, #000 42%, rgba(0,0,0,0.75) 62%, rgba(0,0,0,0.35) 80%, transparent 100%)",
              }}
            />
          )}
          {/* Só um véu leve para o nome ficar legível */}
          <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/20 to-transparent" />
          <div className="relative h-full flex flex-col items-center justify-start pt-12 px-6 text-center">
            {title.trim() && <p className="text-[26px] font-extrabold uppercase leading-[1.05] tracking-tight text-white drop-shadow-lg">{title}</p>}
            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.3em] text-zinc-200">{subtitle || "Coleção"}</p>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="mt-5 h-10 px-6 rounded-[8px] bg-black/35 hover:bg-black/50 border border-white/25 text-[13px] font-semibold uppercase tracking-[0.15em] text-white"
            >
              Ver mais
            </button>
          </div>
        </div>
        <div className="relative -mt-16 flex gap-2.5 overflow-x-auto no-scrollbar px-4 overscroll-x-contain xds-row">
          {products.slice(0, COLLECTION_ROW_LIMIT).map((p) => (
            <XdsProductCard key={p.id} storeSlug={storeSlug} product={p} widthClass="w-[36%] max-w-[180px]" aspectClass="aspect-[2/3]" variant="plain" radiusClass={boxed ? "rounded-[4px]" : "rounded-[8px]"} />
          ))}
          {products.length > COLLECTION_ROW_LIMIT && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className={`shrink-0 w-[36%] max-w-[180px] aspect-[2/3] ${boxed ? "rounded-[4px]" : "rounded-[8px]"} border border-white/15 bg-white/[0.04] flex flex-col items-center justify-center gap-1.5 text-white`}
            >
              <span className="text-[13px] font-semibold uppercase tracking-[0.12em]">Ver mais</span>
              <span className="text-[11.5px] text-zinc-400">+{products.length - COLLECTION_ROW_LIMIT} {products.length - COLLECTION_ROW_LIMIT === 1 ? "título" : "títulos"}</span>
            </button>
          )}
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
                    <div key={p.id}>
                      {/* Igual à página inicial: carrinho no canto superior da capa e o preço dentro do Comprar */}
                      <div className="relative aspect-[2/3] rounded-[8px] overflow-hidden bg-zinc-900 ring-1 ring-white/[0.06]">
                        <Link href={href(storeSlug, p)} aria-label={p.title} className="absolute inset-0 block">
                          <ProductCoverImage src={p.coverUrl} alt={p.title} aspectRatioClass="" className="w-full h-full object-cover" />
                        </Link>
                        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[28%] bg-gradient-to-b from-black/45 to-transparent" />
                        <span className="absolute top-1.5 right-1.5">
                          <XdsCartButton product={p} size="sm" />
                        </span>
                      </div>
                      <Link href={href(storeSlug, p)} className="mt-1.5 block truncate text-[10.5px] font-semibold leading-[1.35] text-zinc-100">
                        {p.title}
                      </Link>
                      <XdsBuyButton storeSlug={storeSlug} product={p} className="mt-1 w-full" withPrice compact />
                    </div>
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
      <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-4 overscroll-x-contain xds-row">
        {products.map((p, i) => (
          <XdsProductCard
            key={p.id}
            storeSlug={storeSlug}
            product={p}
            widthClass="w-[62%] max-w-[300px]"
            aspectClass="aspect-[2/3]"
            variant="overlay"
            cover={
              <>
                {/* Emblema: canto superior esquerdo inteiro, fechado por um arco curvado para dentro (a capa avança sobre o canto) */}
                <svg aria-hidden="true" viewBox="0 0 100 150" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
                  <defs>
                    <linearGradient id={`xds-top-${i}`} x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor={`color-mix(in srgb, ${color} 45%, #02060a)`} />
                      <stop offset="1" stopColor={`color-mix(in srgb, ${color} 22%, #02060a)`} />
                    </linearGradient>
                  </defs>
                  <path d="M0,0 H40 A66,66 0 0,0 0,50 Z" fill={`url(#xds-top-${i})`} />
                  <path d="M40,0 A66,66 0 0,0 0,50" fill="none" stroke={`color-mix(in srgb, ${color} 55%, transparent)`} strokeWidth="1" vectorEffect="non-scaling-stroke" />
                </svg>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[5%] top-[3%] text-[27px] font-extrabold leading-none tracking-tight"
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
              </>
            }
          />
        ))}
      </div>
    </section>
  );
}
