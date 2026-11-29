"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search, MessageCircle } from "lucide-react";
import { parseSupportConfig, openSupportLink } from "@/lib/support/support-helper";

/** Topo do Tema XDs: logo do bot + nome, fixo no alto; à direita, Busca e Suporte */
export function XdsHeader({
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
  // No alto: mesma cor do fundo. Ao rolar: fica por cima do conteúdo, com fundo desfocado e sombra
  const ref = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const scroller = (ref.current?.closest("main") as HTMLElement | null) || null;
    const read = () => setScrolled((scroller ? scroller.scrollTop : window.scrollY) > 8);
    read();
    const target: HTMLElement | Window = scroller || window;
    target.addEventListener("scroll", read, { passive: true });
    return () => target.removeEventListener("scroll", read);
  }, []);
  const initial = (name || "L").trim().charAt(0).toUpperCase();
  const support = parseSupportConfig(supportType, supportValue);
  const iconBtn = "w-10 h-10 rounded-full flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/10 active:scale-95 transition";
  return (
    <header
      ref={ref}
      className={`sticky top-0 z-40 w-full transition-[background-color,box-shadow,backdrop-filter] duration-200 ${
        scrolled ? "bg-[#0d0e10]/80 backdrop-blur-xl shadow-[0_8px_24px_rgba(0,0,0,0.55)] border-b border-white/[0.06]" : "bg-transparent border-b border-transparent"
      }`}
    >
      <div className="w-full max-w-[560px] mx-auto px-4 pt-4 pb-3 flex items-center gap-2">
        <Link href={`/miniapp/${storeSlug}/profile`} className="mr-auto inline-flex items-center gap-3 min-w-0">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="w-10 h-10 rounded-[9px] object-cover ring-1 ring-white/15 shrink-0" />
          ) : (
            <span className="w-10 h-10 rounded-[9px] bg-zinc-800 ring-1 ring-white/15 flex items-center justify-center text-sm font-bold text-white shrink-0">{initial}</span>
          )}
          <span className="text-[24px] font-bold tracking-tight text-white truncate">{name}</span>
        </Link>
        <Link href={`/miniapp/${storeSlug}/search`} aria-label="Buscar" className={iconBtn}>
          <Search className="w-[22px] h-[22px]" strokeWidth={1.9} />
        </Link>
        {support.isValid && (
          <button type="button" aria-label="Suporte" onClick={() => openSupportLink(support)} className={iconBtn}>
            <MessageCircle className="w-[22px] h-[22px]" strokeWidth={1.9} />
          </button>
        )}
      </div>
    </header>
  );
}

/** Categorias no topo: botões quadrados com cantos levemente arredondados */
export function XdsCategoryChips({ storeSlug, categories }: { storeSlug: string; categories: { id: string; name: string; slug: string }[] }) {
  if (categories.length === 0) return null;
  return (
    <nav aria-label="Categorias" className="w-full max-w-[560px] mx-auto">
      <div className="flex gap-2 overflow-x-auto no-scrollbar px-4 py-1">
        {categories.map((c) => (
          <Link
            key={c.id}
            href={`/miniapp/${storeSlug}/category/${c.slug}`}
            className="shrink-0 h-10 px-4 inline-flex items-center rounded-[8px] border border-white/[0.12] bg-white/[0.06] hover:bg-white/[0.1] active:scale-[0.97] transition text-[14px] font-medium text-zinc-100 whitespace-nowrap"
          >
            {c.name}
          </Link>
        ))}
      </div>
    </nav>
  );
}
