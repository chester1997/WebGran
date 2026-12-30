"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "@/components/ui/PlainLink";
import { Search, MessageCircle } from "lucide-react";
import { parseSupportConfig, openSupportLink } from "@/lib/support/support-helper";

/**
 * Topo do Tema V2: fixo no alto, sempre com o fundo escuro da página.
 * Suporte à esquerda, logo e nome no meio, busca à direita. A logo aparece inteira (larga ou alta, com fundo transparente).
 * Ao rolar, ganha uma linha de divisão embaixo (e o conteúdo passa por baixo dele).
 */
export function V2Header({
  storeSlug,
  name,
  logoUrl,
  supportType,
  supportValue,
}: {
  storeSlug: string;
  name: string;
  logoUrl: string | null;
  supportType?: string | null;
  supportValue?: string | null;
}) {
  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.classList.remove("light");
  }, []);
  const ref = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const scroller = (ref.current?.closest("main") as HTMLElement | null) || null;
    const read = () => setScrolled((scroller ? scroller.scrollTop : window.scrollY) > 4);
    read();
    const target: HTMLElement | Window = scroller || window;
    target.addEventListener("scroll", read, { passive: true });
    return () => target.removeEventListener("scroll", read);
  }, []);
  const support = parseSupportConfig(supportType, supportValue);
  const iconBtn = "w-10 h-10 rounded-[10px] flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/[0.08] active:scale-95 transition";
  return (
    <header
      ref={ref}
      className={`sticky top-0 z-40 w-full bg-[#0b0b0e]/95 backdrop-blur-md border-b transition-colors duration-200 ${scrolled ? "border-white/[0.09]" : "border-transparent"}`}
    >
      <div className="w-full max-w-[560px] mx-auto px-3 h-[60px] grid grid-cols-[40px_1fr_40px] items-center gap-2">
        {support.isValid ? (
          <button type="button" aria-label="Suporte" onClick={() => openSupportLink(support)} className={iconBtn}>
            <MessageCircle className="w-[21px] h-[21px]" strokeWidth={1.9} />
          </button>
        ) : (
          <span />
        )}
        <Link href={`/miniapp/${storeSlug}/profile`} className="min-w-0 h-full flex items-center justify-center gap-2.5">
          {logoUrl && (
            // Sem moldura: a logo aparece inteira (larga, alta ou com fundo transparente)
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={name || "Logo"} className={`h-10 w-auto object-contain shrink-0 ${name ? "max-w-[45%]" : "max-w-full"}`} />
          )}
          {name && <span className="text-[19px] font-bold tracking-tight text-white truncate">{name}</span>}
        </Link>
        <Link href={`/miniapp/${storeSlug}/search`} aria-label="Buscar" className={iconBtn}>
          <Search className="w-[21px] h-[21px]" strokeWidth={1.9} />
        </Link>
      </div>
    </header>
  );
}
