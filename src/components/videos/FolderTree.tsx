"use client";

import React, { useMemo, useState } from "react";
import { Check, ChevronRight, Folder, FolderOpen, Home } from "lucide-react";
import { sortFolders, type FolderNode } from "@/lib/videos/seasons";

/**
 * Árvore de pastas recolhível (estilo WebGran): só a primeira camada aparece aberta;
 * clicar numa pasta a escolhe e abre/fecha as subpastas dela.
 */
export function FolderTree({
  folders,
  selected,
  onSelect,
  rootLabel,
  blocked,
  count,
  emptyText = "Nenhuma pasta ainda.",
  maxHeight = "46vh",
}: {
  folders: FolderNode[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Mostra uma linha para a raiz (id = null) */
  rootLabel?: string;
  /** Pastas que não podem ser escolhidas */
  blocked?: Set<string>;
  /** Número exibido à direita (ex.: vídeos na pasta) */
  count?: (id: string) => number;
  emptyText?: string;
  maxHeight?: string;
}) {
  const kids = useMemo(() => {
    const m = new Map<string | null, FolderNode[]>();
    for (const f of folders) {
      const k = f.parentId ?? null;
      m.set(k, [...(m.get(k) || []), f]);
    }
    for (const [k, v] of m) m.set(k, sortFolders(v));
    return m;
  }, [folders]);

  // Abre o caminho até a pasta já escolhida
  const [open, setOpen] = useState<Set<string>>(() => {
    const s = new Set<string>();
    const byId = new Map(folders.map((f) => [f.id, f]));
    let p = selected ? byId.get(selected)?.parentId ?? null : null;
    while (p) {
      s.add(p);
      p = byId.get(p)?.parentId ?? null;
    }
    return s;
  });

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const renderRow = (f: FolderNode, depth: number): React.ReactNode => {
    const children = kids.get(f.id) || [];
    const has = children.length > 0;
    const isOpen = open.has(f.id);
    const off = !!blocked?.has(f.id);
    const sel = selected === f.id;
    const n = count?.(f.id);
    return (
      <li key={f.id}>
        <div
          role="treeitem"
          aria-selected={sel}
          aria-expanded={has ? isOpen : undefined}
          aria-disabled={off || undefined}
          tabIndex={0}
          onClick={() => {
            if (!off) onSelect(f.id);
            if (has) toggle(f.id);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              if (!off) onSelect(f.id);
              if (has) toggle(f.id);
            } else if (e.key === "ArrowRight" && has && !isOpen) toggle(f.id);
            else if (e.key === "ArrowLeft" && has && isOpen) toggle(f.id);
          }}
          style={{ paddingLeft: 6 + depth * 20 }}
          className={`group flex items-center gap-1.5 h-9 pr-2.5 rounded-[6px] text-[13px] cursor-pointer select-none outline-none transition-colors focus-visible:ring-1 focus-visible:ring-[#3b82f6]/60 ${
            sel ? "bg-[#3b82f6]/[0.14] text-white" : off ? "text-[#52525b]" : "text-[#d4d4d8] hover:bg-white/[0.04]"
          }`}
        >
          <span className="w-5 h-5 shrink-0 flex items-center justify-center">
            {has && (
              <ChevronRight className={`w-3.5 h-3.5 text-[#71717a] transition-transform duration-150 ${isOpen ? "rotate-90" : ""}`} />
            )}
          </span>
          {isOpen ? (
            <FolderOpen className={`w-4 h-4 shrink-0 ${off ? "text-[#3f3f46]" : "text-[#3b82f6]"}`} />
          ) : (
            <Folder className={`w-4 h-4 shrink-0 ${off ? "text-[#3f3f46]" : "text-[#3b82f6] fill-[#3b82f6]/20"}`} />
          )}
          <span className={`flex-1 min-w-0 truncate ${sel ? "font-semibold" : "font-medium"}`}>{f.name}</span>
          {has && !isOpen && (
            <span className="shrink-0 text-[11px] text-[#71717a] tabular-nums">
              {children.length} {children.length === 1 ? "pasta" : "pastas"}
            </span>
          )}
          {typeof n === "number" && (isOpen || !has) && <span className="shrink-0 text-[11px] text-[#71717a] tabular-nums">{n}</span>}
          {sel && <Check className="w-3.5 h-3.5 shrink-0 text-[#3b82f6]" strokeWidth={2.75} />}
        </div>
        {has && isOpen && (
          <ul role="group" className="relative">
            <span aria-hidden="true" className="absolute top-0 bottom-1 w-px bg-white/[0.06]" style={{ left: 6 + depth * 20 + 10 }} />
            {children.map((c) => (
              renderRow(c, depth + 1)
            ))}
          </ul>
        )}
      </li>
    );
  };

  const top = kids.get(null) || [];

  return (
    <div className="custom-scrollbar overflow-y-auto rounded-[8px] border border-[#26262a] bg-[#0f0f11] p-1.5" style={{ maxHeight }}>
      <ul role="tree" className="space-y-px">
        {rootLabel !== undefined && (
          <li>
            <div
              role="treeitem"
              aria-selected={selected === null}
              tabIndex={0}
              onClick={() => onSelect(null)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(null);
                }
              }}
              className={`flex items-center gap-1.5 h-9 pl-1.5 pr-2.5 rounded-[6px] text-[13px] cursor-pointer select-none outline-none transition-colors focus-visible:ring-1 focus-visible:ring-[#3b82f6]/60 ${
                selected === null ? "bg-[#3b82f6]/[0.14] text-white" : "text-[#d4d4d8] hover:bg-white/[0.04]"
              }`}
            >
              <span className="w-5 h-5 shrink-0" />
              <Home className="w-4 h-4 shrink-0 text-[#a1a1aa]" />
              <span className={`flex-1 min-w-0 truncate ${selected === null ? "font-semibold" : "font-medium"}`}>{rootLabel}</span>
              {selected === null && <Check className="w-3.5 h-3.5 shrink-0 text-[#3b82f6]" strokeWidth={2.75} />}
            </div>
          </li>
        )}
        {top.map((f) => (
          renderRow(f, 0)
        ))}
      </ul>
      {top.length === 0 && <p className="px-3 py-2 text-[12px] text-[#71717a]">{emptyText}</p>}
    </div>
  );
}
