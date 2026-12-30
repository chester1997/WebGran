"use client";

import { botScopedKey } from "@/lib/miniapp/current-bot";
import { SeasonPicker, useSeasons } from "@/components/themes/shared/SeasonPicker";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { watchPayment } from "@/lib/orders/watch-payment";
import Link from "@/components/ui/PlainLink";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowLeft, Share2, Film, Plus, Check, Play, Lock, Loader2, X, Send, Heart, ShoppingCart, Banknote } from "lucide-react";
import { useCart } from "@/components/miniapp/CartProvider";
import { getProductBadge } from "@/lib/product-badge";
import { CardBuyButton } from "@/components/payments/CardPaymentSheet";
import { ProductCoverImage } from "../studio/components/ProductCoverImage";
import { createCheckoutSession } from "@/app/miniapp/[slug]/cart/actions";
import { PixPaymentModal } from "@/components/payments/PixPaymentModal";
import { splitTitle } from "./split-title";

export interface XdsProductData {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  shortDescription: string | null;
  coverUrl: string | null;
  bannerUrl: string | null;
  price: number;
  badge?: string | null;
  duration?: string | null;
  deliveryType?: string | null;
  category?: { name: string } | null;
}

export interface XdsEpisode {
  id: string;
  title: string;
  durationSeconds: number | null;
  /** Temporada (1ª se vazio) */
  season?: number;
}

export interface XdsSuggestion {
  id: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  price: number;
}

const money = (v: number) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;

function minutes(secs: number | null) {
  if (!secs || secs <= 0) return null;
  const m = Math.max(1, Math.round(secs / 60));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m} min`;
}

export function XdsProductClient({
  storeSlug,
  product,
  hasAccess,
  accessId,
  botUsername,
  shareUrl: sharedUrl,
  episodes,
  trailer,
  suggestions,
  variant = "xds",
  brandName = null,
}: {
  storeSlug: string;
  product: XdsProductData;
  hasAccess: boolean;
  accessId: string | null;
  botUsername: string | null;
  shareUrl?: string;
  episodes: XdsEpisode[];
  trailer: { playbackUrl: string; directUrl: string } | null;
  suggestions: XdsSuggestion[];
  /** "v2": Tema V2 (em desenvolvimento) — topo com a imagem curva e o play no meio */
  variant?: "xds" | "v2";
  /** Nome no alto da página (Tema V2) */
  brandName?: string | null;
}) {
  const v2 = variant === "v2";
  const { items: cartItems, addToCart } = useCart();
  const inCart = cartItems.some((i) => i.id === product.id);
  const router = useRouter();
  const { seasons, counts, season, setSeason, visible: seasonEpisodes } = useSeasons(episodes);
  const [tab, setTab] = useState<"entrega" | "sugestoes">("entrega");
  const [inList, setInList] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showTrailer, setShowTrailer] = useState(false);
  const [access, setAccess] = useState(hasAccess);
  const [currentAccessId, setCurrentAccessId] = useState<string | null>(accessId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pix, setPix] = useState<{ orderId: string; qrCode: string; qrCodeBase64: string; amount: number } | null>(null);
  const [pixOpen, setPixOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const deliveryRef = useRef<HTMLDivElement>(null);

  const favoritesKey = botScopedKey(`webgran_favorites_${storeSlug}`, storeSlug);
  const isVideo = product.deliveryType === "product_video";

  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem(favoritesKey) || "[]");
      if (Array.isArray(list)) setInList(list.some((i: any) => i.id === product.id));
    } catch {}
  }, [favoritesKey, product.id]);

  // Pagamento PIX: confere até ser aprovado e libera a entrega
  useEffect(() => {
    if (!pix?.orderId || access) return;
    return watchPayment(async () => {
      try {
        const res = await fetch(`/api/orders/${pix.orderId}/status`);
        if (!res.ok) return false;
        const data = await res.json();
        if (data.status === "paid") {
          setAccess(true);
          setPix(null);
          setPixOpen(false);
          if (data.accesses?.[0]?.id) setCurrentAccessId(data.accesses[0].id);
          router.refresh();
          return true;
        }
      } catch {}
      return false;
    });
  }, [pix?.orderId, access, router]);

  const openLink = (url: string) => {
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink && url.includes("t.me")) tg.openTelegramLink(url);
    else if (tg?.openLink) tg.openLink(url);
    else window.open(url, "_blank", "noopener,noreferrer");
  };

  const buy = async () => {
    if (pix) return setPixOpen(true);
    setBusy(true);
    setError(null);
    try {
      const r = await createCheckoutSession(storeSlug, [{ id: product.id, quantity: 1 }]);
      if (r.success && r.pix && r.orderId) {
        setPix({ orderId: r.orderId, qrCode: r.pix.qrCode, qrCodeBase64: r.pix.qrCodeBase64, amount: Number(product.price) });
        setPixOpen(true);
      } else setError(r.error || "Não foi possível gerar o pagamento agora.");
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  const openTelegramAccess = async () => {
    if (!currentAccessId) return router.push(`/miniapp/${storeSlug}/accesses`);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/telegram/access/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessId: currentAccessId, storeSlug }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.destinationUrl) setError(data.error || data.message || "Acesso indisponível no momento.");
      else openLink(data.destinationUrl);
    } catch {
      setError("Erro de conexão ao abrir o acesso.");
    } finally {
      setBusy(false);
    }
  };

  const watch = () => {
    if (isVideo && episodes[0]) router.push(`/miniapp/${storeSlug}/video/${episodes[0].id}?productId=${product.id}`);
    else if (isVideo) router.push(`/miniapp/${storeSlug}/accesses`);
    else openTelegramAccess();
  };

  const toggleList = () => {
    try {
      let list: any[] = JSON.parse(localStorage.getItem(favoritesKey) || "[]");
      if (!Array.isArray(list)) list = [];
      if (list.some((i) => i.id === product.id)) {
        list = list.filter((i) => i.id !== product.id);
        setInList(false);
      } else {
        list.push({ id: product.id, slug: product.slug, title: product.title, price: product.price, coverUrl: product.coverUrl, badge: product.badge });
        setInList(true);
      }
      localStorage.setItem(favoritesKey, JSON.stringify(list));
    } catch {}
  };

  const share = () => {
    const url = (sharedUrl || botUsername) ? sharedUrl || `https://t.me/${botUsername}?start=p_${product.slug}` : `${window.location.origin}/miniapp/${storeSlug}/product/${product.slug}`;
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(`Confira ${product.title}!`)}`;
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(tgUrl);
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2200); }).catch(() => {});
  };

  const back = () => (window.history.length > 1 ? router.back() : router.push(`/miniapp/${storeSlug}`));

  const hero = product.bannerUrl || product.coverUrl;
  const lines = splitTitle(product.title);
  const description = (product.description || product.shortDescription || "").trim();
  const meta = [
    product.category?.name,
    isVideo && seasons.length > 1 ? `${seasons.length} temporadas` : null,
    isVideo && episodes.length > 0 ? `${episodes.length} ${episodes.length === 1 ? "episódio" : "episódios"}` : null,
    durationLabel(product.duration),
  ].filter(Boolean);
  // Tema V2: linha de "gêneros" (categoria e etiqueta) e as colunas de informação
  const genres = [product.category?.name, getProductBadge(product.badge)?.label.replace(/\s*\(.*\)$/, "")].filter(Boolean) as string[];
  const infoCols = [
    {
      label: "Conteúdo",
      value: isVideo ? (episodes.length > 0 ? `${episodes.length} ${episodes.length === 1 ? "vídeo" : "vídeos"}` : "Vídeos") : product.deliveryType === "external" ? "Link" : "Telegram",
    },
    { label: "Preço", value: money(product.price), highlight: true },
    { label: "Acesso", value: durationLabel(product.duration)?.replace("Acesso vitalício", "Vitalício") || "Vitalício" },
  ];

  return (
    <div className={`w-full max-w-[560px] mx-auto min-h-screen text-white pb-[calc(96px+env(safe-area-inset-bottom,0px))] ${v2 ? "bg-[#0b0b0e]" : "bg-[#0d0e10]"}`}>
      {v2 ? (
        <>
          {/* Tema V2: imagem no topo com a borda de baixo curva; play no meio da curva */}
          <div className="relative w-full">
            <div className="relative w-full aspect-[4/3.5] overflow-hidden bg-zinc-900" style={{ clipPath: "ellipse(118% 100% at 50% 0%)" }}>
              {hero && <ProductCoverImage src={hero} alt={product.title} aspectRatioClass="" priority className="w-full h-full object-cover object-top" />}
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/60 to-transparent" />
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/35 to-transparent" />
            </div>
            <div className="absolute inset-x-0 top-0 px-3 pt-3 flex items-center gap-2">
              <button type="button" onClick={back} aria-label="Voltar" className="w-10 h-10 rounded-[10px] flex items-center justify-center text-white active:scale-95">
                <ArrowLeft className="w-6 h-6" />
              </button>
              <span className="flex-1 text-center text-[15px] font-bold tracking-tight text-white truncate drop-shadow">{brandName || ""}</span>
              <button type="button" onClick={toggleList} aria-label={inList ? "Tirar da minha lista" : "Minha lista"} className="w-10 h-10 rounded-[10px] flex items-center justify-center text-white active:scale-95">
                <Heart className={`w-6 h-6 ${inList ? "fill-current xds-accent-text text-[#3b82f6]" : ""}`} />
              </button>
            </div>
            <button
              type="button"
              onClick={access ? watch : trailer ? () => setShowTrailer(true) : buy}
              disabled={busy}
              aria-label={access ? (isVideo ? "Assistir" : "Acessar") : trailer ? "Ver trailer" : "Comprar"}
              className="xds-accent absolute left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 w-[64px] h-[64px] rounded-full bg-[#3b82f6] text-white flex items-center justify-center ring-[6px] ring-[#0b0b0e] shadow-[0_10px_24px_rgba(0,0,0,0.5)] active:scale-95 disabled:opacity-70"
            >
              {busy ? <Loader2 className="w-6 h-6 animate-spin" /> : <Play className="w-6 h-6 fill-current ml-0.5" />}
            </button>
          </div>

          {/* Carrinho à esquerda e Compartilhar à direita, logo abaixo da curva */}
          <div className="px-5 pt-1 flex items-center justify-between">
            <button
              type="button"
              aria-label={inCart ? "No carrinho" : "Adicionar ao carrinho"}
              onClick={() => {
                if (inCart) return;
                addToCart({ id: product.id, slug: product.slug, title: product.title, price: Math.max(0, Number(product.price) || 0), quantity: 1, coverUrl: product.coverUrl || product.bannerUrl || null, storeId: "" });
              }}
              className="w-11 h-11 rounded-full border border-white/[0.14] bg-white/[0.05] flex items-center justify-center text-white active:scale-95"
            >
              {inCart ? <Check className="w-5 h-5 xds-accent-text text-[#3b82f6]" strokeWidth={2.4} /> : <ShoppingCart className="w-[19px] h-[19px]" strokeWidth={2} />}
            </button>
            <button type="button" onClick={share} aria-label="Compartilhar" className="w-11 h-11 rounded-full border border-white/[0.14] bg-white/[0.05] flex items-center justify-center text-white active:scale-95">
              {copied ? <Check className="w-5 h-5" /> : <Share2 className="w-[19px] h-[19px]" />}
            </button>
          </div>

          <div className="px-5 mt-3 text-center">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{product.title}</h1>
            {genres.length > 0 && <p className="mt-1.5 text-[13px] text-zinc-400">{genres.join(" • ")}</p>}

            {/* Colunas de informação */}
            <div className="mt-5 grid grid-cols-3 divide-x divide-white/[0.08]">
              {infoCols.map((c) => (
                <div key={c.label} className="px-2 text-center">
                  <span className="block text-[12px] text-zinc-500">{c.label}</span>
                  {"highlight" in c && c.highlight ? (
                    <span className="block mt-0.5 text-[18px] leading-[21px] font-extrabold tracking-tight text-[#22c55e] truncate">{c.value}</span>
                  ) : (
                    <span className="block mt-0.5 text-[14px] leading-[21px] font-semibold text-white truncate">{c.value}</span>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-5">
              {access ? (
                <button type="button" onClick={watch} disabled={busy} className="xds-accent w-full h-[50px] rounded-[10px] bg-[#3b82f6] text-white flex items-center justify-center gap-2.5 text-[15px] font-bold active:scale-[0.99] disabled:opacity-70">
                  {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : isVideo ? <Play className="w-5 h-5 fill-current" /> : <Send className="w-5 h-5" />}
                  {isVideo ? "Assistir" : "Acessar"}
                </button>
              ) : (
                <button type="button" onClick={buy} disabled={busy} className="w-full h-[50px] rounded-[10px] bg-[#16a34a] hover:bg-[#15803d] text-white flex items-center justify-center gap-2.5 text-[15px] font-bold active:scale-[0.99] disabled:opacity-70 transition-colors">
                  {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Banknote className="w-5 h-5" />}
                  {pix ? "Ver PIX" : "Pagar via PIX"}
                </button>
              )}
              {error && <p className="mt-2 text-[12px] text-red-400">{error}</p>}
              {!access && (
                <CardBuyButton
                  storeSlug={storeSlug}
                  items={[{ id: product.id, quantity: 1 }]}
                  amount={Number(product.price)}
                  title={product.title}
                  className="mt-2.5"
                  onPaid={() => {
                    setAccess(true);
                    router.refresh();
                  }}
                />
              )}
            </div>
          </div>
        </>
      ) : (
      <>
      {/* Imagem no topo, desbotando até o meio do nome */}
      <div className="relative w-full aspect-[4/3.6] overflow-hidden">
        {hero && <ProductCoverImage src={hero} alt={product.title} aspectRatioClass="" priority className="w-full h-full object-cover object-top" />}
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-[#0d0e10] via-[#0d0e10]/70 to-transparent" />
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/50 to-transparent" />
        <button type="button" onClick={back} aria-label="Voltar" className="absolute top-3 left-3 w-10 h-10 rounded-full flex items-center justify-center text-white active:scale-95">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <button type="button" onClick={share} aria-label="Compartilhar" className="absolute top-3 right-3 w-10 h-10 rounded-full flex items-center justify-center text-white active:scale-95">
          {copied ? <Check className="w-5 h-5" /> : <Share2 className="w-5 h-5" />}
        </button>
      </div>

      <div className="relative -mt-[22%] px-5 text-center">
        {product.badge && (
          <span className="inline-block mb-3 px-2.5 py-1 rounded-[5px] bg-white text-black text-[12px] font-semibold">{product.badge}</span>
        )}
        <h1 className={`font-extrabold uppercase tracking-tight leading-[1.02] drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] ${lines.length === 1 ? "text-[38px]" : lines.length === 2 ? "text-[34px]" : "text-[30px]"}`}>
          {lines.map((l, i) => (
            <span key={i} className="block">{l}</span>
          ))}
        </h1>
        {meta.length > 0 && <p className="mt-3 text-[14px] text-zinc-300">{meta.join(" • ")}</p>}

        {/* Comprar (ou Assistir, depois de pago) */}
        <div className="mt-5">
          {access ? (
            <button type="button" onClick={watch} disabled={busy} className="xds-accent w-full h-[52px] rounded-[8px] bg-white text-black flex items-center justify-center gap-3 text-[16px] font-bold uppercase tracking-[0.18em] active:scale-[0.99] disabled:opacity-70">
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : isVideo ? <Play className="w-5 h-5 fill-current" /> : <Send className="w-5 h-5" />}
              {isVideo ? "Assistir" : "Acessar"}
            </button>
          ) : (
            <button type="button" onClick={buy} disabled={busy} className="w-full h-[52px] rounded-[8px] bg-[#16a34a] hover:bg-[#15803d] text-white flex items-center justify-center gap-3 text-[16px] font-bold uppercase tracking-[0.18em] active:scale-[0.99] disabled:opacity-70 transition-colors">
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Banknote className="w-5 h-5" />}
              {pix ? "Ver PIX" : "Pagar via PIX"}
            </button>
          )}
          {error && <p className="mt-2 text-[12px] text-red-400">{error}</p>}
          {!access && (
            <CardBuyButton
              storeSlug={storeSlug}
              items={[{ id: product.id, quantity: 1 }]}
              amount={Number(product.price)}
              title={product.title}
              className="mt-2.5"
              onPaid={() => {
                setAccess(true);
                router.refresh();
              }}
            />
          )}
        </div>

        {/* Trailer e Minha lista */}
        <div className="mt-5 flex justify-center gap-12">
          {trailer && (
            <button type="button" onClick={() => setShowTrailer(true)} className="flex flex-col items-center gap-1.5 text-zinc-300 hover:text-white active:scale-95">
              <Film className="w-7 h-7" strokeWidth={1.6} />
              <span className="text-[12px] font-medium uppercase tracking-wide">Trailer</span>
            </button>
          )}
          <button type="button" onClick={toggleList} className="flex flex-col items-center gap-1.5 text-zinc-300 hover:text-white active:scale-95">
            {inList ? <Check className="w-7 h-7" strokeWidth={2} /> : <Plus className="w-7 h-7" strokeWidth={2} />}
            <span className="text-[12px] font-medium uppercase tracking-wide">Minha lista</span>
          </button>
        </div>
      </div>
      </>
      )}

      {description && (
        <div className="px-5 mt-6">
          {v2 && <h2 className="mb-1.5 text-[16px] font-bold text-white">Sinopse</h2>}
          <p className={`text-[16px] leading-relaxed text-zinc-200 whitespace-pre-line ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
          {description.length > 160 && (
            <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1 text-[13px] font-semibold text-zinc-400">
              {expanded ? "Ver menos" : "Ver mais"}
            </button>
          )}
        </div>
      )}

      {/* Abas: Entrega e Sugestões */}
      <div ref={deliveryRef} className="px-5 mt-7 scroll-mt-4">
        <div className="flex gap-7 border-b border-white/10">
          {(["entrega", "sugestoes"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`relative pb-3 text-[15px] font-semibold uppercase tracking-[0.18em] ${tab === t ? "text-white" : "text-zinc-500"}`}
            >
              {t === "entrega" ? "Entrega" : "Sugestões"}
              {tab === t && <span className="absolute left-0 right-0 -bottom-px h-[3px] rounded-full bg-white" />}
            </button>
          ))}
        </div>

        {tab === "entrega" ? (
          <div className="pt-4 space-y-3">
            {!access && <p className="text-[12.5px] text-zinc-400 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Liberado depois da compra</p>}
            {isVideo && seasons.length > 1 && (
              <SeasonPicker seasons={seasons} counts={counts} value={season} onChange={setSeason} className="w-full" />
            )}
            {isVideo ? (
              episodes.length > 0 ? (
                seasonEpisodes.map((ep, i) => {
                  const row = (
                    <>
                      <span className="relative w-[42%] shrink-0 aspect-video rounded-[6px] overflow-hidden bg-zinc-900">
                        {product.coverUrl && <ProductCoverImage src={product.bannerUrl || product.coverUrl} alt="" aspectRatioClass="" className={`w-full h-full object-cover ${access ? "" : "opacity-50"}`} />}
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className={`w-9 h-9 rounded-full flex items-center justify-center ${access ? "bg-black/55" : "bg-black/70"}`}>
                            {access ? <Play className="w-4 h-4 fill-white text-white ml-0.5" /> : <Lock className="w-4 h-4 text-white" />}
                          </span>
                        </span>
                      </span>
                      <span className="min-w-0 text-left">
                        <span className="block text-[15px] font-semibold text-white leading-snug line-clamp-2">{i + 1}. {ep.title}</span>
                        {minutes(ep.durationSeconds) && <span className="block mt-1 text-[12.5px] text-zinc-400">{minutes(ep.durationSeconds)}</span>}
                      </span>
                    </>
                  );
                  return access ? (
                    <Link key={ep.id} href={`/miniapp/${storeSlug}/video/${ep.id}?productId=${product.id}`} className="flex items-center gap-3">
                      {row}
                    </Link>
                  ) : (
                    <button key={ep.id} type="button" onClick={buy} className="w-full flex items-center gap-3">
                      {row}
                    </button>
                  );
                })
              ) : (
                <p className="text-[13px] text-zinc-500">Os episódios aparecem aqui assim que forem publicados.</p>
              )
            ) : (
              <button type="button" onClick={access ? openTelegramAccess : buy} className="w-full flex items-center gap-3 p-3 rounded-[8px] bg-white/[0.04] border border-white/[0.08] text-left">
                <span className="w-11 h-11 rounded-[8px] bg-white/10 flex items-center justify-center shrink-0">
                  {access ? <Send className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold">{product.deliveryType === "external" ? "Acesso ao conteúdo" : "Acesso no Telegram"}</span>
                  <span className="block text-[12.5px] text-zinc-400">{access ? "Toque para entrar" : "Liberado depois da compra"}</span>
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="pt-4 grid grid-cols-3 gap-2.5">
            {suggestions.length === 0 && <p className="col-span-3 text-[13px] text-zinc-500">Sem sugestões por enquanto.</p>}
            {suggestions.map((s) => (
              <Link key={s.id} href={`/miniapp/${storeSlug}/product/${s.slug}`} className="block">
                <span className="block aspect-[2/3] rounded-[8px] overflow-hidden bg-zinc-900 ring-1 ring-white/[0.06]">
                  <ProductCoverImage src={s.coverUrl} alt={s.title} aspectRatioClass="" className="w-full h-full object-cover" />
                </span>
                <span className="block mt-1.5 text-[11.5px] font-medium text-zinc-200 leading-tight line-clamp-2">{s.title}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {showTrailer && trailer && <TrailerPlayer src={trailer} onClose={() => setShowTrailer(false)} />}

      <PixPaymentModal
        isOpen={pixOpen && Boolean(pix)}
        onClose={() => setPixOpen(false)}
        pixCode={pix?.qrCode}
        qrCodeBase64={pix?.qrCodeBase64}
        amount={pix?.amount}
        orderId={pix?.orderId}
        productTitle={product.title}
        status="pending"
      />
    </div>
  );
}

function durationLabel(d?: string | null) {
  if (!d) return null;
  const v = d.toLowerCase();
  if (v === "lifetime") return "Acesso vitalício";
  if (v === "monthly") return "30 dias";
  if (v === "weekly") return "7 dias";
  if (v === "annual") return "365 dias";
  return d;
}

/** Trailer em tela cheia (HLS, com MP4 de reserva) */
function TrailerPlayer({ src, onClose }: { src: { playbackUrl: string; directUrl: string }; onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const start = useCallback(async () => {
    const video = ref.current;
    if (!video) return;
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src.playbackUrl;
    } else {
      try {
        const { default: Hls } = await import("hls.js");
        if (Hls.isSupported()) {
          const hls = new Hls();
          hls.loadSource(src.playbackUrl);
          hls.attachMedia(video);
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (data.fatal) {
              hls.destroy();
              video.src = src.directUrl;
            }
          });
          (video as any)._hls = hls;
        } else video.src = src.directUrl;
      } catch {
        video.src = src.directUrl;
      }
    }
    video.play().catch(() => {});
  }, [src]);

  useEffect(() => {
    start();
    const video = ref.current;
    return () => {
      (video as any)?._hls?.destroy?.();
    };
  }, [start]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[130] bg-black flex items-center justify-center" role="dialog" aria-modal="true" aria-label="Trailer">
      <video ref={ref} className="w-full max-h-full" controls playsInline />
      <button type="button" onClick={onClose} aria-label="Fechar trailer" className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 flex items-center justify-center text-white">
        <X className="w-5 h-5" />
      </button>
    </div>,
    document.body
  );
}
