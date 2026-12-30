"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "@/components/ui/PlainLink";
import { Clapperboard } from "lucide-react";
import { StudioAccessCard, type AccessCardData } from "../studio/views/StudioAccessCard";

type Item = { access: AccessCardData; destinationUrl: string | null; destinationType: string };
type Filter = "all" | "active" | "expired";

function isExpiredItem(i: Item) {
  if (i.access.status === "EXPIRED") return true;
  return Boolean(i.access.expiresAt && new Date(i.access.expiresAt).getTime() < Date.now());
}

/** Meus Acessos no Tema XDs: topo fixo, filtros quadrados e cards escuros com botão branco */
export function XdsAccesses({ storeSlug, items, v2 = false }: { storeSlug: string; items: Item[]; /** Tema V2: visual próprio */ v2?: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.classList.remove("light");
  }, []);

  const counts = useMemo(() => {
    const expired = items.filter(isExpiredItem).length;
    return { all: items.length, active: items.length - expired, expired };
  }, [items]);

  const shown = items.filter((i) => (filter === "all" ? true : filter === "expired" ? isExpiredItem(i) : !isExpiredItem(i)));

  const chips: { id: Filter; label: string }[] = [
    { id: "all", label: "Todos" },
    { id: "active", label: "Ativos" },
    { id: "expired", label: "Expirados" },
  ];

  if (v2) {
    return (
      <div className="w-full min-h-[100dvh] bg-[#0b0b0e] text-white pb-[calc(110px+env(safe-area-inset-bottom,0px))]">
        <div className="w-full max-w-[560px] mx-auto px-4">
          <header className="pt-5 pb-4">
            <h1 className="text-[24px] font-extrabold tracking-tight leading-none">Meus acessos</h1>
            <p className="mt-1.5 text-[12.5px] text-zinc-500">
              {items.length === 0 ? "O que você comprar neste bot aparece aqui." : `${items.length} ${items.length === 1 ? "conteúdo liberado" : "conteúdos liberados"} neste bot`}
            </p>
          </header>

          {items.length > 0 && (
            <div className="mb-4 grid grid-cols-3 p-1 rounded-[10px] bg-[#141417] border border-white/[0.07]">
              {chips.map((c) => {
                const on = filter === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFilter(c.id)}
                    className={`h-8 rounded-[7px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition ${on ? "bg-white/[0.1] text-white" : "text-zinc-500 hover:text-zinc-300"}`}
                  >
                    {c.label}
                    <span className={`text-[11px] ${on ? "xds-accent-text text-[#3b82f6]" : "text-zinc-600"}`}>{counts[c.id]}</span>
                  </button>
                );
              })}
            </div>
          )}

          {items.length === 0 ? (
            <div className="mt-10 flex flex-col items-center text-center">
              <span className="w-[72px] h-[72px] rounded-[14px] bg-white/[0.05] border border-white/[0.08] flex items-center justify-center mb-5">
                <Clapperboard className="w-8 h-8 text-zinc-500" strokeWidth={1.7} />
              </span>
              <p className="text-[19px] font-bold">Nada liberado ainda</p>
              <p className="mt-1.5 text-[13px] text-zinc-400 max-w-[260px]">Quando você comprar algo, o acesso fica guardado aqui.</p>
              <Link href={`/miniapp/${storeSlug}`} className="xds-accent mt-6 h-11 px-7 rounded-[10px] bg-[#3b82f6] text-white text-[14px] font-bold inline-flex items-center active:scale-[0.98]">
                Explorar títulos
              </Link>
            </div>
          ) : shown.length === 0 ? (
            <p className="pt-8 text-center text-[13px] text-zinc-500">Nenhum acesso neste filtro.</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {shown.map(({ access, destinationUrl, destinationType }) => (
                <StudioAccessCard
                  key={access.id}
                  variant="v2"
                  access={access}
                  storeSlug={storeSlug}
                  initialDestinationUrl={destinationUrl}
                  initialDestinationType={destinationType}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-[80vh] bg-[#0d0e10] text-white pb-6">
      <div className="w-full max-w-[560px] mx-auto">
        <header className="px-4 pt-5 pb-3">
          <h1 className="text-[26px] font-bold tracking-tight">Meus acessos</h1>
          <p className="mt-0.5 text-[13px] text-zinc-400">
            {items.length === 0
              ? "O que você comprar neste bot aparece aqui."
              : `${items.length} ${items.length === 1 ? "conteúdo liberado" : "conteúdos liberados"} neste bot`}
          </p>
        </header>

        {items.length > 0 && counts.expired > 0 && (
          <div className="flex gap-2 overflow-x-auto no-scrollbar px-4 pb-3">
            {chips.map((c) => {
              const on = filter === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFilter(c.id)}
                  className={`shrink-0 h-9 px-3.5 inline-flex items-center gap-1.5 rounded-[8px] border text-[13px] font-medium transition active:scale-[0.97] ${
                    on ? "xds-accent bg-white text-[#0d0e10] border-white" : "bg-white/[0.06] text-zinc-200 border-white/[0.12] hover:bg-white/[0.1]"
                  }`}
                >
                  {c.label}
                  <span className={`text-[11px] ${on ? "text-zinc-600" : "text-zinc-500"}`}>{counts[c.id]}</span>
                </button>
              );
            })}
          </div>
        )}

        {items.length === 0 ? (
          <div className="mx-4 mt-6 rounded-[10px] border border-white/[0.07] bg-[#16171b] px-6 py-10 flex flex-col items-center text-center">
            <span className="w-14 h-14 rounded-[10px] bg-white/[0.06] flex items-center justify-center mb-4">
              <Clapperboard className="w-7 h-7 text-zinc-400" strokeWidth={1.7} />
            </span>
            <p className="text-[16px] font-semibold">Nada liberado ainda</p>
            <p className="mt-1 text-[13px] text-zinc-400 max-w-[260px]">Quando você comprar algo, o acesso fica guardado aqui.</p>
            <Link
              href={`/miniapp/${storeSlug}`}
              className="xds-accent mt-5 h-10 px-5 rounded-[8px] bg-white text-[#0d0e10] text-[13.5px] font-bold inline-flex items-center active:scale-[0.97] transition"
            >
              Explorar catálogo
            </Link>
          </div>
        ) : shown.length === 0 ? (
          <p className="px-4 pt-8 text-center text-[13px] text-zinc-500">Nenhum acesso neste filtro.</p>
        ) : (
          <div className="flex flex-col gap-2.5 px-4">
            {shown.map(({ access, destinationUrl, destinationType }) => (
              <StudioAccessCard
                key={access.id}
                variant="xds"
                access={access}
                storeSlug={storeSlug}
                initialDestinationUrl={destinationUrl}
                initialDestinationType={destinationType}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
