"use client";

import { useEffect, useRef, useState, useTransition, type InputHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import type { Res } from "./actions";

export const CARD = "rounded-[8px] border border-white/[0.08] bg-[#141519]";
export const INPUT = "h-11 w-full min-w-0 rounded-[6px] border border-white/[0.12] bg-[#0f0f10] px-3.5 text-[16px] text-white outline-none transition-colors placeholder:text-zinc-600 focus:border-[#3b82f6] sm:text-[14.5px] [color-scheme:dark]";
const BTN = "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[6px] px-4 text-[14px] font-semibold outline-none transition-[background-color,transform] duration-150 focus-visible:ring-2 focus-visible:ring-[#93c5fd] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";
export const PRIMARY = `${BTN} bg-[#2563eb] text-white hover:bg-[#3b82f6]`;
export const SECONDARY = `${BTN} border border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]`;

export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");

/** Executa uma ação do admin, mostra o erro e atualiza os dados da tela. */
export function useAct() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const act = (fn: () => Promise<Res>, done?: () => void) => {
    setError("");
    start(async () => {
      const r = await fn().catch(() => ({ ok: false as const, error: "Sem conexão. Tente de novo." }));
      if (!r.ok) return setError(r.error);
      done?.();
      router.refresh();
    });
  };
  return { busy, error, setError, act };
}

export function Modal({ title, onClose, children, footer, onSubmit }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; onSubmit?: () => void }) {
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        noValidate
        onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}
        className="flex max-h-[92dvh] w-full max-w-[560px] flex-col rounded-t-[12px] border border-white/[0.1] bg-[#141519] sm:rounded-[10px]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] py-3 pl-5 pr-3 sm:pl-6">
          <h2 className="min-w-0 truncate text-[16.5px] font-semibold text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid h-10 w-10 shrink-0 place-items-center rounded-[6px] text-zinc-400 hover:bg-white/[0.06] hover:text-white"><X className="h-4 w-4" /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
        {footer && <footer className="border-t border-white/[0.07] px-5 py-4 sm:px-6">{footer}</footer>}
      </form>
    </div>,
    document.body
  );
}

export function SaveFooter({ busy, error, label, onClose }: { busy: boolean; error: string; label: string; onClose: () => void }) {
  return (
    <>
      {error && <p role="alert" className="mb-3 text-[13.5px] text-red-300">{error}</p>}
      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={onClose} className={SECONDARY}>Cancelar</button>
        <button type="submit" disabled={busy} className={PRIMARY}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{label}</button>
      </div>
    </>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-[13.5px] font-medium text-zinc-200">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-pretty text-[13px] leading-snug text-zinc-500">{hint}</span>}
    </label>
  );
}

export function Affix({ before, after, ...input }: { before?: string; after?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="flex h-11 items-center gap-2 rounded-[6px] border border-white/[0.12] bg-[#0f0f10] px-3.5 transition-colors focus-within:border-[#3b82f6]">
      {before && <span className="text-[14.5px] text-zinc-500">{before}</span>}
      <input autoComplete="off" {...input} className="h-full w-full min-w-0 flex-1 bg-transparent text-[16px] tabular-nums text-white outline-none placeholder:text-zinc-600 sm:text-[14.5px]" />
      {after && <span className="shrink-0 text-[13px] text-zinc-500">{after}</span>}
    </span>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-[6px] border px-3.5 text-[14px] transition-colors ${checked ? "border-[#3b82f6]/50 bg-[#3b82f6]/10 text-white" : "border-white/[0.1] text-zinc-400 hover:border-white/20"}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#3b82f6]" />
      {children}
    </label>
  );
}

export function Tag({ tone, children }: { tone: "blue" | "amber" | "gray"; children: ReactNode }) {
  const c = { blue: "border-[#3b82f6]/35 bg-[#3b82f6]/12 text-[#93c5fd]", amber: "border-amber-400/30 bg-amber-400/10 text-amber-200", gray: "border-white/[0.1] bg-white/[0.04] text-zinc-400" }[tone];
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-[5px] border px-2 py-0.5 text-[12.5px] font-medium ${c}`}>{children}</span>;
}

export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex h-11 rounded-[6px] border border-white/[0.1] bg-[#0f0f10] p-1">
      {options.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={`flex-1 rounded-[4px] px-3 text-[13.5px] font-medium transition-colors ${value === id ? "bg-[#2563eb] text-white" : "text-zinc-400 hover:text-white"}`}>{name}</button>
      ))}
    </div>
  );
}
