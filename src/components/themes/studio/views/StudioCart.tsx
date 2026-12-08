"use client";

import React, { useState, useEffect } from "react";
import {
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  ArrowRight,
  Copy,
  Check,
  Loader2,
  ShieldCheck,
  Tag,
  ChevronRight,
  X,
  CheckCircle2,
  Sparkles,
  TrendingUp,
  Percent
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/components/miniapp/CartProvider";
import { createCheckoutSession } from "@/app/miniapp/[slug]/cart/actions";
import { useRouter } from "next/navigation";
import { PixPaymentModal } from "@/components/payments/PixPaymentModal";
import { ProductCoverImage } from "../components/ProductCoverImage";
import { useMiniAppTheme } from "../../xds/MiniAppTheme";
import { CardBuyButton } from "@/components/payments/CardPaymentSheet";

export function StudioCart({ storeSlug }: { storeSlug: string }) {
  const {
    items,
    updateQuantity,
    removeFromCart,
    subtotal,
    progressiveDiscount,
    progressivePromotion,
    total,
    clearCart
  } = useCart();
  const [isProcessing, setIsProcessing] = useState(false);
  // Tema V2 (Bot → Temas): mesmo carrinho, visual próprio
  const v2 = useMiniAppTheme() === "v2";

  // Coupon States
  const [couponCode, setCouponCode] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountType: string;
    discountValue: number;
    discountAmount: number;
  } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  const [pixState, setPixState] = useState<{
    orderId: string;
    qrCode: string;
    qrCodeBase64: string;
    expiresAt: string;
    amount: number;
    subtotal?: number;
    progressiveDiscount?: number;
    couponDiscount?: number;
    totalDiscount?: number;
    paymentGateway?: string;
  } | null>(null);
  const [isPixModalOpen, setIsPixModalOpen] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  const [copied, setCopied] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [accessLink, setAccessLink] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const router = useRouter();

  // Price calculations
  const progDiscount = Number(progressiveDiscount) || 0;
  const couponDiscount = appliedCoupon ? appliedCoupon.discountAmount : 0;
  const displayTotal = Math.max(0, subtotal - progDiscount - couponDiscount);

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponLoading(true);
    setCouponError(null);

    try {
      const baseForCoupon = Math.max(0, subtotal - progDiscount);
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeSlug,
          code: couponCode,
          cartTotal: baseForCoupon,
        }),
      });

      const data = await res.json();
      if (data.success && data.coupon) {
        setAppliedCoupon(data.coupon);
        setCouponError(null);
      } else {
        setAppliedCoupon(null);
        setCouponError(data.error || "Cupom inválido.");
      }
    } catch {
      setCouponError("Erro de conexão ao validar cupom.");
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode("");
    setCouponError(null);
  };

  const handleCheckout = async () => {
    if (pixState) {
      setIsPixModalOpen(true);
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const checkoutAmount = displayTotal;
      const result = await createCheckoutSession(
        storeSlug,
        items.map((i) => ({
          id: i.id,
          quantity: i.quantity,
          isCombo: i.isCombo,
          comboId: i.comboId,
        })),
        appliedCoupon?.code
      );

      if (result.success && result.pix && result.orderId) {
        // PRESERVAÇÃO DO CARRINHO: NÃO esvaziar o carrinho antes da confirmação do pagamento!
        // O carrinho só é limpo após confirmação positiva via webhook ou polling (status === 'paid').
        setPixState({
          orderId: result.orderId,
          qrCode: result.pix.qrCode,
          qrCodeBase64: result.pix.qrCodeBase64,
          expiresAt: result.pix.expiresAt,
          amount: typeof result.total === "number" ? result.total : checkoutAmount,
          subtotal: typeof result.subtotal === "number" ? result.subtotal : subtotal,
          progressiveDiscount: typeof result.progressiveDiscount === "number" ? result.progressiveDiscount : progDiscount,
          couponDiscount: typeof result.couponDiscount === "number" ? result.couponDiscount : couponDiscount,
          totalDiscount: typeof result.discount === "number" ? result.discount : (progDiscount + couponDiscount),
          paymentGateway: result.paymentGateway,
        });
        setIsPixModalOpen(true);
      } else {
        setErrorMessage(result.error || "Não foi possível gerar o pagamento no momento.");
      }
    } catch {
      setErrorMessage("Erro de conexão. Tente novamente em alguns instantes.");
    } finally {
      setIsProcessing(false);
    }
  };

  const [paidDeliveryType, setPaidDeliveryType] = useState<string | null>(null);
  const [paidProductSlug, setPaidProductSlug] = useState<string | null>(null);

  // Manual Check Order Status
  const handleCheckStatus = async () => {
    if (!pixState?.orderId) return;
    setIsCheckingStatus(true);
    try {
      const res = await fetch(`/api/orders/${pixState.orderId}/status`);
      if (res.ok) {
        const data = await res.json();
        if (data.status === "paid") {
          clearCart(); // Limpar carrinho apenas após confirmação do pagamento
          setIsPaid(true);
          setPixState(null);
          setIsPixModalOpen(false);
          const firstProd = data.items?.[0]?.product;
          if (firstProd) {
            setPaidDeliveryType(firstProd.deliveryType);
            setPaidProductSlug(firstProd.slug);
          }
          if (data.accesses && data.accesses.length > 0) {
            setAccessLink(
              `/api/telegram/access/redirect?accessId=${data.accesses[0].id}&storeSlug=${storeSlug}`
            );
          }
        }
      }
    } catch (err) {
      console.error("[StudioCart] Error checking status manually:", err);
    } finally {
      setIsCheckingStatus(false);
    }
  };

  // Cartão aprovado: busca o pedido e mostra a tela de pago (mesma do Pix)
  const markPaidFromOrder = async (orderId: string) => {
    try {
      const res = await fetch(`/api/orders/${orderId}/status`);
      const data = res.ok ? await res.json() : null;
      clearCart();
      setIsPaid(true);
      setPixState(null);
      setIsPixModalOpen(false);
      const firstProd = data?.items?.[0]?.product;
      if (firstProd) {
        setPaidDeliveryType(firstProd.deliveryType);
        setPaidProductSlug(firstProd.slug);
      }
      if (data?.accesses?.length > 0) {
        setAccessLink(`/api/telegram/access/redirect?accessId=${data.accesses[0].id}&storeSlug=${storeSlug}`);
      }
    } catch {
      clearCart();
      setIsPaid(true);
    }
  };

  // Poll Order Status when PIX is active
  useEffect(() => {
    if (!pixState?.orderId || isPaid) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/orders/${pixState.orderId}/status`);
        if (res.ok) {
          const data = await res.json();
          if (data.status === "paid") {
            clearCart(); // Limpar carrinho apenas após confirmação do pagamento
            setIsPaid(true);
            setPixState(null);
            setIsPixModalOpen(false);
            const firstProd = data.items?.[0]?.product;
            if (firstProd) {
              setPaidDeliveryType(firstProd.deliveryType);
              setPaidProductSlug(firstProd.slug);
            }
            if (data.accesses && data.accesses.length > 0) {
              setAccessLink(
                `/api/telegram/access/redirect?accessId=${data.accesses[0].id}&storeSlug=${storeSlug}`
              );
            }
            clearInterval(interval);
          }
        }
      } catch (err) {
        console.error("Error polling order status:", err);
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [pixState?.orderId, isPaid, storeSlug, clearCart]);

  /* ── Paid state ── */
  if (isPaid) {
    const isVideo = paidDeliveryType === "product_video";

    return (
      <div className="p-4 pt-12 flex flex-col items-center justify-center min-h-[60vh] text-center text-zinc-900 dark:text-white space-y-6">
        <div className="w-20 h-20 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-500 dark:text-emerald-400 shadow-lg shadow-emerald-500/20">
          <Check className="w-10 h-10" />
        </div>
        <h1 className="text-2xl font-bold">Pagamento Confirmado!</h1>
        <p className="text-zinc-600 dark:text-zinc-400 text-sm max-w-xs">
          Seu pagamento via PIX foi aprovado. Seu acesso foi liberado!
        </p>
        {isVideo ? (
          <Link
            href={paidProductSlug ? `/miniapp/${storeSlug}/product/${paidProductSlug}` : `/miniapp/${storeSlug}/accesses`}
            className="w-full max-w-xs py-4 px-6 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all text-sm"
          >
            <ShieldCheck className="w-5 h-5" />
            🎬 ACESSAR MEU PRODUTO
          </Link>
        ) : accessLink ? (
          <a
            href={accessLink}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full max-w-xs py-4 px-6 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all text-sm"
          >
            <ShieldCheck className="w-5 h-5" />
            Entrar no Grupo/Canal
          </a>
        ) : (
          <Link
            href={`/miniapp/${storeSlug}/accesses`}
            className="w-full max-w-xs py-4 px-6 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all text-sm"
          >
            <ShieldCheck className="w-5 h-5" />
            Acessar Meus Conteúdos
          </Link>
        )}
      </div>
    );
  }

  /* ── Tema V2: carrinho vazio ── */
  if (v2 && items.length === 0 && !pixState) {
    return (
      <div className="w-full max-w-[560px] mx-auto min-h-[75vh] px-6 flex flex-col items-center justify-center text-center text-white bg-[#0b0b0e]">
        <div className="w-[72px] h-[72px] rounded-[14px] bg-white/[0.05] border border-white/[0.08] flex items-center justify-center mb-5">
          <ShoppingCart className="w-8 h-8 text-zinc-500" strokeWidth={1.7} />
        </div>
        <h1 className="text-[21px] font-bold">Seu carrinho está vazio</h1>
        <p className="mt-1.5 text-[13.5px] text-zinc-400 max-w-[260px]">Escolha um título na página inicial e toque no carrinho para adicionar.</p>
        <Link href={`/miniapp/${storeSlug}`} className="xds-accent mt-7 h-11 px-7 rounded-[10px] bg-[#3b82f6] text-white text-[14px] font-bold flex items-center active:scale-[0.98]">
          Explorar títulos
        </Link>
      </div>
    );
  }

  /* ── Empty state ── */
  if (items.length === 0 && !isPaid && !pixState) {
    return (
      <div className="p-4 pt-12 flex flex-col items-center justify-center min-h-[60vh] text-center text-zinc-900 dark:text-white">
        <div className="w-20 h-20 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center mb-6">
          <ShoppingCart className="w-8 h-8 text-zinc-400 dark:text-zinc-600" />
        </div>
        <h1 className="text-2xl font-bold mb-2">Carrinho Vazio</h1>
        <p className="text-zinc-600 dark:text-zinc-400 mb-8 max-w-[250px]">
          Você ainda não adicionou nenhum produto ao seu carrinho.
        </p>
        <Link
          href={`/miniapp/${storeSlug}`}
          className="bg-red-600 text-white font-semibold px-8 py-3 rounded-xl hover:bg-red-700 transition-colors"
        >
          Explorar Catálogo
        </Link>
      </div>
    );
  }

  /* ── Main cart ── */
  const nextTier = progressivePromotion?.nextTierProgress;
  const appliedTiers = progressivePromotion?.appliedTiers || [];
  const brl = (v: number) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
  const unitsInCart = items.reduce((acc, i) => acc + i.quantity, 0);

  const pixModal = (
    <PixPaymentModal
      isOpen={isPixModalOpen && Boolean(pixState)}
      onClose={() => setIsPixModalOpen(false)}
      pixCode={pixState?.qrCode}
      qrCodeBase64={pixState?.qrCodeBase64}
      amount={pixState?.amount}
      subtotal={pixState?.subtotal}
      progressiveDiscount={pixState?.progressiveDiscount}
      couponDiscount={pixState?.couponDiscount}
      totalDiscount={pixState?.totalDiscount}
      itemsCount={unitsInCart}
      orderId={pixState?.orderId}
      expiresAt={pixState?.expiresAt}
      productTitle="Carrinho de Compras"
      status="pending"
      onCheckStatus={handleCheckStatus}
      isCheckingStatus={isCheckingStatus}
    />
  );

  /* ── Tema V2: carrinho ── */
  if (v2) {
    const tier = (() => {
      if (!nextTier) return null;
      const unitsRemaining = nextTier.unitsRemaining ?? nextTier.unitsNeeded ?? 0;
      const targetQty = nextTier.targetQuantity ?? nextTier.targetUnits ?? nextTier.nextTier?.minQuantity ?? 0;
      const targetPriceCents = nextTier.targetTierPriceCents ?? nextTier.nextTier?.tierPriceCents ?? 0;
      const currentUnits = nextTier.currentUnits ?? Math.max(0, targetQty - unitsRemaining);
      if (unitsRemaining <= 0 || targetQty <= 0) return null;
      return { unitsRemaining, targetQty, targetPriceCents, currentUnits, pct: Math.min(100, Math.round((currentUnits / targetQty) * 100)) };
    })();
    const card = "rounded-[10px] bg-[#141417] border border-white/[0.07]";
    return (
      <div className="w-full max-w-[560px] mx-auto min-h-screen bg-[#0b0b0e] text-white px-4 pt-5 pb-[calc(130px+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-end justify-between mb-4">
          <div>
            <h1 className="text-[24px] font-extrabold tracking-tight leading-none">Carrinho</h1>
            <p className="mt-1.5 text-[12.5px] text-zinc-500">{unitsInCart} {unitsInCart === 1 ? "título" : "títulos"}</p>
          </div>
          <Link href={`/miniapp/${storeSlug}`} className="text-[12.5px] font-semibold text-zinc-300 hover:text-white">+ Adicionar mais</Link>
        </div>

        {pixState && !isPixModalOpen && (
          <button type="button" onClick={() => setIsPixModalOpen(true)} className={`${card} w-full mb-3 p-3 flex items-center gap-3 text-left`}>
            <Loader2 className="w-4 h-4 animate-spin xds-accent-text text-[#3b82f6] shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-semibold">PIX aguardando pagamento · {brl(pixState.amount)}</span>
              <span className="block text-[11.5px] text-zinc-500">Pedido #{pixState.orderId.slice(0, 8)}</span>
            </span>
            <span className="text-[12px] font-bold xds-accent-text text-[#3b82f6] shrink-0">Ver QR Code</span>
          </button>
        )}

        {progressivePromotion && progDiscount > 0 && (
          <div className={`${card} mb-3 p-3 flex items-center gap-3`}>
            <span className="w-8 h-8 rounded-[8px] bg-white/[0.06] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#a78bfa]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-bold truncate bg-[linear-gradient(90deg,#60a5fa,#a78bfa,#f472b6)] bg-clip-text text-transparent">{progressivePromotion.title}</span>
              <span className="block text-[11.5px] text-[#c4b5fd]">
                {appliedTiers.length > 0
                  ? appliedTiers.map((at) => `${at.minQuantity} por ${brl((at.priceCents ?? at.tierPriceCents ?? 0) / 100)}`).join(" · ")
                  : "Oferta por volume aplicada"}
              </span>
            </span>
            <span className="text-[12.5px] font-bold text-red-400 shrink-0">-{brl(progDiscount)}</span>
          </div>
        )}

        {progressivePromotion && tier && (
          <div className={`${card} mb-3 p-3`}>
            <p className="text-[12.5px] text-zinc-300">
              Faltam <strong className="bg-[linear-gradient(90deg,#60a5fa,#a78bfa,#f472b6)] bg-clip-text text-transparent">{tier.unitsRemaining}</strong> {tier.unitsRemaining > 1 ? "títulos" : "título"} para levar{" "}
              <strong className="bg-[linear-gradient(90deg,#60a5fa,#a78bfa,#f472b6)] bg-clip-text text-transparent">{tier.targetQty} por {brl(tier.targetPriceCents / 100)}</strong>
            </p>
            <div className="mt-2.5 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div className="h-full rounded-full bg-[linear-gradient(90deg,#60a5fa,#a78bfa,#f472b6)] bg-[length:var(--full)_100%] transition-all duration-500" style={{ width: `${tier.pct}%`, ["--full" as string]: `${tier.pct > 0 ? 10000 / tier.pct : 100}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">{tier.currentUnits} de {tier.targetQty}</p>
          </div>
        )}

        {/* Títulos */}
        <div className={`${card} divide-y divide-white/[0.06]`}>
          {items.map((item) => (
            <div key={item.id} className="flex gap-3 p-3">
              <Link href={item.slug ? `/miniapp/${storeSlug}/product/${item.slug}` : "#"} className="relative w-[58px] h-[84px] shrink-0 rounded-[6px] overflow-hidden bg-zinc-900">
                <ProductCoverImage src={item.coverUrl} alt={item.title} aspectRatioClass="w-[58px] h-[84px]" className="w-full h-full object-cover" />
              </Link>
              <div className="flex-1 min-w-0 flex flex-col">
                <div className="flex items-start gap-2">
                  <h3 className="flex-1 text-[13.5px] font-semibold leading-snug line-clamp-2">{item.title}</h3>
                  <button type="button" onClick={() => removeFromCart(item.id)} aria-label="Remover" className="-mr-1 -mt-1 w-8 h-8 rounded-[8px] flex items-center justify-center text-zinc-500 hover:text-white hover:bg-white/[0.06] shrink-0">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                {item.isCombo && <span className="self-start mt-1 px-1.5 py-[1px] rounded-[4px] bg-white/[0.1] text-[10px] font-semibold uppercase tracking-wide">Combo</span>}
                <div className="mt-auto flex items-center justify-between">
                  <span className="text-[15px] font-bold">{brl(Number(item.price))}</span>
                  <div className="flex items-center h-8 rounded-[8px] bg-white/[0.06] border border-white/[0.08]">
                    <button type="button" onClick={() => updateQuantity(item.id, item.quantity - 1)} disabled={item.quantity <= 1} aria-label="Menos" className="w-8 h-full flex items-center justify-center text-zinc-300 disabled:opacity-35">
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-[13px] font-semibold">{item.quantity}</span>
                    <button type="button" onClick={() => updateQuantity(item.id, item.quantity + 1)} aria-label="Mais" className="w-8 h-full flex items-center justify-center text-zinc-300">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Cupom */}
        <div className="mt-5">
          <p className="mb-2 text-[13px] font-semibold text-zinc-300">Cupom de desconto</p>
          {appliedCoupon ? (
            <div className={`${card} px-3 h-11 flex items-center gap-2`}>
              <CheckCircle2 className="w-4 h-4 xds-accent-text text-[#3b82f6] shrink-0" />
              <span className="font-mono text-[13px] font-bold uppercase tracking-wider">{appliedCoupon.code}</span>
              <span className="flex-1 text-[12.5px] text-zinc-400 truncate">-{brl(appliedCoupon.discountAmount)}</span>
              <button type="button" onClick={handleRemoveCoupon} aria-label="Remover cupom" className="w-8 h-8 rounded-[8px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06]">
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <label className={`${card} flex-1 h-11 px-3 flex items-center gap-2`}>
                  <Tag className="w-4 h-4 text-zinc-500 shrink-0" />
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleApplyCoupon();
                      }
                    }}
                    placeholder="Digite seu cupom"
                    className="flex-1 min-w-0 bg-transparent outline-none text-[13px] uppercase text-white placeholder:text-zinc-500 placeholder:normal-case"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleApplyCoupon}
                  disabled={couponLoading || !couponCode.trim()}
                  className="h-11 px-4 rounded-[10px] bg-white/[0.08] border border-white/[0.1] text-[13px] font-bold text-white disabled:opacity-45 flex items-center"
                >
                  {couponLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Aplicar"}
                </button>
              </div>
              {couponError && <p className="mt-1.5 text-[11.5px] text-red-400">{couponError}</p>}
            </>
          )}
        </div>

        {/* Resumo */}
        <div className={`${card} mt-5 p-4 space-y-2.5`}>
          <div className="flex justify-between text-[13px] text-zinc-400">
            <span>Subtotal</span>
            <span>{brl(subtotal)}</span>
          </div>
          {progDiscount > 0 && (
            <div className="flex justify-between text-[13px] text-zinc-400">
              <span>Oferta por volume</span>
              <span className="text-red-400 font-semibold">-{brl(progDiscount)}</span>
            </div>
          )}
          {couponDiscount > 0 && (
            <div className="flex justify-between text-[13px] text-zinc-400">
              <span>Cupom</span>
              <span className="text-red-400 font-semibold">-{brl(couponDiscount)}</span>
            </div>
          )}
          <div className="flex justify-between text-[13px] text-zinc-400">
            <span>Pagamento</span>
            <span className="text-zinc-200 font-medium">PIX · aprovação imediata</span>
          </div>
          <div className="h-px bg-white/[0.07]" />
          <div className="flex items-baseline justify-between">
            <span className="text-[15px] font-bold">Total</span>
            <span className="text-[22px] font-extrabold tracking-tight text-emerald-400">{brl(displayTotal)}</span>
          </div>
        </div>

        {errorMessage && <p className="mt-3 text-[12px] text-red-400 text-center">{errorMessage}</p>}

        <button
          type="button"
          onClick={handleCheckout}
          disabled={isProcessing}
          className="mt-4 w-full h-[52px] rounded-[10px] bg-emerald-600 hover:bg-emerald-500 text-white text-[15px] font-bold flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-60"
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" /> Gerando PIX...
            </>
          ) : (
            <>
              {pixState ? "Ver PIX" : "Finalizar compra"} <ArrowRight className="w-5 h-5" />
            </>
          )}
        </button>
        <CardBuyButton
          storeSlug={storeSlug}
          items={items.map((i) => ({ id: i.id, quantity: i.quantity, isCombo: i.isCombo, comboId: i.comboId }))}
          amount={displayTotal}
          title="Carrinho"
          couponCode={appliedCoupon?.code}
          className="mt-2.5"
          onPaid={markPaidFromOrder}
        />
        <p className="mt-3 text-center text-[11.5px] text-zinc-500">Depois do pagamento, o acesso chega direto no seu Telegram.</p>

        {pixModal}
      </div>
    );
  }

  return (
    <div className="p-4 pt-4 text-zinc-900 dark:text-white w-full">

      {/* BANNER DE PIX PENDENTE SE O MODAL TIVER SIDO FECHADO */}
      {pixState && !isPixModalOpen && (
        <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-amber-200">
          <div className="flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-amber-100 block">Pagamento Pix pendente ({pixState.amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})</span>
              <span className="text-[11px] text-zinc-400">Pedido #{pixState.orderId.slice(0, 8)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsPixModalOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-amber-500 text-zinc-950 font-bold text-xs hover:bg-amber-400 transition-colors shrink-0 cursor-pointer"
          >
            Ver QR Code
          </button>
        </div>
      )}

      {/* BANNER DINÂMICO DE OFERTA PROGRESSIVA / VOLUME TIERS */}
      {progressivePromotion && (
        <div className="mb-4 space-y-2">
          {/* Faixa Desbloqueada com Sucesso */}
          {progDiscount > 0 && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-500/15 via-purple-600/10 to-indigo-600/15 border border-purple-500/30 text-white shadow-lg shadow-purple-950/20">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-purple-300 tracking-tight truncate">
                      {progressivePromotion.title}
                    </p>
                    <p className="text-[11px] text-zinc-300">
                      Oferta por volume aplicada com sucesso!
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    Economizou R$ {progDiscount.toFixed(2).replace(".", ",")}
                  </span>
                </div>
              </div>

              {/* Detalhes dos Tiers Aplicados */}
              {appliedTiers.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-purple-500/20 flex flex-wrap gap-1.5">
                  {appliedTiers.map((at, idx) => {
                    const count = at.count ?? at.appliedCount ?? 1;
                    const priceCents = at.priceCents ?? at.tierPriceCents ?? 0;
                    return (
                      <span
                        key={idx}
                        className="text-[10px] font-semibold bg-purple-950/50 text-purple-200 border border-purple-500/20 px-2 py-0.5 rounded-md"
                      >
                        {count > 1 ? `${count}x ` : ""}
                        {at.minQuantity} un por R$ {(priceCents / 100).toFixed(2).replace(".", ",")}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Próxima Faixa a Desbloquear (Mensagem Dinâmica & Barra de Progresso) */}
          {nextTier && (() => {
            const unitsRemaining = nextTier.unitsRemaining ?? nextTier.unitsNeeded ?? 0;
            const targetQty = nextTier.targetQuantity ?? nextTier.targetUnits ?? nextTier.nextTier?.minQuantity ?? 0;
            const targetPriceCents = nextTier.targetTierPriceCents ?? nextTier.nextTier?.tierPriceCents ?? 0;
            const currentUnits = nextTier.currentUnits ?? Math.max(0, targetQty - unitsRemaining);
            const progressPercent = targetQty > 0 ? Math.min(100, Math.round((currentUnits / targetQty) * 100)) : 0;

            if (unitsRemaining <= 0 || targetQty <= 0) return null;

            return (
              <div className="p-3.5 rounded-2xl bg-[#181824] border border-white/10 text-white shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-zinc-300">
                    <TrendingUp className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    <span>
                      Faltam <strong className="text-purple-400 font-extrabold">{unitsRemaining}</strong> produto{unitsRemaining > 1 ? "s" : ""} para desbloquear{" "}
                      <strong className="text-white font-extrabold">
                        {targetQty} por R$ {(targetPriceCents / 100).toFixed(2).replace(".", ",")}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Barra de Progresso Visual */}
                <div className="w-full bg-zinc-800 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-purple-500 to-indigo-500 h-2 rounded-full transition-all duration-500"
                    style={{
                      width: `${progressPercent}%`,
                    }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-0.5">
                  <span>{currentUnits} de {targetQty} itens elegíveis</span>
                  <Link
                    href={`/miniapp/${storeSlug}`}
                    className="text-purple-400 hover:text-purple-300 font-bold flex items-center gap-0.5"
                  >
                    <span>Adicionar mais</span>
                    <ChevronRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Product list */}
      <div className="space-y-3 mb-5">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex gap-3 bg-white dark:bg-[#18181c] rounded-2xl p-3 border border-zinc-200 dark:border-white/6 shadow-sm"
          >
            {/* Poster */}
            <div className="relative w-[60px] h-[84px] flex-shrink-0 rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-800">
              <ProductCoverImage
                src={item.coverUrl}
                alt={item.title}
                aspectRatioClass="w-[60px] h-[84px]"
                className="w-full h-full object-cover"
              />
            </div>

            {/* Info + controls */}
            <div className="flex-1 flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="font-semibold text-[14px] text-zinc-900 dark:text-white leading-snug line-clamp-2">
                    {item.title}
                  </h3>
                  {item.isCombo && (
                    <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      Combo
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between mt-2">
                {/* Price */}
                <p className="text-[15px] font-bold text-zinc-900 dark:text-white">
                  R$ {Number(item.price || 0).toFixed(2).replace(".", ",")}
                </p>

                {/* Qty controls + remove */}
                <div className="flex items-center gap-2">
                  {/* − qty + */}
                  <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-full px-1.5 py-0.5">
                    <button
                      onClick={() => updateQuantity(item.id, item.quantity - 1)}
                      disabled={item.quantity <= 1}
                      className="w-6 h-6 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white disabled:opacity-40 transition-colors"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[13px] font-semibold w-5 text-center text-zinc-900 dark:text-white">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateQuantity(item.id, item.quantity + 1)}
                      className="w-6 h-6 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Remove */}
                  <button
                    onClick={() => removeFromCart(item.id)}
                    className="w-8 h-8 flex items-center justify-center text-zinc-400 hover:text-red-500 transition-colors rounded-full hover:bg-red-500/10"
                    aria-label="Remover produto"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Coupon */}
      <div className="mb-5 space-y-2">
        <p className="text-[13px] font-semibold text-zinc-900 dark:text-white">Cupom de desconto</p>

        {appliedCoupon ? (
          <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-2.5 text-xs text-emerald-600 dark:text-emerald-400">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500 dark:text-emerald-400" />
              <span className="font-mono font-bold tracking-wider uppercase text-emerald-900 dark:text-white bg-emerald-500/20 px-2 py-0.5 rounded">
                {appliedCoupon.code}
              </span>
              <span className="text-emerald-600 dark:text-emerald-300 truncate">
                (- R$ {appliedCoupon.discountAmount.toFixed(2).replace(".", ",")})
              </span>
            </div>
            <button
              onClick={handleRemoveCoupon}
              className="p-1 hover:bg-emerald-500/20 rounded-lg text-emerald-600 dark:text-emerald-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
              title="Remover Cupom"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div>
            <div className="flex gap-2">
              <div className="flex-1 flex items-center gap-2 bg-white dark:bg-[#18181c] border border-zinc-200 dark:border-white/8 rounded-xl px-3 py-2.5 shadow-sm">
                <Tag className="w-4 h-4 text-zinc-400 dark:text-zinc-500 flex-shrink-0" />
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleApplyCoupon();
                    }
                  }}
                  placeholder="Digite seu cupom"
                  className="bg-transparent text-[13px] uppercase text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 placeholder:normal-case flex-1 outline-none"
                />
              </div>
              <button
                onClick={handleApplyCoupon}
                disabled={couponLoading || !couponCode.trim()}
                className="px-4 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold text-[13px] rounded-xl transition-colors flex items-center gap-1.5"
              >
                {couponLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "Aplicar"
                )}
              </button>
            </div>

            {couponError && (
              <p className="text-[11px] text-red-500 dark:text-red-400 mt-1.5 font-medium">
                {couponError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Order summary */}
      <div className="mb-5">
        <p className="text-[13px] font-semibold text-zinc-900 dark:text-white mb-3">Resumo do pedido</p>
        <div className="space-y-2">
          {/* Subtotal */}
          <div className="flex justify-between text-[13px] text-zinc-600 dark:text-zinc-400">
            <span>Subtotal</span>
            <span>R$ {Number(subtotal || 0).toFixed(2).replace(".", ",")}</span>
          </div>

          {/* Desconto Progressivo por Quantidade */}
          {progDiscount > 0 && (
            <div className="flex justify-between text-[13px] text-purple-400 font-medium">
              <span className="flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Desconto Progressivo</span>
              </span>
              <span className="font-bold text-emerald-400">
                - R$ {progDiscount.toFixed(2).replace(".", ",")}
              </span>
            </div>
          )}

          {/* Cupom */}
          {couponDiscount > 0 && (
            <div className="flex justify-between text-[13px] text-emerald-600 dark:text-emerald-400 font-medium">
              <span>Cupom de desconto</span>
              <span className="font-semibold">
                - R$ {couponDiscount.toFixed(2).replace(".", ",")}
              </span>
            </div>
          )}

          <div className="h-px bg-zinc-200 dark:bg-white/6 my-1" />

          {/* Total */}
          <div className="flex justify-between text-[16px] font-bold">
            <span>Total</span>
            <span className="text-red-600 dark:text-red-500">
              R$ {Number(displayTotal || 0).toFixed(2).replace(".", ",")}
            </span>
          </div>
        </div>
      </div>

      {/* Payment method */}
      <div className="mb-5">
        <p className="text-[13px] font-semibold text-zinc-900 dark:text-white mb-2">Método de pagamento</p>
        <div className="flex items-center justify-between bg-white dark:bg-[#18181c] border border-zinc-200 dark:border-white/8 rounded-xl px-4 py-3 shadow-sm">
          <div className="flex items-center gap-3">
            {/* PIX icon */}
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 flex items-center justify-center">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M6.5 17.5L3 21L6.5 17.5ZM17.5 6.5L21 3L17.5 6.5ZM6.5 6.5L3 3L6.5 6.5ZM17.5 17.5L21 21L17.5 17.5Z" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M12 2C6.477 2 2 6.477 2 12C2 17.523 6.477 22 12 22C17.523 22 22 17.523 22 12C22 6.477 17.523 2 12 2Z" stroke="#10b981" strokeWidth="1.5"/>
                <path d="M8 12H16M12 8V16" stroke="#10b981" strokeWidth="2" strokeLinecap="round"/>
              </svg>
            </div>
            <div>
              <p className="text-[13px] font-semibold text-zinc-900 dark:text-white">PIX</p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Aprovação imediata</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-600" />
        </div>
      </div>

      {/* Error */}
      {errorMessage && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 p-3.5 rounded-xl text-xs text-center mb-4">
          <p className="font-semibold">{errorMessage}</p>
        </div>
      )}

      {/* Checkout button */}
      <button
        onClick={handleCheckout}
        disabled={isProcessing}
        className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-500 text-white font-bold py-4 rounded-2xl transition-colors disabled:opacity-50 text-[15px] mb-4 cursor-pointer"
      >
        {isProcessing ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin" />
            Gerando pagamento...
          </>
        ) : (
          <>
            Finalizar compra
            <ArrowRight className="w-5 h-5" />
          </>
        )}
      </button>

      <CardBuyButton
        storeSlug={storeSlug}
        items={items.map((i) => ({ id: i.id, quantity: i.quantity, isCombo: i.isCombo, comboId: i.comboId }))}
        amount={displayTotal}
        title="Carrinho"
        couponCode={appliedCoupon?.code}
        className="-mt-2 mb-4 !border-zinc-300 dark:!border-white/15 !text-zinc-900 dark:!text-white"
        onPaid={markPaidFromOrder}
      />

      {/* Telegram notice */}
      <div className="flex items-start gap-2.5 bg-white dark:bg-[#18181c] border border-zinc-200 dark:border-white/6 rounded-xl px-3 py-3 shadow-sm">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="text-[#229ED9] flex-shrink-0 mt-0.5">
          <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12L7.09 13.843l-2.963-.924c-.644-.203-.657-.644.136-.953l11.57-4.461c.537-.194 1.006.131.832.916h.029z"/>
        </svg>
        <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Após o pagamento, você recebe o acesso diretamente no seu Telegram.
        </p>
      </div>

      {/* PIX CHECKOUT OVERLAY MODAL */}
      <PixPaymentModal
        isOpen={isPixModalOpen && Boolean(pixState)}
        onClose={() => setIsPixModalOpen(false)}
        pixCode={pixState?.qrCode}
        qrCodeBase64={pixState?.qrCodeBase64}
        amount={pixState?.amount}
        subtotal={pixState?.subtotal}
        progressiveDiscount={pixState?.progressiveDiscount}
        couponDiscount={pixState?.couponDiscount}
        totalDiscount={pixState?.totalDiscount}
        itemsCount={items.reduce((acc, i) => acc + i.quantity, 0)}
        orderId={pixState?.orderId}
        expiresAt={pixState?.expiresAt}
        productTitle="Carrinho de Compras"
        status="pending"
        onCheckStatus={handleCheckStatus}
        isCheckingStatus={isCheckingStatus}
      />
    </div>
  );
}
