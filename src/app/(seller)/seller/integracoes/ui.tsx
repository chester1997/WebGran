"use client";

import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";

export const SURFACE = "rounded-[10px] border border-white/[0.07] bg-[#121316]";
export const INPUT =
  "w-full h-10 rounded-[6px] bg-[#0b0c0f] border border-white/[0.09] px-3 text-[13.5px] text-white placeholder:text-zinc-600 outline-none focus:border-[#3b82f6]/70";
export const BTN =
  "inline-flex items-center justify-center gap-2 h-9 px-4 rounded-[6px] bg-[#3b82f6] hover:bg-[#2f74e6] text-white text-[13px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed transition-colors";
export const BTN2 =
  "inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-zinc-200 text-[13px] hover:bg-white/[0.08] disabled:opacity-45 transition-colors";
export const ICON_BTN =
  "inline-flex items-center justify-center w-8 h-8 rounded-[6px] text-zinc-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors";

export type Msg = { ok: boolean; text: string } | null;

export function Alert({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <div role="status" className={`rounded-[8px] px-4 py-2.5 text-[13px] border ${msg.ok ? "bg-[#3b82f6]/10 border-[#3b82f6]/30 text-[#93c5fd]" : "bg-red-500/10 border-red-500/30 text-red-300"}`}>
      {msg.text}
    </div>
  );
}

export function Unavailable() {
  return (
    <div className={`${SURFACE} p-6 text-[13.5px] text-zinc-400`}>
      As Integrações ainda não foram ativadas no banco. Rode a migration <code className="text-zinc-200">0050_integrations</code> e recarregue a página.
    </div>
  );
}

export function CopyButton({ value, label = "Copiar" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`${BTN2} !h-8 shrink-0`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {}
      }}
    >
      {done ? <Check className="w-3.5 h-3.5 text-[#60a5fa]" /> : <Copy className="w-3.5 h-3.5" />}
      {done ? "Copiado" : label}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block mb-1.5 text-[12.5px] font-medium text-zinc-300">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-[11.5px] text-zinc-500">{hint}</span>}
    </label>
  );
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Fechar" onClick={onClose} className="absolute inset-0 bg-black/70" />
      <div className={`relative w-full ${wide ? "max-w-[680px]" : "max-w-[480px]"} max-h-[88dvh] flex flex-col rounded-t-[10px] sm:rounded-[10px] bg-[#121316] border border-white/[0.09]`}>
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
          <h2 className="text-[15px] font-semibold text-white truncate">{title}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} className={ICON_BTN}><X className="w-4 h-4" /></button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-4 border-t border-white/[0.06]">{footer}</div>}
      </div>
    </div>
  );
}

export function SaveButton({ busy, children, ...rest }: { busy: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={BTN} disabled={busy} {...rest}>
      {busy && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative w-9 h-5 rounded-full shrink-0 transition-colors disabled:opacity-40 ${on ? "bg-[#3b82f6]" : "bg-white/[0.14]"}`}>
      <span className={`absolute top-[2px] w-4 h-4 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-[2px]"}`} />
    </button>
  );
}

export function Pick({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`h-8 px-3 rounded-[6px] text-[12.5px] border transition-colors ${on ? "bg-[#3b82f6]/15 border-[#3b82f6]/50 text-white" : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200"}`}>
      {children}
    </button>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={`${SURFACE} px-5 py-4`}>
      <div className="text-[12.5px] text-zinc-400">{label}</div>
      <div className="mt-1 text-[24px] font-bold text-white tabular-nums">{value}</div>
    </div>
  );
}
