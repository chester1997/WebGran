"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Clapperboard, Film, Loader2, Search, Tv, X } from "lucide-react";
import { tmdbAvailableAction, tmdbDetailsAction, tmdbSearchAction } from "@/app/(seller)/seller/products/tmdb-actions";
import type { TmdbResult } from "@/lib/tmdb";

const IMG = "https://image.tmdb.org/t/p";

// Uma consulta por carregamento da página (o botão aparece no criar e no editar)
let availability: Promise<{ available: boolean; configured: boolean }> | null = null;
function checkAvailable() {
  if (!availability) availability = tmdbAvailableAction().catch(() => ({ available: false, configured: false }));
  return availability;
}

const ASIAN = new Set(["KR", "JP", "CN", "TW", "TH", "HK", "PH"]);
const COUNTRY: Record<string, string> = {
  KR: "Coreia do Sul",
  JP: "Japão",
  CN: "China",
  TW: "Taiwan",
  TH: "Tailândia",
  HK: "Hong Kong",
  PH: "Filipinas",
  US: "EUA",
  BR: "Brasil",
  GB: "Reino Unido",
  ES: "Espanha",
  MX: "México",
  TR: "Turquia",
  IN: "Índia",
};

function kindLabel(r: TmdbResult) {
  if (r.kind === "movie") return "Filme";
  return r.countries.some((c) => ASIAN.has(c)) ? "Dorama" : "Série";
}

export type TmdbPick = { title: string; description: string; imageUrl: string | null };

/**
 * "Buscar no TMDB": digita o nome, escolhe o título e o formulário recebe
 * nome em maiúsculas, sinopse e capa (enviada para o armazenamento da loja).
 * Em teste: só a conta proprietária.
 */
export function TmdbSearchButton({ initialQuery = "", onPick }: { initialQuery?: string; onPick: (p: TmdbPick) => void }) {
  const [state, setState] = useState<{ available: boolean; configured: boolean }>({ available: false, configured: false });
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    checkAvailable().then((v) => alive && setState(v));
    return () => {
      alive = false;
    };
  }, []);

  if (!state.available) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] border border-[#3b82f6]/40 bg-[#3b82f6]/10 text-[12px] font-semibold text-[#60a5fa] hover:bg-[#3b82f6]/20 transition-colors"
      >
        <Clapperboard className="w-3.5 h-3.5" />
        Buscar no TMDB
      </button>
      {open && (
        <TmdbModal
          configured={state.configured}
          initialQuery={initialQuery}
          onClose={() => setOpen(false)}
          onPick={(p) => {
            onPick(p);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function TmdbModal({
  configured,
  initialQuery,
  onClose,
  onPick,
}: {
  configured: boolean;
  initialQuery: string;
  onClose: () => void;
  onPick: (p: TmdbPick) => void;
}) {
  const [q, setQ] = useState(initialQuery.trim());
  const [results, setResults] = useState<TmdbResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(configured ? null : "Falta a chave do TMDB (TMDB_READ_ACCESS_TOKEN) nas variáveis de ambiente.");
  const [picking, setPicking] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Busca enquanto digita (espera uma pausa curta)
  useEffect(() => {
    if (!configured) return;
    const term = q.trim();
    const my = ++seq.current;
    if (term.length < 2) {
      const t = setTimeout(() => {
        if (my === seq.current) {
          setResults([]);
          setSearching(false);
        }
      }, 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(async () => {
      setSearching(true);
      const r = await tmdbSearchAction(term).catch(() => ({ ok: false as const, error: "Erro de conexão." }));
      if (my !== seq.current) return;
      setSearching(false);
      if (r.ok) {
        setResults(r.results);
        setError(null);
      } else setError(r.error);
    }, 350);
    return () => clearTimeout(t);
  }, [q, configured]);

  const pick = async (r: TmdbResult) => {
    const key = `${r.kind}-${r.id}`;
    setPicking(key);
    setError(null);
    try {
      const d = await tmdbDetailsAction(r.kind, r.id);
      if (!d.ok) {
        setError(d.error);
        return;
      }
      const item = d.item;
      let imageUrl: string | null = null;
      if (item.posterPath) {
        // Capa vai para o armazenamento da loja; se falhar, usa o endereço do TMDB
        try {
          const res = await fetch(`/api/seller/tmdb/poster?path=${encodeURIComponent(item.posterPath)}`);
          if (!res.ok) throw new Error("poster");
          const blob = await res.blob();
          const file = new File([blob], `tmdb-${item.kind}-${item.id}.jpg`, { type: blob.type || "image/jpeg" });
          const { uploadOptimizedImage } = await import("@/lib/image-optimizer");
          imageUrl = (await uploadOptimizedImage(file, "products")).url;
        } catch {
          imageUrl = `${IMG}/w780${item.posterPath}`;
        }
      }
      onPick({
        title: (item.title || r.title).toLocaleUpperCase("pt-BR"),
        description: item.overview || r.overview || "",
        imageUrl,
      });
    } catch {
      setError("Não foi possível preencher com esse título. Tente de novo.");
    } finally {
      setPicking(null);
    }
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label="Buscar no TMDB">
      <div className="absolute inset-0 bg-black/75" onClick={() => !picking && onClose()} />
      <div className="relative w-full sm:max-w-[620px] max-h-[88dvh] sm:max-h-[80vh] flex flex-col bg-[#111113] border border-white/[0.08] rounded-t-[12px] sm:rounded-[12px] shadow-2xl overflow-hidden">
        <div className="px-4 pt-4 pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-[15px] font-semibold text-white">Buscar no TMDB</p>
              <p className="text-[12px] text-zinc-500">Filmes, séries e doramas. Clique no certo para preencher nome, capa e sinopse.</p>
            </div>
            <button
              type="button"
              onClick={() => !picking && onClose()}
              aria-label="Fechar"
              className="w-8 h-8 rounded-[6px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="relative mt-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              disabled={!configured}
              placeholder="Digite o nome do filme, série ou dorama"
              className="w-full h-11 sm:h-10 pl-9 pr-9 rounded-[8px] bg-[#0c0c0e] border border-[#2a2a2f] text-[16px] sm:text-[14px] text-white placeholder:text-zinc-500 outline-none focus:border-[#3b82f6] disabled:opacity-50"
            />
            {searching && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#60a5fa] animate-spin" />}
          </div>
          {error && <p className="mt-2 text-[12.5px] text-red-400">{error}</p>}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2">
          {results.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-zinc-500">
              {!configured ? "Configure a chave para usar a busca." : q.trim().length < 2 ? "Comece a digitar o título." : searching ? "Buscando..." : "Nada encontrado com esse nome."}
            </p>
          ) : (
            <ul className="space-y-1">
              {results.map((r) => {
                const key = `${r.kind}-${r.id}`;
                const busy = picking === key;
                const country = r.countries.map((c) => COUNTRY[c] || c).slice(0, 2).join(", ");
                return (
                  <li key={key}>
                    <button
                      type="button"
                      disabled={Boolean(picking)}
                      onClick={() => pick(r)}
                      className="w-full flex items-start gap-3 p-2 rounded-[8px] text-left hover:bg-white/[0.04] disabled:opacity-60 transition-colors"
                    >
                      <span className="shrink-0 w-[54px] h-[80px] rounded-[6px] overflow-hidden bg-white/[0.05] border border-white/[0.06] flex items-center justify-center">
                        {r.posterPath ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`${IMG}/w154${r.posterPath}`} alt="" loading="lazy" className="w-full h-full object-cover" />
                        ) : r.kind === "movie" ? (
                          <Film className="w-5 h-5 text-zinc-600" />
                        ) : (
                          <Tv className="w-5 h-5 text-zinc-600" />
                        )}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-[14px] font-semibold text-white truncate">{r.title}</span>
                          {r.year && <span className="shrink-0 text-[12px] text-zinc-500 tabular-nums">{r.year}</span>}
                        </span>
                        {r.originalTitle && r.originalTitle !== r.title && (
                          <span className="block text-[12px] text-zinc-500 truncate">{r.originalTitle}</span>
                        )}
                        <span className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center h-5 px-1.5 rounded-[4px] bg-white/[0.04] border border-white/[0.08] text-[11px] font-medium text-[#60a5fa]">
                            {kindLabel(r)}
                          </span>
                          {country && <span className="text-[11.5px] text-zinc-500">{country}</span>}
                        </span>
                        {r.overview && <span className="mt-1 block text-[12px] text-zinc-400 line-clamp-2">{r.overview}</span>}
                      </span>
                      <span className="shrink-0 self-center w-7 h-7 flex items-center justify-center text-[#60a5fa]">
                        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 opacity-0" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <p className="px-4 py-2 border-t border-white/[0.06] text-[10.5px] text-zinc-600">Dados e imagens do TMDB (themoviedb.org).</p>
      </div>
    </div>,
    document.body
  );
}
