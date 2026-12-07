"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Setas para passar os carrosséis para os lados — só no PC (mouse), onde não dá para arrastar com o dedo.
 * No celular não aparecem. Envolve uma seção e controla a primeira fileira (.xds-row) dentro dela.
 */
export function V2RowArrows({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ left: false, right: false, top: 0 });

  const row = useCallback(() => ref.current?.querySelector<HTMLElement>(".xds-row") || null, []);

  useEffect(() => {
    const el = row();
    if (!el) return;
    const read = () => {
      const wrap = ref.current?.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      setState({
        left: el.scrollLeft > 4,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
        top: wrap ? r.top - wrap.top + r.height / 2 : 0,
      });
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      ro.disconnect();
    };
  }, [row]);

  const go = (dir: 1 | -1) => {
    const el = row();
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  const btn =
    "absolute z-20 -translate-y-1/2 w-9 h-9 rounded-full bg-black/75 border border-white/15 text-white items-center justify-center shadow-[0_6px_16px_rgba(0,0,0,0.5)] hover:bg-black/90 active:scale-95 transition hidden [@media(hover:hover)_and_(pointer:fine)]:flex";

  return (
    <div ref={ref} className="relative w-full max-w-[560px] mx-auto">
      {children}
      {state.left && (
        <button type="button" aria-label="Voltar" onClick={() => go(-1)} className={`${btn} left-2`} style={{ top: state.top }}>
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}
      {state.right && (
        <button type="button" aria-label="Avançar" onClick={() => go(1)} className={`${btn} right-2`} style={{ top: state.top }}>
          <ChevronRight className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
