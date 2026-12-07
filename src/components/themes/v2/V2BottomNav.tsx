"use client";

import React from "react";
import Link from "next/link";
import { House, Clapperboard, ShoppingBag, type LucideIcon } from "lucide-react";
import { CartBadge } from "../studio/components/CartBadge";
import { useTelegram } from "@/app/miniapp/Providers";
import { UserRound } from "lucide-react";

/**
 * Menu de baixo do Tema V2 (em desenvolvimento, só a conta proprietária).
 *
 * Barra reta fixa no rodapé, de ponta a ponta, em tom escuro. O item aberto fica na cor principal do bot (azul quando não tem).
 * Cada item: ícone em cima e o nome embaixo, em letras maiúsculas. O item aberto fica com a cor mais acesa.
 */

const BAR_H = 62;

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
  active: { home: boolean; accesses: boolean; cart: boolean; profile?: boolean };
  onNavigate: (e: React.MouseEvent<HTMLAnchorElement>, href: string) => void;
}) {
  const items: Item[] = [
    { label: "Início", href: basePath, icon: House, active: active.home },
    { label: "Acessos", href: `${basePath}/accesses`, icon: Clapperboard, active: active.accesses },
    { label: "Carrinho", href: `${basePath}/cart`, icon: ShoppingBag, active: active.cart, cart: true },
  ];
  // Perfil: foto do usuário do Telegram num círculo do tamanho dos ícones (sem foto = ícone de pessoa)
  const { user } = useTelegram();
  // 1º a foto que o Telegram mandou (quando manda); senão, a foto buscada pelo bot no servidor
  const tgPhoto = (user as { photoUrl?: string | null } | null)?.photoUrl || null;
  const sources = [tgPhoto, "/api/miniapp/avatar"].filter(Boolean) as string[];
  const [srcIndex, setSrcIndex] = React.useState(0);
  const photo = sources[srcIndex] || null;
  const profileHref = `${basePath}/profile`;
  const profileActive = Boolean(active.profile);

  return (
    <nav
      aria-label="Navegação inferior"
      className="fixed left-0 right-0 bottom-0 z-50 select-none bg-[#0b0b0e] border-t border-white/[0.08] shadow-[0_-8px_20px_rgba(0,0,0,0.45)]"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="mx-auto max-w-[560px] grid grid-cols-4" style={{ height: BAR_H }}>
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
              className={`relative flex flex-col items-center justify-center gap-1.5 active:scale-95 transition ${it.active ? "xds-accent-text text-[#3b82f6]" : "text-zinc-500 hover:text-zinc-300"}`}
            >
              <span className="relative flex">
                <Icon className="w-[22px] h-[22px]" strokeWidth={it.active ? 2.2 : 1.8} />
                {it.cart && (
                  <span className="absolute -top-2 -right-4 w-8 h-5">
                    <CartBadge />
                  </span>
                )}
              </span>
              <span className={`text-[10.5px] leading-none uppercase tracking-[0.06em] ${it.active ? "font-extrabold" : "font-semibold"}`}>{it.label}</span>
            </Link>
          );
        })}
        <Link
          href={profileHref}
          prefetch={true}
          aria-label="Perfil"
          aria-current={profileActive ? "page" : undefined}
          onClick={(e) => onNavigate(e, profileHref)}
          className={`relative flex flex-col items-center justify-center gap-1.5 active:scale-95 transition ${profileActive ? "xds-accent-text text-[#3b82f6]" : "text-zinc-500 hover:text-zinc-300"}`}
        >
          <span className={`w-[24px] h-[24px] rounded-full overflow-hidden flex items-center justify-center bg-white/[0.08] ring-[1.5px] ${profileActive ? "ring-current" : "ring-white/15"}`}>
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setSrcIndex((i) => i + 1)} className="w-full h-full object-cover" />
            ) : (
              (user as { firstName?: string } | null)?.firstName?.trim() ? <span className="text-[11px] font-bold text-white">{(user as { firstName: string }).firstName.trim().charAt(0).toUpperCase()}</span> : <UserRound className="w-[16px] h-[16px]" strokeWidth={2} />
            )}
          </span>
          <span className={`text-[10.5px] leading-none uppercase tracking-[0.06em] ${profileActive ? "font-extrabold" : "font-semibold"}`}>Perfil</span>
        </Link>
      </div>
    </nav>
  );
}
