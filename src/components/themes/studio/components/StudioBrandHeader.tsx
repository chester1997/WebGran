"use client";

import React, { useEffect } from "react";
import Link from "@/components/ui/PlainLink";
import { StudioStickyBar } from "./StudioStickyBar";

/**
 * Topo do Mini App com a marca do bot (Personalização): logo enviada pelo vendedor + nome escolhido.
 * Substitui o "Olá, {cliente} / ID" só nos bots que têm Personalização salva.
 */
export function StudioBrandHeader({ storeSlug, name, logoUrl }: { storeSlug: string; name: string; logoUrl: string | null }) {
  useEffect(() => {
    // Mesmo comportamento do topo padrão: Mini App sempre no modo escuro
    document.documentElement.classList.add("dark");
    document.documentElement.classList.remove("light");
  }, []);

  const [firstWord, ...others] = (name || "").trim().split(/\s+/);
  const rest = others.join(" ");
  const initial = (name || "L").trim().charAt(0).toUpperCase();

  return (
    <StudioStickyBar>
      <div className="flex items-center justify-between py-0.5">
        <Link href={`/miniapp/${storeSlug}/profile`} className="flex items-center gap-3 select-none min-w-0">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={name} className="wg-logo w-10 h-10 aspect-square rounded-xl object-cover border border-zinc-200 dark:border-white/20 shadow-sm shrink-0" />
          ) : (
            <div className="wg-logo w-10 h-10 aspect-square rounded-xl bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-sm font-bold text-zinc-800 dark:text-white border border-zinc-300 dark:border-white/20 shrink-0">
              {initial}
            </div>
          )}
          <span className="wg-brand-name text-zinc-900 dark:text-white text-[15px] font-bold tracking-tight truncate">
            {firstWord}
            {/* Só o tema Natal pinta o resto do nome de dourado */}
            {rest && <span className="wg-brand-rest"> {rest}</span>}
          </span>
        </Link>
      </div>
    </StudioStickyBar>
  );
}
