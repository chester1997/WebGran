"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import VideoPlans from "./VideoPlans";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentPlanName?: string | null;
  onSuccess?: () => void;
}

/** Trocar ou renovar o plano da Biblioteca de Vídeos. */
export function VideoPlanUpgradeModal({ isOpen, onClose, currentPlanName, onSuccess }: Props) {
  useEffect(() => {
    if (!isOpen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/80 p-3 sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Planos da Biblioteca de Vídeos" onClick={(e) => e.stopPropagation()} className="mx-auto w-full max-w-[1320px] rounded-[12px] border border-white/[0.1] bg-[#0a0a0c] p-4 sm:p-7">
        <header className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[22px] font-semibold tracking-tight text-white">Planos da Biblioteca de Vídeos</h2>
            <p className="mt-1 text-[14px] text-zinc-400">Renovar o mesmo plano soma 30 dias. Trocar de plano começa um novo período de 30 dias hoje.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid h-10 w-10 shrink-0 place-items-center rounded-[6px] text-zinc-400 hover:bg-white/[0.06] hover:text-white"><X className="h-5 w-5" /></button>
        </header>
        <VideoPlans
          currentPlanName={currentPlanName}
          onPaid={() => {
            onSuccess?.();
            onClose();
          }}
        />
      </div>
    </div>,
    document.body
  );
}
