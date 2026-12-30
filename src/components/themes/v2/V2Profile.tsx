"use client";

import React, { useEffect, useState } from "react";
import Link from "@/components/ui/PlainLink";
import { Clapperboard, Heart, ShoppingBag, HelpCircle, FileText, ChevronRight, BadgeCheck, type LucideIcon } from "lucide-react";
import { useCart } from "@/components/miniapp/CartProvider";
import { botScopedKey } from "@/lib/miniapp/current-bot";

/**
 * Meu perfil no Tema Star: capa com a própria foto desfocada, foto grande no meio com aro na cor principal,
 * nome e @usuário; atalhos com números (Minha lista, Carrinho, Acessos) e a lista de opções.
 */
export function V2Profile({
  storeSlug,
  firstName,
  lastName,
  username,
  photoUrl,
  onAlert,
}: {
  storeSlug: string;
  firstName: string;
  lastName: string;
  username: string | null;
  photoUrl: string | null;
  onAlert: (msg: string) => void;
}) {
  const { itemCount } = useCart();
  const [favorites, setFavorites] = useState(0);
  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.classList.remove("light");
    try {
      const list = JSON.parse(localStorage.getItem(botScopedKey(`webgran_favorites_${storeSlug}`, storeSlug)) || "[]");
      if (Array.isArray(list)) setFavorites(list.length);
    } catch {}
  }, [storeSlug]);

  // Foto: a do Telegram (quando vem) e, se não, a buscada pelo bot no servidor
  const sources = [photoUrl, "/api/miniapp/avatar"].filter(Boolean) as string[];
  const [srcIndex, setSrcIndex] = useState(0);
  const photo = sources[srcIndex] || null;

  const fullName = `${firstName} ${lastName}`.trim() || "Visitante";
  const initial = (firstName || "U").trim().charAt(0).toUpperCase();
  const base = `/miniapp/${storeSlug}`;

  const stats: { label: string; value: string; icon: LucideIcon; href: string }[] = [
    { label: "Minha lista", value: String(favorites), icon: Heart, href: `${base}/favorites` },
    { label: "No carrinho", value: String(itemCount), icon: ShoppingBag, href: `${base}/cart` },
    { label: "Acessos", value: "Ver", icon: Clapperboard, href: `${base}/accesses` },
  ];

  const rows: { label: string; hint?: string; icon: LucideIcon; href?: string; onClick?: () => void }[] = [
    { label: "Meus acessos", hint: "Tudo o que você comprou", icon: Clapperboard, href: `${base}/accesses` },
    { label: "Minha lista", hint: favorites > 0 ? `${favorites} ${favorites === 1 ? "título salvo" : "títulos salvos"}` : "Salve títulos com o coração", icon: Heart, href: `${base}/favorites` },
    { label: "Carrinho", hint: itemCount > 0 ? `${itemCount} ${itemCount === 1 ? "item" : "itens"}` : "Vazio", icon: ShoppingBag, href: `${base}/cart` },
  ];
  const help: typeof rows = [
    { label: "Ajuda e suporte", icon: HelpCircle, onClick: () => onAlert("Para suporte, fale com o atendimento direto aqui no Telegram.") },
    { label: "Termos de uso", icon: FileText, onClick: () => onAlert("Termos de Uso e Políticas de Privacidade do WebGran.") },
  ];

  const Row = ({ r }: { r: (typeof rows)[number] }) => {
    const Icon = r.icon;
    const inner = (
      <span className="flex items-center gap-3 px-3.5 py-3 hover:bg-white/[0.03] active:bg-white/[0.06] transition">
        <span className="w-9 h-9 rounded-[9px] bg-white/[0.06] flex items-center justify-center shrink-0">
          <Icon className="w-[18px] h-[18px] text-zinc-200" strokeWidth={1.9} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-semibold text-white">{r.label}</span>
          {r.hint && <span className="block text-[11.5px] text-zinc-500 truncate">{r.hint}</span>}
        </span>
        <ChevronRight className="w-4 h-4 text-zinc-600 shrink-0" />
      </span>
    );
    return r.href ? (
      <Link href={r.href} className="block">
        {inner}
      </Link>
    ) : (
      <button type="button" onClick={r.onClick} className="block w-full text-left">
        {inner}
      </button>
    );
  };

  return (
    <div className="w-full min-h-[100dvh] bg-[#0b0b0e] text-white pb-[calc(110px+env(safe-area-inset-bottom,0px))]">
      <div className="w-full max-w-[560px] mx-auto">
        {/* Capa: a própria foto, desfocada, sumindo no fundo */}
        <div className="relative h-[170px] overflow-hidden">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" aria-hidden="true" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-[1.4] blur-[28px] opacity-70" />
          ) : (
            <span aria-hidden="true" className="absolute inset-0 opacity-60" style={{ background: "radial-gradient(120% 90% at 50% 0%, var(--wg-accent, #3b82f6) 0%, transparent 70%)" }} />
          )}
          <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(11,11,14,0.25)_0%,rgba(11,11,14,0.55)_55%,#0b0b0e_100%)]" />
        </div>

        {/* Foto, nome e @ */}
        <div className="relative -mt-[78px] px-4 flex flex-col items-center text-center">
          <span className="relative w-[96px] h-[96px] rounded-full p-[3px]" style={{ background: "linear-gradient(140deg, var(--wg-accent, #3b82f6), rgba(255,255,255,0.15))" }}>
            <span className="block w-full h-full rounded-full overflow-hidden bg-zinc-800 ring-[3px] ring-[#0b0b0e] flex items-center justify-center">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt={fullName} referrerPolicy="no-referrer" onError={() => setSrcIndex((i) => i + 1)} className="w-full h-full object-cover" />
              ) : (
                <span className="text-[34px] font-extrabold text-white">{initial}</span>
              )}
            </span>
          </span>
          <h1 className="mt-3 text-[22px] font-extrabold tracking-tight leading-tight max-w-full truncate">{fullName}</h1>
          <p className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-zinc-400">
            {username ? `@${username}` : "Conta do Telegram"}
            <BadgeCheck className="w-4 h-4 xds-accent-text text-[#3b82f6]" />
          </p>
        </div>

        {/* Atalhos com números */}
        <div className="mt-6 px-4 grid grid-cols-3 gap-2.5">
          {stats.map((s) => {
            const Icon = s.icon;
            return (
              <Link key={s.label} href={s.href} className="rounded-[10px] bg-[#141417] border border-white/[0.07] px-3 py-3 flex flex-col items-center gap-1 active:scale-[0.98] transition">
                <Icon className="w-[18px] h-[18px] xds-accent-text text-[#3b82f6]" strokeWidth={2} />
                <span className="text-[18px] font-extrabold leading-none mt-1">{s.value}</span>
                <span className="text-[11px] text-zinc-500">{s.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Opções */}
        <p className="mt-7 mb-2 px-5 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Minha conta</p>
        <div className="mx-4 rounded-[10px] bg-[#141417] border border-white/[0.07] divide-y divide-white/[0.05] overflow-hidden">
          {rows.map((r) => (
            <Row key={r.label} r={r} />
          ))}
        </div>

        <p className="mt-6 mb-2 px-5 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Ajuda</p>
        <div className="mx-4 rounded-[10px] bg-[#141417] border border-white/[0.07] divide-y divide-white/[0.05] overflow-hidden">
          {help.map((r) => (
            <Row key={r.label} r={r} />
          ))}
        </div>
      </div>
    </div>
  );
}
