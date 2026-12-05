"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpToLine, Loader2, Plus, Trophy, X } from "lucide-react";
import { carouselToolsAvailableAction, createCarouselForAllBotsAction } from "../carousels/actions";
import type { CarouselOption } from "./ProductCarouselsPicker";

// Uma consulta por carregamento da página (aparece no criar e no editar)
let availability: Promise<boolean> | null = null;
function checkAvailable() {
  if (!availability) availability = carouselToolsAvailableAction().catch(() => false);
  return availability;
}

export function useCarouselToolsAvailable(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    checkAvailable().then((v) => alive && setOn(v));
    return () => {
      alive = false;
    };
  }, []);
  return on;
}

/** "+ Novo carrossel" direto do produto: nasce em todos os bots, no topo ou no fim da vitrine. */
export function NewCarouselInline({ accent = "#3b82f6", onCreated }: { accent?: string; onCreated: (c: CarouselOption) => void }) {
  const on = useCarouselToolsAvailable();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [placement, setPlacement] = useState<"top" | "bottom">("top");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!on) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2.5 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] border border-dashed border-[#3b82f6]/50 text-[12px] font-semibold text-[#60a5fa] hover:bg-[#3b82f6]/10 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        Novo carrossel
      </button>
    );
  }

  const create = async () => {
    setBusy(true);
    setError(null);
    const r = await createCarouselForAllBotsAction(name, placement).catch(() => ({ ok: false as const, error: "Erro de conexão." }));
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onCreated({ id: r.carousel.id, name: r.carousel.name, botId: null, status: "active" });
    setName("");
    setPlacement("top");
    setOpen(false);
  };

  const opt = (value: "top" | "bottom", label: string, Icon: typeof ArrowUpToLine) => {
    const sel = placement === value;
    return (
      <button
        type="button"
        onClick={() => setPlacement(value)}
        style={{ borderColor: sel ? accent : "#2a2a2f", color: sel ? accent : "#a1a1aa" }}
        className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-[6px] border bg-[#111113] text-[12px] font-medium transition-colors"
      >
        <Icon className="w-3.5 h-3.5" />
        {label}
      </button>
    );
  };

  return (
    <div className="mt-2.5 rounded-[8px] border border-[#26262a] bg-[#0c0c0e] p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12.5px] font-semibold text-white">Novo carrossel</p>
        <button type="button" onClick={() => !busy && setOpen(false)} aria-label="Fechar" className="p-1 text-[#71717a] hover:text-white">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (name.trim() && !busy) create();
          }
        }}
        maxLength={60}
        autoFocus
        placeholder="Ex.: Dublados"
        className="w-full h-10 px-3 rounded-[6px] bg-[#111113] border border-[#2a2a2f] text-[16px] sm:text-[13px] text-white placeholder:text-[#52525b] outline-none focus:border-[#3b82f6]"
      />
      <div>
        <p className="text-[11.5px] text-[#a1a1aa] mb-1.5">Onde aparece no Mini App</p>
        <div className="flex gap-2">
          {opt("top", "No topo", ArrowUpToLine)}
          {opt("bottom", "No fim", ArrowDownToLine)}
        </div>
      </div>
      <p className="text-[11.5px] text-[#71717a] leading-relaxed">
        Ele é criado em todos os seus bots. Em cada bot, só aparece com os produtos liberados para aquele bot.
      </p>
      {error && <p className="text-[12px] text-red-400">{error}</p>}
      <button
        type="button"
        onClick={create}
        disabled={busy || !name.trim()}
        className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-[6px] bg-[#3b82f6] text-white text-[12.5px] font-semibold hover:bg-[#2563eb] disabled:opacity-50 transition-colors"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
        Criar e marcar neste produto
      </button>
    </div>
  );
}

/** Liga/desliga o produto no Top 15 dos bots onde ele aparece. */
export function Top15Toggle({ value, onChange, accent = "#3b82f6" }: { value: boolean; onChange: (v: boolean) => void; accent?: string }) {
  const on = useCarouselToolsAvailable();
  if (!on) return null;
  return (
    <div className="pt-3 border-t border-[#26262a]/40">
      <button
        type="button"
        role="switch"
        aria-checked={value}
        onClick={() => onChange(!value)}
        className="w-full flex items-center gap-3 text-left"
      >
        <span
          className="shrink-0 w-9 h-9 rounded-[6px] border flex items-center justify-center"
          style={{ borderColor: value ? accent : "#2a2a2f", color: value ? accent : "#71717a", backgroundColor: "#111113" }}
        >
          <Trophy className="w-4 h-4" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[13px] font-medium text-white">Colocar no Top 15</span>
          <span className="block text-[11.5px] text-[#71717a]">Entra em 1º lugar nos bots onde o produto aparece. Se estiver cheio, o último sai.</span>
        </span>
        <span
          className="shrink-0 relative w-10 h-6 rounded-full transition-colors"
          style={{ backgroundColor: value ? accent : "#2a2a2f" }}
        >
          <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${value ? "left-5" : "left-1"}`} />
        </span>
      </button>
    </div>
  );
}
