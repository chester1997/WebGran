"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Copy, Check, Loader2, CircleCheck, AlertCircle, RefreshCw } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { isValidPixCode } from "@/components/payments/PixPaymentCard";
import type { PixPaymentModalProps } from "@/components/payments/PixPaymentModal";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Pop-up do Pix no Tema XDs: folha que sobe de baixo, escura, cantos levemente arredondados,
 * botão branco. Os tamanhos acompanham a altura da tela para caber inteiro, sem rolagem.
 */
export function XdsPixSheet({
  onClose,
  pixCode,
  qrCodeBase64,
  amount,
  subtotal,
  totalDiscount,
  progressiveDiscount,
  couponDiscount,
  orderId,
  productTitle,
  status = "pending",
  expiresAt,
  onCopy,
  onRetry,
  onCheckStatus,
  isCheckingStatus,
}: Omit<PixPaymentModalProps, "isOpen">) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const valid = isValidPixCode(pixCode);
  const code = valid ? pixCode!.trim() : "";
  const total = amount !== undefined && amount !== null ? Number(amount) : null;
  const discount =
    totalDiscount !== undefined && totalDiscount !== null
      ? Number(totalDiscount)
      : Number(progressiveDiscount || 0) + Number(couponDiscount || 0);
  const sub = subtotal !== undefined && subtotal !== null ? Number(subtotal) : null;
  const expiresLabel = (() => {
    if (!expiresAt) return null;
    const d = new Date(expiresAt);
    return isNaN(d.getTime()) ? null : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  })();

  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {}
      ta.remove();
    }
    try {
      (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("success");
    } catch {}
    setCopied(true);
    onCopy?.();
    setTimeout(() => setCopied(false), 2500);
  };

  const paid = status === "paid";
  const failed = status === "expired" || status === "failed";

  // Direto no <body>: dentro da página o menu de baixo ficava por cima e cortava o pop-up
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end justify-center" role="presentation">
      <div
        className={`absolute inset-0 bg-black/75 backdrop-blur-sm transition-opacity duration-200 ${shown ? "opacity-100" : "opacity-0"}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="xds-pix-title"
        className={`relative w-full max-w-[480px] max-h-[100dvh] overflow-hidden bg-[#141519] border-t border-x border-white/[0.08] rounded-t-[14px] text-white shadow-[0_-12px_40px_rgba(0,0,0,0.6)] transition-transform duration-300 ease-out ${
          shown ? "translate-y-0" : "translate-y-full"
        }`}
        style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-white/15" />

        <div className="px-4 pt-[min(12px,1.6dvh)] flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="xds-pix-title" className="text-[19px] font-bold tracking-tight leading-tight">
              {paid ? "Pagamento confirmado" : failed ? "Pix expirado" : "Pague com Pix"}
            </h2>
            {productTitle && <p className="mt-0.5 text-[12.5px] text-zinc-400 truncate">{productTitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="shrink-0 w-9 h-9 rounded-[8px] bg-white/[0.06] hover:bg-white/[0.1] flex items-center justify-center text-zinc-300 active:scale-95 transition"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        {paid ? (
          <div className="px-4 py-8 flex flex-col items-center text-center">
            <CircleCheck className="w-14 h-14 text-emerald-400" strokeWidth={1.6} />
            <p className="mt-3 text-[14px] text-zinc-300">Seu acesso já foi liberado.</p>
            <button type="button" onClick={onClose} className="xds-accent mt-5 w-full h-11 rounded-[8px] bg-white text-[#0d0e10] text-[14px] font-bold">
              Continuar
            </button>
          </div>
        ) : failed || !valid ? (
          <div className="px-4 py-8 flex flex-col items-center text-center">
            <AlertCircle className="w-12 h-12 text-red-400" strokeWidth={1.6} />
            <p className="mt-3 text-[14px] text-zinc-300">
              {failed ? "Este Pix não vale mais. Gere um novo para continuar." : "Não foi possível gerar o código Pix."}
            </p>
            {onRetry && (
              <button type="button" onClick={onRetry} className="xds-accent mt-5 w-full h-11 rounded-[8px] bg-white text-[#0d0e10] text-[14px] font-bold inline-flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4" />
                Gerar novo Pix
              </button>
            )}
          </div>
        ) : (
          <div className="px-4">
            {/* Valor + situação */}
            <div className="mt-[min(14px,1.8dvh)] flex items-end justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">Total</span>
                <span className="block text-[28px] leading-none font-bold tracking-tight">{total !== null ? brl(total) : "—"}</span>
                {discount > 0 && sub !== null && (
                  <span className="mt-1 block text-[11.5px] text-zinc-500">
                    <s>{brl(sub)}</s> <span className="text-emerald-400 font-semibold">−{brl(discount)}</span>
                  </span>
                )}
              </div>
              <span className="shrink-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[7px] bg-amber-400/10 border border-amber-400/25 text-[11.5px] font-semibold text-amber-300">
                <Loader2 className="w-3 h-3 animate-spin" />
                Aguardando
              </span>
            </div>

            {/* QR Code: encolhe em telas baixas para caber sem rolagem */}
            <div className="mt-[min(14px,1.8dvh)] flex justify-center">
              <div className="bg-white rounded-[10px] p-2.5" style={{ width: "min(58vw, 26dvh, 220px)", aspectRatio: "1 / 1" }}>
                {qrCodeBase64 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrCodeBase64.startsWith("data:") ? qrCodeBase64 : `data:image/png;base64,${qrCodeBase64}`}
                    alt="QR Code do Pix"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <QRCodeSVG value={code} size={230} bgColor="#FFFFFF" fgColor="#000000" level="M" marginSize={0} className="w-full h-full" />
                )}
              </div>
            </div>
            <p className="mt-2 text-center text-[11.5px] text-zinc-500">
              Escaneie no app do banco ou copie o código
              {expiresLabel ? ` · vale até ${expiresLabel}` : ""}
            </p>

            {/* Copia e cola */}
            <button
              type="button"
              onClick={copy}
              className="mt-[min(12px,1.6dvh)] w-full h-11 px-3 rounded-[8px] bg-black/40 border border-white/[0.1] flex items-center gap-2 text-left active:scale-[0.99] transition"
              aria-label="Copiar código Pix"
            >
              <span className="flex-1 min-w-0 truncate font-mono text-[12px] text-zinc-400">{code}</span>
              <Copy className="w-4 h-4 text-zinc-500 shrink-0" />
            </button>

            <button
              type="button"
              onClick={copy}
              className={`mt-2 w-full h-12 rounded-[8px] text-[14.5px] font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition ${
                copied ? "bg-emerald-500 text-white" : "xds-accent bg-white text-[#0d0e10] hover:bg-zinc-200"
              }`}
            >
              {copied ? <Check className="w-[18px] h-[18px]" strokeWidth={2.6} /> : <Copy className="w-[18px] h-[18px]" />}
              {copied ? "Código copiado!" : "Copiar código Pix"}
            </button>

            {onCheckStatus && (
              <button
                type="button"
                onClick={onCheckStatus}
                disabled={isCheckingStatus}
                className="mt-2 w-full h-10 rounded-[8px] border border-white/[0.12] bg-white/[0.04] text-[13px] font-semibold text-zinc-200 inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {isCheckingStatus ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Já paguei
              </button>
            )}

            <p className="mt-[min(12px,1.6dvh)] text-center text-[11px] leading-snug text-zinc-500">
              O acesso é liberado sozinho assim que o pagamento cair.
              {orderId ? ` Pedido #${orderId.replace(/-/g, "").slice(0, 8)}` : ""}
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
