"use client";

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export type FieldOption = {
  value: string;
  label: string;
  /** Bolinha de cor antes do nome (ex.: badges). Aceita um gradiente CSS. */
  dot?: string;
  hint?: string;
};

/**
 * Seletor no mesmo visual dos campos do formulário (fundo escuro, borda fina, cantos levemente
 * arredondados). Substitui o <select> nativo, cuja lista abre no estilo do sistema.
 * O destaque usa a cor da página (`--cc`); sem ela, o azul da plataforma.
 */
export function FieldSelect({
  value,
  onChange,
  options,
  placeholder = "Selecione",
  size = "md",
  id,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: FieldOption[];
  placeholder?: string;
  /** md = 40px; lg = 44px no celular e 40px no desktop */
  size?: "md" | "lg";
  id?: string;
  ariaLabel?: string;
}) {
  const autoId = useId();
  const listId = `${id || autoId}-list`;
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number; cc: string } | null>(null);

  const current = options.find((o) => o.value === value);

  const place = () => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const want = Math.min(options.length * 38 + 10, 300);
    // A lista vai para o <body>: leva junto a cor de destaque do formulário
    const cc = getComputedStyle(el).getPropertyValue("--cc").trim() || "#3b82f6";
    if (below >= Math.min(want, 180) || below >= above) {
      setPos({ left: r.left, width: r.width, top: r.bottom + 4, maxH: Math.max(Math.min(want, below - 4), 120), cc });
    } else {
      setPos({ left: r.left, width: r.width, bottom: window.innerHeight - r.top + 4, maxH: Math.max(Math.min(want, above - 4), 120), cc });
    }
  };

  const openList = () => {
    place();
    setActive(Math.max(options.findIndex((o) => o.value === value), 0));
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    const onMove = () => place();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    btnRef.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const o = options[active];
      if (o) pick(o.value);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  const Dot = ({ c }: { c?: string }) =>
    c ? <span aria-hidden="true" className="shrink-0 w-2.5 h-2.5 rounded-full ring-1 ring-white/15" style={{ background: c }} /> : null;

  const h = size === "lg" ? "h-[44px] sm:h-[40px] text-[15px] sm:text-[14px]" : "h-[40px] text-[13px]";

  return (
    <>
      <button
        ref={btnRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKey}
        className={`w-full ${h} bg-[#111113] border rounded-[8px] px-3 flex items-center gap-2 text-left text-[#f4f4f5] transition-colors focus:outline-none ${
          open ? "border-[var(--cc,#3b82f6)]" : "border-[#2a2a2f] hover:border-[#3a3a40] focus-visible:border-[var(--cc,#3b82f6)]"
        }`}
      >
        <Dot c={current?.dot} />
        <span className={`flex-1 min-w-0 truncate ${current ? "" : "text-[#71717a]"}`}>{current?.label ?? placeholder}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-[#71717a] transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
      </button>

      {open &&
        pos &&
        typeof document !== "undefined" &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH, ["--cc" as any]: pos.cc }}
            className="z-[200] overflow-y-auto rounded-[8px] border border-[#2a2a2f] bg-[#141416] p-1 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
          >
            {options.map((o, i) => {
              const sel = o.value === value;
              return (
                <li
                  key={o.value || "__empty"}
                  data-idx={i}
                  role="option"
                  aria-selected={sel}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(o.value)}
                  className={`flex items-center gap-2.5 h-[34px] px-2.5 rounded-[6px] cursor-pointer text-[13px] select-none ${
                    i === active ? "bg-white/[0.06]" : ""
                  } ${sel ? "text-white font-medium" : "text-[#d4d4d8]"}`}
                >
                  <Dot c={o.dot} />
                  <span className="flex-1 min-w-0 truncate">{o.label}</span>
                  {o.hint && <span className="shrink-0 text-[11.5px] text-[#71717a]">{o.hint}</span>}
                  {sel && <Check className="w-3.5 h-3.5 shrink-0 text-[var(--cc,#3b82f6)]" strokeWidth={2.5} />}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </>
  );
}
