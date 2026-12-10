"use client";

import React, { useState, useEffect, useTransition } from "react";
import { V2BottomNav } from "../../v2/V2BottomNav";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, Heart, LibraryBig, Search, ShoppingCart, Headphones } from "lucide-react";
import { CartBadge } from "./CartBadge";
import { parseSupportConfig, openSupportLink } from "@/lib/support/support-helper";
import { useMiniAppTheme } from "../../xds/MiniAppTheme";
import { XdsBottomNav } from "../../xds/XdsBottomNav";

interface StudioBottomNavProps {
  storeSlug: string;
  supportType?: string | null;
  supportValue?: string | null;
}

export function StudioBottomNav({
  storeSlug,
  supportType,
  supportValue,
}: StudioBottomNavProps) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const basePath = `/miniapp/${storeSlug}`;

  const [activeHref, setActiveHref] = useState<string>(pathname);
  const [, startNavTransition] = useTransition();

  useEffect(() => {
    setActiveHref(pathname);
  }, [pathname]);

  const supportConfig = parseSupportConfig(supportType, supportValue);
  const hasValidSupport = supportConfig.isValid;

  const activeHome = activeHref === basePath || activeHref === `${basePath}/`;
  const activeFavorites = activeHref.startsWith(`${basePath}/favorites`);
  const activeAccesses = activeHref.startsWith(`${basePath}/accesses`);
  const activeSearch = activeHref.startsWith(`${basePath}/search`);
  const activeCart = activeHref.startsWith(`${basePath}/cart`);

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    setActiveHref(href);
    startNavTransition(() => {
      router.push(href);
    });
  };

  // Tema XDs (Bot → Temas): mesmo menu, outro visual. Tema Star (id "v2"): barra própria com o botão de perfil
  const miniAppTheme = useMiniAppTheme();
  if (miniAppTheme === "v2") {
    return (
      <V2BottomNav
        basePath={basePath}
        active={{ home: activeHome, accesses: activeAccesses, cart: activeCart, profile: activeHref.startsWith(`${basePath}/profile`) }}
        onNavigate={handleNavClick}
      />
    );
  }
  if (miniAppTheme === "xds") {
    return (
      <XdsBottomNav
        basePath={basePath}
        active={{ home: activeHome, favorites: activeFavorites, accesses: activeAccesses, search: activeSearch, cart: activeCart }}
        hasSupport={hasValidSupport}
        onSupport={() => openSupportLink(supportConfig)}
        onNavigate={handleNavClick}
      />
    );
  }

  return (
    <nav
      aria-label="Navegação inferior"
      className="wg-accent wg-nav fixed bottom-0 left-0 right-0 z-50 w-full bg-[#0a0b0e]/75 dark:bg-[#07080a]/75 backdrop-blur-2xl backdrop-saturate-[180%] border-t border-white/[0.12] shadow-[0_-8px_32px_rgba(0,0,0,0.65),0_-1px_0_rgba(255,255,255,0.08)] rounded-t-[24px] pb-[env(safe-area-inset-bottom,0px)] pointer-events-auto select-none overflow-hidden"
    >
      {/* Specular glass reflection line (iOS Liquid Glass top edge sheen) */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"
      />

      {/* Ambient frosted glass depth gradient */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-white/[0.04] to-transparent pointer-events-none"
      />

      <div
        className={`mx-auto grid ${
          hasValidSupport
            ? "grid-cols-6 max-w-[540px]"
            : "grid-cols-5 max-w-[480px]"
        } h-[64px] px-1 items-center relative z-10`}
      >
        {/* 1. INÍCIO (Extremidade esquerda) */}
        <Link
          href={basePath}
          prefetch={true}
          onClick={(e) => handleNavClick(e, basePath)}
          aria-label="Início"
          className="relative flex flex-col items-center justify-center py-1 transition-transform duration-200 active:scale-95 group"
        >
          <div className="relative flex items-center justify-center">
            <Home
              className={`w-5 h-5 transition-all duration-200 ${
                activeHome
                  ? "text-red-500 stroke-[2.2]"
                  : "text-zinc-400 group-hover:text-zinc-200 stroke-[1.8]"
              }`}
            />
          </div>
          <span
            className={`text-[9.5px] sm:text-[10px] font-medium mt-1 leading-tight tracking-tight truncate max-w-full px-0.5 text-center transition-colors duration-200 ${
              activeHome
                ? "text-red-500 font-bold"
                : "text-zinc-400 group-hover:text-zinc-200"
            }`}
          >
            Início
          </span>
        </Link>

        {/* 2. FAVORITOS */}
        <Link
          href={`${basePath}/favorites`}
          prefetch={true}
          onClick={(e) => handleNavClick(e, `${basePath}/favorites`)}
          aria-label="Favoritos"
          className="relative flex flex-col items-center justify-center py-1 transition-transform duration-200 active:scale-95 group"
        >
          <div className="relative flex items-center justify-center">
            <Heart
              className={`w-5 h-5 transition-all duration-200 ${
                activeFavorites
                  ? "text-red-500 stroke-[2.2]"
                  : "text-zinc-400 group-hover:text-zinc-200 stroke-[1.8]"
              }`}
            />
          </div>
          <span
            className={`text-[9.5px] sm:text-[10px] font-medium mt-1 leading-tight tracking-tight truncate max-w-full px-0.5 text-center transition-colors duration-200 ${
              activeFavorites
                ? "text-red-500 font-bold"
                : "text-zinc-400 group-hover:text-zinc-200"
            }`}
          >
            Favoritos
          </span>
        </Link>

        {/* 3. ACESSOS */}
        <Link
          href={`${basePath}/accesses`}
          prefetch={true}
          onClick={(e) => handleNavClick(e, `${basePath}/accesses`)}
          aria-label="Acessos"
          className="relative flex flex-col items-center justify-center py-1 transition-transform duration-200 active:scale-95 group"
        >
          <div className="relative flex items-center justify-center">
            <LibraryBig
              className={`w-5 h-5 transition-all duration-200 ${
                activeAccesses
                  ? "text-red-500 stroke-[2.2]"
                  : "text-zinc-400 group-hover:text-zinc-200 stroke-[1.8]"
              }`}
            />
          </div>
          <span
            className={`text-[9.5px] sm:text-[10px] font-medium mt-1 leading-tight tracking-tight truncate max-w-full px-0.5 text-center transition-colors duration-200 ${
              activeAccesses
                ? "text-red-500 font-bold"
                : "text-zinc-400 group-hover:text-zinc-200"
            }`}
          >
            Acessos
          </span>
        </Link>

        {/* 4. BUSCA */}
        <Link
          href={`${basePath}/search`}
          prefetch={true}
          onClick={(e) => handleNavClick(e, `${basePath}/search`)}
          aria-label="Busca"
          className="relative flex flex-col items-center justify-center py-1 transition-transform duration-200 active:scale-95 group"
        >
          <div className="relative flex items-center justify-center">
            <Search
              className={`w-5 h-5 transition-all duration-200 ${
                activeSearch
                  ? "text-red-500 stroke-[2.2]"
                  : "text-zinc-400 group-hover:text-zinc-200 stroke-[1.8]"
              }`}
            />
          </div>
          <span
            className={`text-[9.5px] sm:text-[10px] font-medium mt-1 leading-tight tracking-tight truncate max-w-full px-0.5 text-center transition-colors duration-200 ${
              activeSearch
                ? "text-red-500 font-bold"
                : "text-zinc-400 group-hover:text-zinc-200"
            }`}
          >
            Busca
          </span>
        </Link>

        {/* 5. CARRINHO */}
        <Link
          href={`${basePath}/cart`}
          prefetch={true}
          onClick={(e) => handleNavClick(e, `${basePath}/cart`)}
          aria-label="Carrinho"
          className="relative flex flex-col items-center justify-center py-1 transition-transform duration-200 active:scale-95 group"
        >
          <div className="relative flex items-center justify-center">
            <ShoppingCart
              className={`w-5 h-5 transition-all duration-200 ${
                activeCart
                  ? "text-red-500 stroke-[2.2]"
                  : "text-zinc-400 group-hover:text-zinc-200 stroke-[1.8]"
              }`}
            />
            <CartBadge active={activeCart} />
          </div>
          <span
            className={`text-[9.5px] sm:text-[10px] font-medium mt-1 leading-tight tracking-tight truncate max-w-full px-0.5 text-center transition-colors duration-200 ${
              activeCart
                ? "text-red-500 font-bold"
                : "text-zinc-400 group-hover:text-zinc-200"
            }`}
          >
            Carrinho
          </span>
        </Link>

        {/* 6. SUPORTE (Renderizado apenas quando configuração for válida) */}
        {hasValidSupport && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              openSupportLink(supportConfig);
            }}
            aria-label="Suporte"
            className="relative flex flex-col items-center justify-center py-1 transition-transform duration-200 active:scale-95 group focus:outline-none"
          >
            <div className="relative flex items-center justify-center">
              <Headphones
                className="w-5 h-5 transition-all duration-200 text-zinc-400 group-hover:text-zinc-200 stroke-[1.8]"
              />
            </div>
            <span
              className="text-[9.5px] sm:text-[10px] font-medium mt-1 leading-tight tracking-tight truncate max-w-full px-0.5 text-center transition-colors duration-200 text-zinc-400 group-hover:text-zinc-200"
            >
              Suporte
            </span>
          </button>
        )}
      </div>
    </nav>
  );
}
