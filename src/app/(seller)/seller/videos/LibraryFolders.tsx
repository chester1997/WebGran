"use client";

import React, { useMemo, useState } from "react";
import { ChevronRight, Folder, FolderInput, FolderPlus, Home, Loader2, Pencil, Trash2, X } from "lucide-react";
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
}) {
  const path = folderPath(folders, current);
  const children = childFolders(folders, current);
  const [over, setOver] = useState<string | null>(null);

  const dropProps = (id: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes("application/x-webgran-videos")) return;
      e.preventDefault();
      setOver(id ?? "root");
    },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(null);
      try {
        const ids = JSON.parse(e.dataTransfer.getData("application/x-webgran-videos") || "[]");
        if (Array.isArray(ids) && ids.length) onDropVideos(ids, id);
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

      {children.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
          {children.map((f) => {
            const n = countInFolder(folders, items, f.id);
            const subs = childFolders(folders, f.id).length;
            return (
              <div
                key={f.id}
                {...dropProps(f.id)}
                className={`group relative rounded-2xl border p-3 transition-colors cursor-pointer ${over === f.id ? "border-[#3b82f6] bg-[#3b82f6]/10" : "border-white/[0.08] bg-[#171717] hover:border-white/20"}`}
                onClick={() => onOpen(f.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onOpen(f.id);
                }}
                role="button"
                tabIndex={0}
                aria-label={`Abrir pasta ${f.name}`}
              >
                <Folder className="w-7 h-7 text-[#3b82f6] fill-[#3b82f6]/25" />
                <p className="mt-2 text-[13px] font-semibold text-white truncate pr-12">{f.name}</p>
                <p className="text-[11.5px] text-[#71717a] tabular-nums">
                  {n} {n === 1 ? "vídeo" : "vídeos"}
                  {subs > 0 ? ` · ${subs} ${subs === 1 ? "pasta" : "pastas"}` : ""}
                </p>
                <div className="absolute top-2 right-2 flex gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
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
}: {
  folders: FolderNode[];
  count: number;
  current: string | null;
  busy: boolean;
  onClose: () => void;
  onMove: (folderId: string | null) => void;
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

  const Row = ({ id, label, depth }: { id: string | null; label: string; depth: number }) => (
    <button
      type="button"
      onClick={() => setTarget(id)}
      style={{ paddingLeft: 12 + depth * 18 }}
      className={`w-full flex items-center gap-2 py-2 pr-3 rounded-lg text-left text-[13px] transition-colors ${target === id ? "bg-[#3b82f6]/15 text-[#93c5fd]" : "text-[#d4d4d8] hover:bg-white/5"}`}
    >
      {id ? <Folder className="w-4 h-4 shrink-0" /> : <Home className="w-4 h-4 shrink-0" />}
      <span className="truncate">{label}</span>
    </button>
  );

  return (
    <div className={MODAL_BG} onClick={onClose}>
      <div className={MODAL} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-white">Mover {count} {count === 1 ? "vídeo" : "vídeos"} para…</h3>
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
          <button type="button" onClick={() => onMove(target)} disabled={busy} className={`${BTN} bg-[#3b82f6] text-white hover:bg-[#2563eb]`}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderInput className="w-4 h-4" />}Mover
          </button>
        </div>
      </div>
    </div>
  );
}
