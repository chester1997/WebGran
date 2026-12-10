"use client";

import React, { useEffect, useRef, useState } from "react";

/**
 * Faixa fixa no topo do Mini App (tema Padrão), igual ao Tema XDs:
 * no alto fica transparente (mesma cor do fundo); ao rolar, fica por cima do conteúdo
 * com fundo desfocado e sombra. O conteúdo (a pílula do topo) vem como children.
 */
export function StudioStickyBar({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    // O Mini App rola dentro do <main>, não da janela
    const scroller = (ref.current?.closest("main") as HTMLElement | null) || null;
    const read = () => setScrolled((scroller ? scroller.scrollTop : window.scrollY) > 8);
    read();
    const target: HTMLElement | Window = scroller || window;
    target.addEventListener("scroll", read, { passive: true });
    return () => target.removeEventListener("scroll", read);
  }, []);

  return (
    <header
      ref={ref}
      data-scrolled={scrolled}
      className={`wg-topbar shrink-0 sticky top-0 z-40 w-full select-none transition-[background-color,box-shadow,backdrop-filter] duration-200 ${
        scrolled
          ? "bg-[#f4f5f7]/80 dark:bg-[#0d0e10]/80 backdrop-blur-xl shadow-[0_8px_24px_rgba(0,0,0,0.45)] border-b border-black/5 dark:border-white/[0.06]"
          : "bg-transparent border-b border-transparent"
      }`}
    >
      <div className="w-full max-w-[460px] mx-auto px-4 py-2">{children}</div>
    </header>
  );
}
