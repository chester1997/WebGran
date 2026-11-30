"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { seasonLabel } from "@/lib/videos/seasons";

/**
 * Botão "1ª Temporada ▾" + pop-up de baixo para escolher a temporada.
 * Só aparece quando o produto tem 2 ou mais temporadas.
 */
export function SeasonPicker({
  seasons,
  counts,
  value,
  onChange,
  className = "",
}: {
  seasons: number[];
  counts: Record<number, number>;
  value: number;
  onChange: (season: number) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (seasons.length < 2) return null;

  const close = () => {
    setOpen(false);
    btnRef.current?.focus();
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`inline-flex items-center justify-between gap-2 h-10 px-4 rounded-xl border border-black/10 dark:border-white/[0.12] bg-zinc-100 dark:bg-white/[0.06] text-[14px] font-semibold text-zinc-900 dark:text-white active:scale-[0.98] transition ${className}`}
      >
        <span>{seasonLabel(value)}</span>
        <ChevronDown className="w-4 h-4 opacity-70" />
      </button>

      {mounted &&
        open &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 animate-in fade-in duration-150" onClick={close}>
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Escolher temporada"
              className="w-full max-w-[460px] rounded-t-[22px] border-t border-white/[0.08] bg-[#141416] px-3 pt-2.5 animate-in slide-in-from-bottom-6 duration-200"
              style={{ paddingBottom: "calc(14px + env(safe-area-inset-bottom, 0px))" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-zinc-600" />
              <p className="px-2 pb-2 text-[13px] font-semibold text-zinc-400">Temporadas</p>
              <div className="max-h-[55vh] overflow-y-auto space-y-1">
                {seasons.map((n) => {
                  const on = n === value;
                  return (
                    <button
                      key={n}
                      type="button"
                      autoFocus={on}
                      onClick={() => {
                        onChange(n);
                        close();
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-left text-[15px] font-medium transition-colors ${on ? "bg-[#3b82f6]/15 text-[#93c5fd]" : "text-white hover:bg-white/[0.05]"}`}
                    >
                      <span className="flex items-center gap-2">
                        {on && <Check className="w-4 h-4" />}
                        {seasonLabel(n)}
                      </span>
                      <span className="text-[12.5px] text-zinc-500 tabular-nums">
                        {counts[n] || 0} {counts[n] === 1 ? "episódio" : "episódios"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

/** Temporadas e contagem a partir da lista de episódios. */
export function useSeasons<T extends { season?: number | null }>(episodes: T[]) {
  const counts: Record<number, number> = {};
  for (const e of episodes) {
    const n = Math.max(1, Number(e.season) || 1);
    counts[n] = (counts[n] || 0) + 1;
  }
  const seasons = Object.keys(counts).map(Number).sort((a, b) => a - b);
  const [season, setSeason] = useState<number>(seasons[0] ?? 1);
  useEffect(() => {
    if (seasons.length && !seasons.includes(season)) setSeason(seasons[0]);
  }, [seasons.join(","), season]); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = seasons.length > 1 ? episodes.filter((e) => Math.max(1, Number(e.season) || 1) === season) : episodes;
  return { seasons, counts, season, setSeason, visible };
}
