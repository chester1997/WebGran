"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ImagePlus, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import { COLLECTION_V2_MAX_PRODUCTS, COLLECTION_V2_MAX_TABS, type CollectionV2Data, type CollectionV2Tab } from "@/lib/miniapp/collection-v2-shared";

export interface CollectionV2ProductOption {
  id: string;
  title: string;
}

export const emptyCollectionV2 = (): CollectionV2Data => ({ logoUrl: null, tabs: [] });

const newTab = (): CollectionV2Tab => ({
  id: `tab-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  name: "",
  logoUrl: null,
  coverUrl: null,
  subtitle: null,
  productIds: [],
});

/** Envio de imagem (logo mantém o fundo transparente: sai em webp) */
async function uploadImage(file: File, max: number) {
  const { uploadOptimizedImage } = await import("@/lib/image-optimizer");
  const res = await uploadOptimizedImage(file, "banners", { maxWidth: max, maxHeight: max, quality: 0.88 });
  return res.url as string;
}

/** Quadrado para enviar/trocar/remover uma imagem */
function ImageSlot({
  label,
  hint,
  value,
  onChange,
  logo = false,
}: {
  label: string;
  hint: string;
  value: string | null;
  onChange: (url: string | null) => void;
  /** Logo: mostra a imagem inteira sobre fundo xadrez escuro */
  logo?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await uploadImage(file, logo ? 800 : 1080));
    } catch (e) {
      setError((e as Error).message || "Não foi possível enviar a imagem.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-start gap-3">
      <div className={`relative w-24 aspect-[4/3] rounded-[6px] overflow-hidden border border-white/10 shrink-0 flex items-center justify-center ${logo ? "bg-[#0b0b0e]" : "bg-black/40"}`}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className={`absolute inset-0 w-full h-full ${logo ? "object-contain p-2" : "object-cover"}`} />
        ) : (
          <ImagePlus className="w-5 h-5 text-zinc-600" />
        )}
        {busy && (
          <span className="absolute inset-0 bg-black/60 flex items-center justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-white" />
          </span>
        )}
      </div>
      <div className="min-w-0 space-y-1.5">
        <p className="text-xs font-semibold text-zinc-200">{label}</p>
        <p className="text-[11px] text-zinc-500 leading-snug">{hint}</p>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[6px] bg-[#3b82f6] hover:bg-[#2563eb] text-white text-[11px] font-semibold cursor-pointer">
            <ImagePlus className="w-3.5 h-3.5" /> {value ? "Trocar" : "Enviar"}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {value && (
            <button type="button" onClick={() => onChange(null)} className="inline-flex items-center gap-1 h-7 px-2 rounded-[6px] text-[11px] text-zinc-400 hover:text-red-400">
              <Trash2 className="w-3.5 h-3.5" /> Remover
            </button>
          )}
        </div>
        {error && <p className="text-[11px] text-red-400">{error}</p>}
      </div>
    </div>
  );
}

/** Escolha dos produtos de uma aba (busca + marcar) */
function ProductPicker({ products, value, onChange }: { products: CollectionV2ProductOption[]; value: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p] as const)), [products]);
  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? products.filter((p) => p.title.toLowerCase().includes(t)) : products).slice(0, 30);
  }, [q, products]);
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : value.length >= COLLECTION_V2_MAX_PRODUCTS ? value : [...value, id]);

  return (
    <div className="space-y-2">
      <label className="block text-[11px] font-semibold text-zinc-400">
        Produtos da aba <span className="font-normal text-zinc-500">({value.length}/{COLLECTION_V2_MAX_PRODUCTS})</span>
      </label>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id) => (
            <span key={id} className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-[5px] bg-[#3b82f6]/15 border border-[#3b82f6]/30 text-[11px] text-zinc-100 max-w-full">
              <span className="truncate">{byId.get(id)?.title || "Produto removido"}</span>
              <button type="button" aria-label="Tirar da aba" onClick={() => toggle(id)} className="w-4 h-4 flex items-center justify-center text-zinc-400 hover:text-white">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar produto para adicionar"
          className="w-full bg-[#121216] border border-white/10 rounded-[6px] pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-[#3b82f6] placeholder:text-zinc-600"
        />
      </div>
      <div className="max-h-40 overflow-y-auto rounded-[6px] border border-white/5 divide-y divide-white/5">
        {found.length === 0 ? (
          <p className="px-3 py-2.5 text-[11px] text-zinc-500">Nenhum produto encontrado.</p>
        ) : (
          found.map((p) => {
            const on = value.includes(p.id);
            return (
              <button key={p.id} type="button" onClick={() => toggle(p.id)} className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs ${on ? "bg-[#3b82f6]/10 text-white" : "text-zinc-300 hover:bg-white/[0.03]"}`}>
                <span className={`w-3.5 h-3.5 rounded-[3px] border shrink-0 ${on ? "bg-[#3b82f6] border-[#3b82f6]" : "border-white/25"}`} />
                <span className="truncate">{p.title}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

/**
 * Editor da Coleção V2: logo no lugar do nome e as abas (Pixar, Marvel...).
 * A 1ª aba no Mini App é a própria coleção (fundo, texto e produtos do carrossel).
 */
export function CollectionV2Editor({
  value,
  onChange,
  products,
  loading = false,
}: {
  value: CollectionV2Data;
  onChange: (v: CollectionV2Data) => void;
  products: CollectionV2ProductOption[];
  loading?: boolean;
}) {
  const [openTab, setOpenTab] = useState<string | null>(null);
  const setTab = (id: string, patch: Partial<CollectionV2Tab>) => onChange({ ...value, tabs: value.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const move = (i: number, d: -1 | 1) => {
    const tabs = [...value.tabs];
    const j = i + d;
    if (j < 0 || j >= tabs.length) return;
    [tabs[i], tabs[j]] = [tabs[j], tabs[i]];
    onChange({ ...value, tabs });
  };
  const add = () => {
    if (value.tabs.length >= COLLECTION_V2_MAX_TABS) return;
    const t = newTab();
    onChange({ ...value, tabs: [...value.tabs, t] });
    setOpenTab(t.id);
  };

  if (loading)
    return (
      <div className="flex items-center gap-2 p-3 text-[11px] text-zinc-500">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Carregando a coleção...
      </div>
    );

  return (
    <div className="space-y-3">
      <ImageSlot
        label="Logo da coleção (opcional)"
        hint="Aparece no lugar do nome, como uma logo. Use PNG com fundo transparente."
        value={value.logoUrl}
        onChange={(logoUrl) => onChange({ ...value, logoUrl })}
        logo
      />

      <div className="pt-3 border-t border-white/5 space-y-2">
        <div>
          <p className="text-xs font-semibold text-zinc-200">Abas</p>
          <p className="text-[11px] text-zinc-500 leading-snug">
            A primeira aba é esta coleção. Adicione outras (ex.: Pixar, Marvel), cada uma com o fundo, a logo, o texto e os produtos dela. Sem abas, a coleção aparece sozinha.
          </p>
        </div>

        {value.tabs.map((t, i) => {
          const open = openTab === t.id;
          return (
            <div key={t.id} className="rounded-[6px] border border-white/10 bg-[#121216] overflow-hidden">
              <div className="flex items-center gap-2 px-2.5 py-2">
                <span className="w-9 h-6 rounded-[4px] bg-black/40 border border-white/10 shrink-0 overflow-hidden flex items-center justify-center">
                  {t.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.logoUrl} alt="" className="max-w-full max-h-full object-contain p-0.5" />
                  ) : (
                    <span className="text-[9px] text-zinc-600">{i + 2}</span>
                  )}
                </span>
                <button type="button" onClick={() => setOpenTab(open ? null : t.id)} className="flex-1 min-w-0 text-left">
                  <span className="block text-xs font-semibold text-white truncate">{t.name || "Aba sem nome"}</span>
                  <span className="block text-[10.5px] text-zinc-500">{t.productIds.length} {t.productIds.length === 1 ? "produto" : "produtos"}</span>
                </button>
                <button type="button" aria-label="Subir" onClick={() => move(i, -1)} disabled={i === 0} className="w-6 h-6 rounded-[5px] text-zinc-500 hover:text-white disabled:opacity-30 flex items-center justify-center">
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" aria-label="Descer" onClick={() => move(i, 1)} disabled={i === value.tabs.length - 1} className="w-6 h-6 rounded-[5px] text-zinc-500 hover:text-white disabled:opacity-30 flex items-center justify-center">
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Excluir aba"
                  onClick={() => onChange({ ...value, tabs: value.tabs.filter((x) => x.id !== t.id) })}
                  className="w-6 h-6 rounded-[5px] text-zinc-500 hover:text-red-400 flex items-center justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {open && (
                <div className="px-3 pb-3 pt-1 space-y-3 border-t border-white/5">
                  <div className="space-y-1.5 pt-2">
                    <label className="block text-[11px] font-semibold text-zinc-400">Nome da aba</label>
                    <input
                      type="text"
                      value={t.name}
                      maxLength={40}
                      onChange={(e) => setTab(t.id, { name: e.target.value })}
                      placeholder="Ex: Pixar"
                      className="w-full bg-[#0d0d10] border border-white/10 rounded-[6px] px-3 py-2 text-xs text-white focus:outline-none focus:border-[#3b82f6] placeholder:text-zinc-600"
                    />
                  </div>
                  <ImageSlot label="Logo da aba" hint="Vai no botão da aba e no meio do fundo. PNG transparente." value={t.logoUrl} onChange={(logoUrl) => setTab(t.id, { logoUrl })} logo />
                  <ImageSlot label="Fundo da aba" hint="Imagem que aparece atrás quando a aba é escolhida." value={t.coverUrl} onChange={(coverUrl) => setTab(t.id, { coverUrl })} />
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-zinc-400">Texto abaixo da logo</label>
                    <input
                      type="text"
                      value={t.subtitle || ""}
                      maxLength={60}
                      onChange={(e) => setTab(t.id, { subtitle: e.target.value })}
                      placeholder="Ex: Explore as histórias da Pixar"
                      className="w-full bg-[#0d0d10] border border-white/10 rounded-[6px] px-3 py-2 text-xs text-white focus:outline-none focus:border-[#3b82f6] placeholder:text-zinc-600"
                    />
                  </div>
                  <ProductPicker products={products} value={t.productIds} onChange={(productIds) => setTab(t.id, { productIds })} />
                </div>
              )}
            </div>
          );
        })}

        {value.tabs.length < COLLECTION_V2_MAX_TABS && (
          <button
            type="button"
            onClick={add}
            className="w-full h-9 rounded-[6px] border border-dashed border-white/15 hover:border-[#3b82f6]/60 text-xs font-semibold text-zinc-300 hover:text-white flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Adicionar aba
          </button>
        )}
      </div>
    </div>
  );
}
