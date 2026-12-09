"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Loader2, CreditCard, CheckCircle2, ShieldCheck } from "lucide-react";
import { getCardCheckoutConfig } from "@/app/miniapp/[slug]/cart/actions";
import type { CardPaymentInput } from "@/lib/payments/mp-card";

/**
 * Cartão de crédito no Mini App (Mercado Pago, à vista). Fase de testes: só a loja da conta proprietária.
 *
 * O formulário é o oficial do Mercado Pago (Card Payment Brick): o número do cartão é digitado
 * dentro dele e vira um token no navegador; o nosso servidor só recebe esse token.
 */

const SDK_URL = "https://sdk.mercadopago.com/js/v2";
let sdkPromise: Promise<void> | null = null;
function loadSdk(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("sem navegador"));
  if ((window as any).MercadoPago) return Promise.resolve();
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SDK_URL;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        sdkPromise = null;
        reject(new Error("Não foi possível carregar o formulário do cartão."));
      };
      document.head.appendChild(s);
    });
  }
  return sdkPromise;
}

const configCache = new Map<string, Promise<{ enabled: boolean; publicKey: string | null }>>();
/** O cartão aparece nesta loja? (só a conta proprietária, com o Mercado Pago conectado) */
export function useCardCheckout(storeSlug: string) {
  const [config, setConfig] = useState<{ enabled: boolean; publicKey: string | null }>({ enabled: false, publicKey: null });
  useEffect(() => {
    let alive = true;
    if (!configCache.has(storeSlug)) configCache.set(storeSlug, getCardCheckoutConfig(storeSlug).catch(() => ({ enabled: false, publicKey: null })));
    configCache.get(storeSlug)!.then((c) => alive && setConfig(c));
    return () => {
      alive = false;
    };
  }, [storeSlug]);
  return config;
}

export type CardPayResult = { ok: true; pending?: boolean } | { ok: false; error: string };

export function CardPaymentSheet({
  open,
  onClose,
  publicKey,
  amount,
  title,
  onPay,
}: {
  open: boolean;
  onClose: () => void;
  publicKey: string;
  amount: number;
  title?: string;
  /** Recebe o token do cartão e fecha o pedido no servidor */
  onPay: (card: CardPaymentInput) => Promise<CardPayResult>;
}) {
  const containerId = `wg-card-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const controllerRef = useRef<any>(null);
  const onPayRef = useRef(onPay);
  onPayRef.current = onPay;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | "paid" | "pending">(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDone(null);
    (async () => {
      try {
        await loadSdk();
        if (cancelled) return;
        const mp = new (window as any).MercadoPago(publicKey, { locale: "pt-BR" });
        const controller = await mp.bricks().create("cardPayment", containerId, {
          initialization: { amount: Number(amount.toFixed(2)) },
          customization: {
            paymentMethods: { maxInstallments: 1, minInstallments: 1 },
            visual: { style: { theme: "dark" }, hidePaymentButton: false },
          },
          callbacks: {
            onReady: () => !cancelled && setLoading(false),
            onError: (e: any) => {
              console.warn("[CardPaymentSheet] brick:", e?.message || e);
            },
            onSubmit: (formData: any) =>
              new Promise<void>(async (resolve, reject) => {
                setError(null);
                try {
                  const r = await onPayRef.current({
                    token: formData?.token,
                    paymentMethodId: formData?.payment_method_id,
                    issuerId: formData?.issuer_id ? String(formData.issuer_id) : null,
                    payerEmail: formData?.payer?.email || null,
                    identificationType: formData?.payer?.identification?.type || null,
                    identificationNumber: formData?.payer?.identification?.number || null,
                  });
                  if (r.ok) {
                    setDone(r.pending ? "pending" : "paid");
                    resolve();
                  } else {
                    setError(r.error);
                    reject();
                  }
                } catch {
                  setError("Erro de conexão. Tente de novo.");
                  reject();
                }
              }),
          },
        });
        if (cancelled) controller?.unmount?.();
        else controllerRef.current = controller;
      } catch (e) {
        if (!cancelled) {
          setLoading(false);
          setError((e as Error)?.message || "Não foi possível abrir o pagamento no cartão.");
        }
      }
    })();
    return () => {
      cancelled = true;
      try {
        controllerRef.current?.unmount?.();
      } catch {}
      controllerRef.current = null;
    };
  }, [open, publicKey, amount, containerId]);

  if (!open || typeof document === "undefined") return null;
  const money = `R$ ${Number(amount || 0).toFixed(2).replace(".", ",")}`;

  return createPortal(
    <div className="fixed inset-0 z-[140] flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Pagar com cartão">
      <button type="button" aria-label="Fechar" onClick={onClose} className="absolute inset-0 bg-black/70" />
      <div className="relative w-full max-w-[560px] max-h-[92dvh] flex flex-col rounded-t-[16px] bg-[#121214] border-t border-white/10 text-white overflow-hidden">
        <div className="shrink-0 flex items-center gap-3 px-4 pt-4 pb-3 border-b border-white/[0.06]">
          <span className="w-9 h-9 rounded-[9px] bg-white/[0.06] flex items-center justify-center shrink-0">
            <CreditCard className="w-[18px] h-[18px] text-[#3b82f6]" />
          </span>
          <div className="mr-auto min-w-0">
            <p className="text-[16px] font-bold leading-tight">Pagar com cartão</p>
            <p className="text-[12px] text-zinc-400 truncate">{title ? `${title} · ` : ""}{money} à vista</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-[9px] bg-white/[0.08] flex items-center justify-center shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom,0px))]">
          {done ? (
            <div className="py-10 flex flex-col items-center text-center">
              <CheckCircle2 className="w-14 h-14 text-[#3b82f6]" />
              <p className="mt-3 text-[18px] font-bold">{done === "paid" ? "Pagamento aprovado!" : "Pagamento em análise"}</p>
              <p className="mt-1 text-[13px] text-zinc-400 max-w-[280px]">
                {done === "paid" ? "Seu acesso já foi liberado." : "Assim que o Mercado Pago aprovar, seu acesso é liberado automaticamente."}
              </p>
              <button type="button" onClick={onClose} className="mt-6 h-11 px-7 rounded-[10px] bg-[#3b82f6] text-white text-[14px] font-bold">
                Continuar
              </button>
            </div>
          ) : (
            <>
              {loading && (
                <div className="py-10 flex items-center justify-center gap-2 text-[13px] text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin" /> Carregando o formulário seguro...
                </div>
              )}
              {error && <p className="mb-3 text-[12.5px] text-red-300 bg-red-500/10 border border-red-500/25 rounded-[8px] px-3 py-2">{error}</p>}
              <div id={containerId} />
              <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
                <ShieldCheck className="w-3.5 h-3.5" /> Pagamento processado pelo Mercado Pago. Os dados do cartão não passam pela loja.
              </p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Botão "Pagar com cartão" + janela do cartão, pronto para qualquer tela de compra.
 * Só aparece na loja da conta proprietária com o Mercado Pago conectado (chave pública salva).
 */
export function CardBuyButton({
  storeSlug,
  items,
  amount,
  title,
  couponCode,
  className = "",
  onPaid,
}: {
  storeSlug: string;
  items: { id: string; quantity: number; isCombo?: boolean; comboId?: string | null }[];
  amount: number;
  title?: string;
  couponCode?: string;
  className?: string;
  /** Pago (aprovado na hora): chamado quando o cliente fecha a janela */
  onPaid?: (orderId: string) => void;
}) {
  const config = useCardCheckout(storeSlug);
  const [open, setOpen] = useState(false);
  const paidOrder = useRef<string | null>(null);
  if (!config.enabled || !config.publicKey || items.length === 0) return null;

  const pay = async (card: CardPaymentInput): Promise<CardPayResult> => {
    const { createCardCheckout } = await import("@/app/miniapp/[slug]/cart/actions");
    const r = await createCardCheckout(storeSlug, items, card, couponCode);
    if (!r.success) return { ok: false, error: r.error || "O cartão foi recusado. Tente outro cartão ou pague com Pix." };
    if (r.card?.status === "approved") {
      paidOrder.current = r.orderId || null;
      return { ok: true };
    }
    return { ok: true, pending: true };
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`w-full h-11 rounded-[10px] border border-[#c4b5fd]/40 bg-[#8b5cf6] hover:bg-[#7c4ff0] shadow-[0_0_18px_-4px_rgba(167,139,250,0.6)] text-white text-[14px] font-semibold flex items-center justify-center gap-2 active:scale-[0.99] transition ${className}`}
      >
        <CreditCard className="w-[18px] h-[18px]" /> Pagar com cartão
      </button>
      <CardPaymentSheet
        open={open}
        onClose={() => {
          setOpen(false);
          const id = paidOrder.current;
          paidOrder.current = null;
          if (id) onPaid?.(id);
        }}
        publicKey={config.publicKey}
        amount={amount}
        title={title}
        onPay={pay}
      />
    </>
  );
}
