"use client";

import React, { useMemo, useState } from "react";
import { Check, ChevronRight, Folder, FolderInput, FolderPlus, Home, Loader2, Pencil, Trash2, X } from "lucide-react";
import { childFolders, folderAndDescendants, folderPath, sortFolders, type FolderNode } from "@/lib/videos/seasons";

const MODAL_BG = "fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4";
const MODAL = "w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#171717] shadow-2xl p-5 space-y-4";
const INPUT = "w-full h-10 rounded-xl border border-[#26262a] bg-[#111113] px-3 text-[13px] text-[#f4f4f5] outline-none focus:border-[#3b82f6]";
const BTN = "h-9 px-4 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50";

/** Quantos vídeos há na pasta, contando as subpastas. */
export function countInFolder(folders: FolderNode[], items: Record<string, string>, folderId: string) {
  const ids = folderAndDescendants(folders, folderId);
  let n = 0;
  for (const f of Object.values(items)) if (ids.has(f)) n++;
  return n;
}

/** Caminho + pastas da pasta atual. Arrastar um vídeo para cima de uma pasta move o vídeo. */
export function FolderBrowser({
  folders,
  items,
  current,
  ready,
  onOpen,
  onCreate,
  onRename,
  onDelete,
  onDropVideos,
  selected,
  onSelect,
  onMoveSelected,
  onDropFolders,
}: {
  folders: FolderNode[];
  items: Record<string, string>;
  current: string | null;
  ready: boolean;
  onOpen: (id: string | null) => void;
  onCreate: () => void;
  onRename: (f: FolderNode) => void;
  onDelete: (f: FolderNode) => void;
  onDropVideos: (videoIds: string[], folderId: string | null) => void;
  /** Pastas marcadas (para mover várias de uma vez) */
  selected?: Set<string>;
  onSelect?: (next: Set<string>) => void;
  onMoveSelected?: () => void;
  onDropFolders?: (folderIds: string[], folderId: string | null) => void;
}) {
  const path = folderPath(folders, current);
  const children = childFolders(folders, current);
  const [over, setOver] = useState<string | null>(null);
  const sel = selected ?? new Set<string>();
  const canSelect = !!onSelect && ready;
  const selecting = canSelect && sel.size > 0;
  const VID = "application/x-webgran-videos";
  const FOL = "application/x-webgran-folders";

  const toggle = (id: string) => {
    if (!onSelect) return;
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onSelect(n);
  };
  const allPicked = children.length > 0 && children.every((f) => sel.has(f.id));

  const dropProps = (id: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      const t = e.dataTransfer.types;
      if (!t.includes(VID) && !(onDropFolders && t.includes(FOL))) return;
      e.preventDefault();
      setOver(id ?? "root");
    },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(null);
      try {
        const vids = JSON.parse(e.dataTransfer.getData(VID) || "[]");
        if (Array.isArray(vids) && vids.length) return onDropVideos(vids, id);
        const fols = JSON.parse(e.dataTransfer.getData(FOL) || "[]");
        if (onDropFolders && Array.isArray(fols) && fols.length) {
          const ids = fols.filter((x: string) => x !== id);
          if (ids.length) onDropFolders(ids, id);
        }
      } catch {
        /* nada */
      }
    },
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Pastas" className="flex flex-wrap items-center gap-1 text-[13px] min-w-0">
          <button
            type="button"
            onClick={() => onOpen(null)}
            {...dropProps(null)}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors ${current ? "text-[#a1a1aa] hover:text-white hover:bg-white/5" : "text-white font-semibold"} ${over === "root" ? "bg-[#3b82f6]/20 text-white" : ""}`}
          >
            <Home className="w-3.5 h-3.5" />
            Biblioteca
          </button>
          {path.map((f, i) => (
            <React.Fragment key={f.id}>
              <ChevronRight className="w-3.5 h-3.5 text-[#52525b]" />
              <button
                type="button"
                onClick={() => onOpen(f.id)}
                {...(i < path.length - 1 ? dropProps(f.id) : {})}
                className={`px-2 py-1 rounded-lg truncate max-w-[220px] transition-colors ${i === path.length - 1 ? "text-white font-semibold" : "text-[#a1a1aa] hover:text-white hover:bg-white/5"} ${over === f.id ? "bg-[#3b82f6]/20 text-white" : ""}`}
              >
                {f.name}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <button
          type="button"
          onClick={onCreate}
          disabled={!ready}
          title={ready ? undefined : "Falta rodar a migração 0043 no banco"}
          className={`${BTN} border border-[#3b82f6]/30 bg-[#3b82f6]/10 text-[#93c5fd] hover:bg-[#3b82f6]/20`}
        >
          <FolderPlus className="w-4 h-4" />
          {current ? "Nova subpasta" : "Nova pasta"}
        </button>
      </div>

      {!ready && (
        <p className="text-[12.5px] text-amber-300/90 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2">
          Falta rodar a migração <b>0043_video_folders_seasons.sql</b> no Neon para criar pastas e temporadas.
        </p>
      )}

      {selecting && (
        <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[#3b82f6]/30 bg-[#3b82f6]/[0.06] px-3 py-2 text-[13px]">
          <span className="font-semibold text-white tabular-nums">
            {sel.size} {sel.size === 1 ? "pasta selecionada" : "pastas selecionadas"}
          </span>
          <span className="h-4 w-px bg-white/10" />
          <button
            type="button"
            onClick={() => onSelect?.(allPicked ? new Set() : new Set(children.map((f) => f.id)))}
            className="px-2 py-1 rounded-[6px] text-[#a1a1aa] hover:text-white hover:bg-white/5"
          >
            {allPicked ? "Desmarcar todas" : "Selecionar todas"}
          </button>
          <button type="button" onClick={() => onSelect?.(new Set())} className="px-2 py-1 rounded-[6px] text-[#a1a1aa] hover:text-white hover:bg-white/5">
            Cancelar
          </button>
          <button
            type="button"
            onClick={onMoveSelected}
            className="ml-auto h-8 px-3 rounded-[6px] bg-[#3b82f6] hover:bg-[#2563eb] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5"
          >
            <FolderInput className="w-4 h-4" />
            Mover para pasta
          </button>
        </div>
      )}

      {children.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
          {children.map((f) => {
            const n = countInFolder(folders, items, f.id);
            const subs = childFolders(folders, f.id).length;
            const on = sel.has(f.id);
            return (
              <div
                key={f.id}
                {...dropProps(f.id)}
                draggable={!!onDropFolders && ready}
                onDragStart={(e) => {
                  if (!onDropFolders) return;
                  const ids = on ? Array.from(sel) : [f.id];
                  e.dataTransfer.setData(FOL, JSON.stringify(ids));
                  e.dataTransfer.effectAllowed = "move";
                }}
                className={`group relative rounded-2xl border p-3 transition-colors cursor-pointer ${over === f.id ? "border-[#3b82f6] bg-[#3b82f6]/10" : on ? "border-[#3b82f6]/70 bg-[#3b82f6]/[0.07]" : "border-white/[0.08] bg-[#171717] hover:border-white/20"}`}
                onClick={() => (selecting ? toggle(f.id) : onOpen(f.id))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (selecting ? toggle(f.id) : onOpen(f.id));
                }}
                role="button"
                tabIndex={0}
                aria-label={`Abrir pasta ${f.name}`}
              >
                <Folder className={`w-7 h-7 text-[#3b82f6] fill-[#3b82f6]/25 transition-transform ${canSelect && (selecting || on) ? "translate-x-6" : canSelect ? "sm:group-hover:translate-x-6" : ""}`} />
                <p className="mt-2 text-[13px] font-semibold text-white truncate pr-12">{f.name}</p>
                <p className="text-[11.5px] text-[#71717a] tabular-nums">
                  {n} {n === 1 ? "vídeo" : "vídeos"}
                  {subs > 0 ? ` · ${subs} ${subs === 1 ? "pasta" : "pastas"}` : ""}
                </p>
                {canSelect && (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={`Selecionar ${f.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(f.id);
                    }}
                    className={`absolute top-2.5 left-2.5 w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-opacity ${
                      on ? "bg-[#3b82f6] border-[#3b82f6] text-white opacity-100" : `border-white/30 bg-[#111113] ${selecting ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"}`
                    }`}
                  >
                    {on && <Check className="w-3 h-3" strokeWidth={3} />}
                  </button>
                )}
                <div className={`absolute top-2 right-2 flex gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity ${selecting ? "hidden" : ""}`}>
                  <button
                    type="button"
                    aria-label={`Renomear ${f.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRename(f);
                    }}
                    className="p-1.5 rounded-lg text-[#a1a1aa] hover:text-white hover:bg-white/10"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Apagar ${f.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(f);
                    }}
                    className="p-1.5 rounded-lg text-[#a1a1aa] hover:text-[#f87171] hover:bg-white/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FolderNameModal({
  title,
  initial,
  busy,
  onClose,
  onSave,
}: {
  title: string;
  initial: string;
  busy: boolean;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <div className={MODAL_BG} onClick={onClose}>
      <form
        className={MODAL}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name.trim());
        }}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-white">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1 text-[#71717a] hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <input id="folder-name" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Doramas, Amor em Seul, Temporada 1" className={INPUT} />
        <p className="text-[12px] text-[#71717a]">Para uma série com temporadas: crie a pasta da série e, dentro dela, uma subpasta por temporada.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${BTN} border border-[#26262a] text-[#a1a1aa] hover:text-white`}>Cancelar</button>
          <button type="submit" disabled={!name.trim() || busy} className={`${BTN} bg-[#3b82f6] text-white hover:bg-[#2563eb]`}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}Salvar
          </button>
        </div>
      </form>
    </div>
  );
}

export function ConfirmDeleteFolderModal({
  folder,
  count,
  busy,
  onClose,
  onConfirm,
}: {
  folder: FolderNode;
  count: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className={MODAL_BG} onClick={onClose}>
      <div className={MODAL} onClick={(e) => e.stopPropagation()}>
        <h3 className="text-[15px] font-semibold text-white">Apagar a pasta “{folder.name}”?</h3>
        <p className="text-[13px] text-[#a1a1aa]">
          A pasta e as subpastas somem. {count > 0 ? `Os ${count} ${count === 1 ? "vídeo volta" : "vídeos voltam"} para a raiz da biblioteca: nenhum vídeo é apagado.` : "Ela está vazia."}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${BTN} border border-[#26262a] text-[#a1a1aa] hover:text-white`}>Cancelar</button>
          <button type="button" onClick={onConfirm} disabled={busy} className={`${BTN} bg-red-600 text-white hover:bg-red-500`}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}Apagar pasta
          </button>
        </div>
      </div>
    </div>
  );
}

/** Escolher a pasta de destino (árvore). */
export function MoveToFolderModal({
  folders,
  count,
  current,
  busy,
  onClose,
  onMove,
  kind = "video",
  blocked,
}: {
  folders: FolderNode[];
  count: number;
  current: string | null;
  busy: boolean;
  onClose: () => void;
  onMove: (folderId: string | null) => void;
  /** O que está sendo movido */
  kind?: "video" | "folder";
  /** Destinos proibidos (as próprias pastas e as subpastas delas) */
  blocked?: Set<string>;
}) {
  const [target, setTarget] = useState<string | null>(current);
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

  const Row = ({ id, label, depth }: { id: string | null; label: string; depth: number }) => {
    const off = !!id && !!blocked?.has(id);
    return (
    <button
      type="button"
      disabled={off}
      onClick={() => setTarget(id)}
      style={{ paddingLeft: 12 + depth * 18 }}
      className={`w-full flex items-center gap-2 py-2 pr-3 rounded-lg text-left text-[13px] transition-colors ${off ? "text-[#52525b] cursor-not-allowed" : target === id ? "bg-[#3b82f6]/15 text-[#93c5fd]" : "text-[#d4d4d8] hover:bg-white/5"}`}
    >
      {id ? <Folder className="w-4 h-4 shrink-0" /> : <Home className="w-4 h-4 shrink-0" />}
      <span className="truncate">{label}</span>
    </button>
    );
  };

  return (
    <div className={MODAL_BG} onClick={onClose}>
      <div className={MODAL} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-white">Mover {count} {kind === "folder" ? (count === 1 ? "pasta" : "pastas") : count === 1 ? "vídeo" : "vídeos"} para…</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1 text-[#71717a] hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-[#26262a] bg-[#111113] p-1.5 space-y-0.5">
          <Row id={null} label="Biblioteca (sem pasta)" depth={0} />
          {rows.map(({ f, depth }) => (
            <Row key={f.id} id={f.id} label={f.name} depth={depth + 1} />
          ))}
          {rows.length === 0 && <p className="px-3 py-2 text-[12px] text-[#71717a]">Nenhuma pasta ainda. Crie uma em “Nova pasta”.</p>}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${BTN} border border-[#26262a] text-[#a1a1aa] hover:text-white`}>Cancelar</button>
          <button type="button" onClick={() => onMove(target)} disabled={busy || (kind === "folder" && (target === current || (!!target && !!blocked?.has(target))))} className={`${BTN} bg-[#3b82f6] text-white hover:bg-[#2563eb]`}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderInput className="w-4 h-4" />}Mover
          </button>
        </div>
      </div>
    </div>
  );
}
