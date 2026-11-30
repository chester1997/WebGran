"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Film, Folder, FolderDown, Loader2, Plus, Trash2, X } from "lucide-react";
import type { VideoItemV2 } from "./types";
import { buildSeasonImport, cleanSeason, seasonList, sortFolders, type FolderNode } from "@/lib/videos/seasons";
import { listFoldersAction, videoFoldersAvailableAction } from "../../videos/folder-actions";

// Uma consulta por carregamento: o editor aparece no novo produto e na edição.
let availability: Promise<boolean> | null = null;
function checkAvailable() {
  if (!availability) availability = videoFoldersAvailableAction().catch(() => false);
  return availability;
}

export function useSeasonsAvailable() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let alive = true;
    checkAvailable().then((v) => alive && setOk(v));
    return () => {
      alive = false;
    };
  }, []);
  return ok;
}

const fmt = (s?: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");

/**
 * Episódios do produto por temporada: abas (1ª, 2ª…), "+ Nova temporada", mover episódio de
 * temporada, subir/descer e "Importar pasta da série" (cada subpasta vira uma temporada).
 */
export function SeasonsEpisodesEditor({
  videos,
  onChange,
  accent = "#3b82f6",
}: {
  videos: VideoItemV2[];
  onChange: (next: VideoItemV2[]) => void;
  accent?: string;
}) {
  const used = useMemo(() => seasonList(videos), [videos]);
  const [extra, setExtra] = useState<number[]>([]);
  const seasons = useMemo(() => Array.from(new Set([...used, ...extra])).sort((a, b) => a - b), [used, extra]);
  const [active, setActive] = useState(1);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (seasons.length && !seasons.includes(active)) setActive(seasons[0]);
  }, [seasons, active]);

  const inSeason = videos.filter((v) => cleanSeason(v.season) === active);

  const setSeason = (id: string, season: number) => onChange(videos.map((v) => (v.id === id ? { ...v, season } : v)));
  const remove = (id: string) => onChange(videos.filter((v) => v.id !== id));

  /** Sobe/desce dentro da temporada (troca com o vizinho da mesma temporada). */
  const move = (id: string, dir: -1 | 1) => {
    const idx = inSeason.findIndex((v) => v.id === id);
    const other = inSeason[idx + dir];
    if (!other) return;
    const a = videos.findIndex((v) => v.id === id);
    const b = videos.findIndex((v) => v.id === other.id);
    const next = [...videos];
    [next[a], next[b]] = [next[b], next[a]];
    onChange(next);
  };

  const addSeason = () => {
    const n = (seasons.length ? Math.max(...seasons) : 0) + 1;
    setExtra((e) => [...e, n]);
    setActive(n);
  };

  const onImported = (items: Array<{ video: VideoItemV2; season: number }>) => {
    const bySeason = new Map(items.map((i) => [i.video.id, i]));
    const kept = videos.map((v) => (bySeason.has(v.id) ? { ...v, season: bySeason.get(v.id)!.season } : v));
    const known = new Set(videos.map((v) => v.id));
    const added = items.filter((i) => !known.has(i.video.id)).map((i) => ({ ...i.video, season: i.season }));
    onChange([...kept, ...added]);
    if (items[0]) setActive(items[0].season);
    setImportOpen(false);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Temporadas">
        {seasons.map((n) => {
          const count = videos.filter((v) => cleanSeason(v.season) === n).length;
          const on = n === active;
          return (
            <button
              key={n}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setActive(n)}
              style={on ? { backgroundColor: accent, borderColor: accent } : undefined}
              className={`shrink-0 h-8 px-3 rounded-lg border text-[12px] font-semibold transition-colors ${on ? "text-white" : "border-[#2a2a2f] bg-[#111113] text-[#a1a1aa] hover:text-white"}`}
            >
              {n}ª Temporada · {count}
            </button>
          );
        })}
        <button type="button" onClick={addSeason} className="shrink-0 h-8 px-3 rounded-lg border border-dashed border-[#3a3a40] text-[12px] font-semibold text-[#93c5fd] hover:border-[#3b82f6] inline-flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" />Nova temporada
        </button>
        <button type="button" onClick={() => setImportOpen(true)} className="shrink-0 ml-auto h-8 px-3 rounded-lg border border-[#3b82f6]/30 bg-[#3b82f6]/10 text-[12px] font-semibold text-[#93c5fd] hover:bg-[#3b82f6]/20 inline-flex items-center gap-1.5">
          <FolderDown className="w-3.5 h-3.5" />Importar pasta da série
        </button>
      </div>

      {inSeason.length > 0 ? (
        <div className="space-y-1.5">
          {inSeason.map((video, i) => (
            <div key={video.id} className="flex items-center gap-2 p-2 rounded-[10px] bg-[#111113] border border-[#26262a]">
              <span className="w-6 text-center text-[11px] font-mono text-[#71717a] tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <div className="w-12 aspect-video rounded-[6px] overflow-hidden bg-black/50 shrink-0 flex items-center justify-center">
                {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : <Film className="w-4 h-4 text-zinc-500" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-medium text-[#f4f4f5] truncate">{video.title}</p>
                {fmt(video.durationSeconds) && <p className="text-[11px] text-[#71717a] font-mono">{fmt(video.durationSeconds)}</p>}
              </div>
              {seasons.length > 1 && (
                <select
                  aria-label={`Temporada de ${video.title}`}
                  value={cleanSeason(video.season)}
                  onChange={(e) => setSeason(video.id, Number(e.target.value))}
                  className="h-8 rounded-lg border border-[#2a2a2f] bg-[#0e0e10] px-1.5 text-[11.5px] text-[#d4d4d8] outline-none focus:border-[#3b82f6]"
                >
                  {seasons.map((n) => (
                    <option key={n} value={n}>T{n}</option>
                  ))}
                </select>
              )}
              <div className="flex items-center">
                <button type="button" aria-label="Subir" disabled={i === 0} onClick={() => move(video.id, -1)} className="p-1 text-[#71717a] hover:text-white disabled:opacity-30"><ArrowUp className="w-3.5 h-3.5" /></button>
                <button type="button" aria-label="Descer" disabled={i === inSeason.length - 1} onClick={() => move(video.id, 1)} className="p-1 text-[#71717a] hover:text-white disabled:opacity-30"><ArrowDown className="w-3.5 h-3.5" /></button>
                <button type="button" aria-label="Remover vídeo" onClick={() => remove(video.id)} className="p-1 text-[#71717a] hover:text-[#f87171]"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-4 border border-dashed border-[#26262a] rounded-[10px] text-center text-[12px] text-[#71717a]">
          {videos.length === 0
            ? "Nenhum vídeo ainda. Selecione da biblioteca ou importe a pasta da série."
            : `A ${active}ª temporada está vazia. Mude a temporada de um episódio ou importe uma pasta.`}
        </div>
      )}

      {importOpen && <ImportFolderModal startSeason={videos.length ? Math.max(1, ...used) + 1 : 1} onClose={() => setImportOpen(false)} onImport={onImported} />}
    </div>
  );
}

/** Escolhe a pasta da série; cada subpasta vira uma temporada (vídeos em ordem de episódio). */
function ImportFolderModal({
  startSeason,
  onClose,
  onImport,
}: {
  startSeason: number;
  onClose: () => void;
  onImport: (items: Array<{ video: VideoItemV2; season: number }>) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [folders, setFolders] = useState<FolderNode[]>([]);
  const [items, setItems] = useState<Record<string, string>>({});
  const [library, setLibrary] = useState<any[]>([]);
  const [target, setTarget] = useState<string | null>(null);
  const [start, setStart] = useState(startSeason);

  useEffect(() => {
    Promise.all([listFoldersAction(), fetch("/api/seller/videos").then((r) => r.json())])
      .then(([f, lib]) => {
        if (!f.ok || !f.data) setError(f.ok ? "Não foi possível carregar as pastas." : f.error);
        else if (!f.data.ready) setError("Falta rodar a migração 0043 no banco para usar pastas.");
        else {
          setFolders(f.data.folders);
          setItems(f.data.items);
        }
        if (lib?.success && Array.isArray(lib.videos)) setLibrary(lib.videos);
      })
      .catch(() => setError("Não foi possível carregar as pastas."))
      .finally(() => setLoading(false));
  }, []);

  const rows = useMemo(() => {
    const out: Array<{ f: FolderNode; depth: number }> = [];
    const walk = (parent: string | null, depth: number) => {
      for (const f of sortFolders(folders.filter((x) => (x.parentId ?? null) === parent))) {
        out.push({ f, depth });
        walk(f.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [folders]);

  const plan = useMemo(() => {
    if (!target) return [];
    const ready = library.filter((v) => v.status === "READY").map((v) => ({ ...v, folderId: items[v.id] ?? null }));
    const byId = new Map(ready.map((v) => [v.id, v]));
    return buildSeasonImport(folders, ready, target, start).map((p) => {
      const v = byId.get(p.videoId)!;
      return {
        season: p.season,
        video: { id: v.id, title: v.title, thumbnailUrl: v.thumbnailUrl, durationSeconds: v.durationSeconds, fileSizeBytes: v.fileSizeBytes, status: v.status } as VideoItemV2,
      };
    });
  }, [target, library, items, folders, start]);

  const summary = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of plan) m.set(p.season, (m.get(p.season) || 0) + 1);
    return Array.from(m.entries()).sort((a, b) => a[0] - b[0]);
  }, [plan]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl border border-white/[0.08] bg-[#171717] shadow-2xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-white">Importar pasta da série</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1 text-[#71717a] hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <p className="text-[12.5px] text-[#a1a1aa]">Escolha a pasta da série. Cada subpasta vira uma temporada, com os episódios na ordem do número no nome (EP01, EP02…). Só vídeos prontos entram.</p>

        {loading ? (
          <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#71717a]" /></div>
        ) : error ? (
          <p className="text-[12.5px] text-amber-300">{error}</p>
        ) : rows.length === 0 ? (
          <p className="text-[12.5px] text-[#71717a]">Você ainda não tem pastas. Crie em Biblioteca de Vídeos → Nova pasta.</p>
        ) : (
          <div className="max-h-[40vh] overflow-y-auto rounded-xl border border-[#26262a] bg-[#111113] p-1.5 space-y-0.5">
            {rows.map(({ f, depth }) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTarget(f.id)}
                style={{ paddingLeft: 12 + depth * 18 }}
                className={`w-full flex items-center gap-2 py-2 pr-3 rounded-lg text-left text-[13px] ${target === f.id ? "bg-[#3b82f6]/15 text-[#93c5fd]" : "text-[#d4d4d8] hover:bg-white/5"}`}
              >
                <Folder className="w-4 h-4 shrink-0" />
                <span className="truncate">{f.name}</span>
              </button>
            ))}
          </div>
        )}

        {target && (
          <div className="rounded-xl border border-[#26262a] bg-[#111113] p-3 space-y-2 text-[12.5px]">
            <label className="flex items-center justify-between gap-3 text-[#a1a1aa]">
              Começar na
              <select value={start} onChange={(e) => setStart(Number(e.target.value))} className="h-8 rounded-lg border border-[#2a2a2f] bg-[#0e0e10] px-2 text-[#f4f4f5]">
                {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}ª temporada</option>
                ))}
              </select>
            </label>
            {summary.length ? (
              <p className="text-[#d4d4d8]">{summary.map(([s, c]) => `${s}ª temporada: ${c} ${c === 1 ? "episódio" : "episódios"}`).join(" · ")}</p>
            ) : (
              <p className="text-[#71717a]">Essa pasta não tem vídeos prontos.</p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-xl border border-[#26262a] text-[12.5px] font-semibold text-[#a1a1aa] hover:text-white">Cancelar</button>
          <button type="button" disabled={!plan.length} onClick={() => onImport(plan)} className="h-9 px-4 rounded-xl bg-[#3b82f6] text-[12.5px] font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50">
            Importar {plan.length ? `${plan.length} episódios` : ""}
          </button>
        </div>
      </div>
    </div>
  );
}
