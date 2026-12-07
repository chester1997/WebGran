"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { House, Clapperboard, ShoppingBag, type LucideIcon } from "lucide-react";
import { CartBadge } from "../studio/components/CartBadge";

/**
 * Menu de baixo do Tema V2 (em desenvolvimento, só a conta proprietária).
 *
 * Barra escura fixa no rodapé, de ponta a ponta (cantos de cima arredondados). O item ativo "salta" do menu: fica num círculo solto
 * acima da barra, e a barra ganha um recorte curvo em volta dele (com um respiro que mostra a página).
 * Os nomes ficam todos dentro da barra, na mesma linha. Ao trocar de aba, o círculo e o recorte andam juntos.
 */

/** Medidas (px). A barra tem 62 de altura, colada no rodapé (a área segura do iPhone ganha a mesma cor embaixo). */
const TOP = 32; // onde começa a barra dentro da área do menu (o círculo sobe acima disso)
const BAR_H = 62;
const H = TOP + BAR_H;
const RADIUS = 22; // cantos da barra
const CIRCLE = 24; // raio do círculo do item ativo
const GAP = 7; // respiro entre o círculo e o recorte
const CY = TOP - 6; // centro do círculo: um pouco acima da borda da barra

function barPath(width: number, cx: number): string {
  const rn = CIRCLE + GAP;
  const dx = Math.sqrt(rn * rn - (TOP - CY) * (TOP - CY));
  const w = width;
  const r = RADIUS;
  return [
    `M ${r} ${TOP}`,
    `H ${cx - dx - 9}`,
    `Q ${cx - dx - 1} ${TOP} ${cx - dx + 1} ${TOP + 3}`,
    `A ${rn} ${rn} 0 0 0 ${cx + dx - 1} ${TOP + 3}`,
    `Q ${cx + dx + 1} ${TOP} ${cx + dx + 9} ${TOP}`,
    `H ${w - r}`,
    `Q ${w} ${TOP} ${w} ${TOP + r}`,
    `V ${H}`,
    `H 0`,
    `V ${TOP + r}`,
    `Q 0 ${TOP} ${r} ${TOP}`,
    "Z",
  ].join(" ");
}

interface Item {
  label: string;
  href: string;
  icon: LucideIcon;
  active: boolean;
  cart?: boolean;
}

export function V2BottomNav({
  basePath,
  active,
  onNavigate,
}: {
  basePath: string;
  active: { home: boolean; accesses: boolean; cart: boolean };
  onNavigate: (e: React.MouseEvent<HTMLAnchorElement>, href: string) => void;
}) {
  const items: Item[] = [
    { label: "Início", href: basePath, icon: House, active: active.home },
    { label: "Acessos", href: `${basePath}/accesses`, icon: Clapperboard, active: active.accesses },
    { label: "Carrinho", href: `${basePath}/cart`, icon: ShoppingBag, active: active.cart, cart: true },
  ];
  const activeIndex = Math.max(0, items.findIndex((i) => i.active));
  const hasActive = items.some((i) => i.active);

  // Largura real da barra (o recorte é desenhado em px)
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const slot = width / items.length;
  const cx = slot * (activeIndex + 0.5);
  const d = width > 0 ? barPath(width, hasActive ? cx : -200) : "";

  return (
    <nav
      aria-label="Navegação inferior"
      className="fixed left-0 right-0 bottom-0 z-50 select-none pointer-events-none"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      {/* Área segura do rodapé (iPhone) com a mesma cor da barra */}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 bg-[#1c1d21]" style={{ height: "env(safe-area-inset-bottom, 0px)" }} />
      <div ref={ref} className="relative w-full" style={{ height: H }}>
        {width > 0 && (
          <svg width={width} height={H} className="absolute inset-0 overflow-visible" style={{ filter: "drop-shadow(0 -4px 14px rgba(0,0,0,0.5))" }} aria-hidden="true">
            <path d={d} style={{ d: `path("${d}")`, transition: "d 0.32s cubic-bezier(0.3, 1.25, 0.5, 1)" } as React.CSSProperties} fill="#1c1d21" stroke="rgba(255,255,255,0.08)" strokeWidth={1} className="pointer-events-auto" />
          </svg>
        )}
        {/* Círculo do item ativo, solto acima da barra */}
        {width > 0 && hasActive && (
          <span
            aria-hidden="true"
            className="absolute rounded-full bg-[#1c1d21] border border-white/[0.08] shadow-[0_8px_16px_rgba(0,0,0,0.6)]"
            style={{ width: CIRCLE * 2, height: CIRCLE * 2, top: CY - CIRCLE, left: cx - CIRCLE, transition: "left 0.32s cubic-bezier(0.3, 1.25, 0.5, 1)" }}
          />
        )}
        <div className="absolute inset-0 grid grid-cols-3">
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <Link
                key={it.label}
                href={it.href}
                prefetch={true}
                aria-label={it.label}
                aria-current={it.active ? "page" : undefined}
                onClick={(e) => onNavigate(e, it.href)}
                className="group relative h-full pointer-events-auto active:scale-95 transition-transform"
              >
                <span
                  className="absolute left-1/2 -translate-x-1/2 flex"
                  style={{ top: it.active ? CY - 12 : TOP + 12, transition: "top 0.32s cubic-bezier(0.3, 1.25, 0.5, 1)" }}
                >
                  <Icon
                    className={`w-6 h-6 ${it.active ? "xds-accent-text text-[#3b82f6]" : "text-zinc-400 group-hover:text-zinc-200"}`}
                    strokeWidth={it.active ? 2.1 : 1.8}
                  />
                  {it.cart && <CartBadge active={it.active} />}
                </span>
                <span
                  className={`absolute inset-x-0 text-center text-[12px] leading-none truncate px-1 ${it.active ? "xds-accent-text text-[#3b82f6] font-semibold" : "text-zinc-400 font-medium"}`}
                  style={{ top: it.active ? TOP + BAR_H / 2 - 6 : TOP + 42, transition: "top 0.32s cubic-bezier(0.3, 1.25, 0.5, 1)" }}
                >
                  {it.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
