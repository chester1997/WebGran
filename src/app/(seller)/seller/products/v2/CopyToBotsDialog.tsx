"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { X, Search, Check, Bot, Loader2, Package } from "lucide-react";
import { addProductsToBotsAction, listProductsForBotCopyAction } from "../actions";

type P = {
  id: string;
  title: string;
  coverUrl?: string | null;
  price: string;
  catalogScope?: string | null;
  botId?: string | null;
  botVisibilities?: Array<{ botId: string }>;
};
type B = { id: string; username: string; displayName?: string | null };

function Box({ on }: { on: boolean }) {
  return (
    <span
      className={`shrink-0 w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-colors ${
        on ? "bg-[#3b82f6] border-[#3b82f6] text-white" : "border-white/20 bg-white/[0.03]"
      }`}
    >
      {on && <Check className="w-3 h-3" strokeWidth={3} />}
    </span>
  );
}

/** Seleciona vários produtos e os bots de destino; o produto passa a aparecer também nesses bots. */
export function CopyToBotsDialog({
  open,
  onClose,
  bots,
  defaultTargetBotId,
}: {
  open: boolean;
  onClose: () => void;
  bots: B[];
  /** Aba de um bot: já vem marcado como destino */
  defaultTargetBotId?: string;
}) {
  const router = useRouter();
  const [products, setProducts] = useState<P[]>([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setPicked(new Set());
    setTargets(new Set(defaultTargetBotId ? [defaultTargetBotId] : []));
    setQ("");
    setMsg(null);
    // Todos os produtos da loja (na aba de um bot, a lista da página mostra só os dele)
    setLoading(true);
    listProductsForBotCopyAction()
      .then((r) => {
        if (r.success) setProducts(r.products || []);
        else setMsg({ ok: false, text: r.error || "Não foi possível carregar os produtos." });
      })
      .catch(() => setMsg({ ok: false, text: "Erro ao carregar os produtos." }))
      .finally(() => setLoading(false));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? products.filter((p) => p.title.toLowerCase().includes(t)) : products;
  }, [products, q]);

  const botName = (id: string) => {
    const b = bots.find((x) => x.id === id);
    return b ? b.displayName || `@${b.username}` : null;
  };
  const inBots = (p: P) =>
    p.catalogScope === "BOT_GENERAL"
      ? "Todos os bots"
      : (p.botVisibilities?.length ? p.botVisibilities.map((v) => v.botId) : p.botId ? [p.botId] : [])
          .map(botName)
          .filter(Boolean)
          .join(", ") || "Nenhum bot";

  const allShownPicked = shown.length > 0 && shown.every((p) => picked.has(p.id));
  const toggle = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };

  const submit = async () => {
    if (!picked.size || !targets.size) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await addProductsToBotsAction(Array.from(picked), Array.from(targets));
      if (!r.success) setMsg({ ok: false, text: r.error || "Não foi possível copiar." });
      else {
        const parts = [`${r.updated} ${r.updated === 1 ? "produto copiado" : "produtos copiados"}`];
        if (r.skipped) parts.push(`${r.skipped} já ${r.skipped === 1 ? "estava" : "estavam"} nesses bots`);
        setMsg({ ok: true, text: parts.join(" · ") });
        setPicked(new Set());
        listProductsForBotCopyAction().then((x) => x.success && setProducts(x.products || [])).catch(() => {});
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: "Erro de conexão. Tente de novo." });
    } finally {
      setBusy(false);
    }
  };

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="copy-bots-title">
      <div className="absolute inset-0 bg-black/75" onClick={() => !busy && onClose()} />
      <div className="relative w-full max-w-[720px] max-h-[88vh] flex flex-col bg-[#111113] border border-white/[0.08] rounded-[10px] shadow-2xl overflow-hidden">
        <div className="flex items-start gap-3 px-5 pt-5 pb-4 border-b border-white/[0.06]">
          <div className="flex-1 min-w-0">
            <h2 id="copy-bots-title" className="text-[16px] font-semibold text-white">Copiar produtos para bots</h2>
            <p className="mt-0.5 text-[13px] text-zinc-400">Escolha os produtos e os bots. Eles passam a aparecer também nesses bots, sem duplicar.</p>
          </div>
          <button type="button" onClick={() => !busy && onClose()} aria-label="Fechar" className="w-8 h-8 rounded-[6px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Bots de destino */}
        <div className="px-5 py-4 border-b border-white/[0.06]">
          <p className="text-[12px] font-medium text-zinc-400 mb-2">Copiar para</p>
          <div className="flex flex-wrap gap-2">
            {bots.map((b) => {
              const on = targets.has(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setTargets((s) => toggle(s, b.id))}
                  className={`h-9 px-3 rounded-[6px] border text-[13px] font-medium inline-flex items-center gap-2 transition-colors ${
                    on ? "bg-[#3b82f6]/15 border-[#3b82f6]/60 text-white" : "bg-white/[0.03] border-white/10 text-zinc-300 hover:border-white/20"
                  }`}
                >
                  <Box on={on} />
                  <Bot className="w-3.5 h-3.5 opacity-70" />
                  {b.displayName || `@${b.username}`}
                </button>
              );
            })}
            {!bots.length && <p className="text-[13px] text-zinc-500">Nenhum bot conectado.</p>}
          </div>
        </div>

        {/* Produtos */}
        <div className="px-5 pt-4 pb-2 flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar produto"
              className="w-full h-9 pl-9 pr-3 rounded-[6px] bg-white/[0.03] border border-white/10 text-[13px] text-white placeholder:text-zinc-500 outline-none focus:border-[#3b82f6]/60"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              setPicked((s) => {
                const n = new Set(s);
                shown.forEach((p) => (allShownPicked ? n.delete(p.id) : n.add(p.id)));
                return n;
              })
            }
            className="h-9 px-3 rounded-[6px] border border-white/10 bg-white/[0.03] text-[13px] text-zinc-300 hover:border-white/20 inline-flex items-center gap-2"
          >
            <Box on={allShownPicked} />
            Todos
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-3">
          {loading ? (
            <p className="py-10 text-center text-[13px] text-zinc-500 inline-flex w-full items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Carregando produtos...
            </p>
          ) : shown.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-zinc-500">Nenhum produto encontrado.</p>
          ) : (
            <ul className="divide-y divide-white/[0.05]">
              {shown.map((p) => {
                const on = picked.has(p.id);
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => setPicked((s) => toggle(s, p.id))} className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-white/[0.02] rounded-[6px] px-1">
                      <Box on={on} />
                      <span className="shrink-0 w-9 h-12 rounded-[4px] overflow-hidden bg-white/[0.05] flex items-center justify-center">
                        {p.coverUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.coverUrl} alt="" className="w-full h-full object-cover" loading="lazy" />
                        ) : (
                          <Package className="w-4 h-4 text-zinc-600" />
                        )}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] font-medium text-white truncate">{p.title}</span>
                        <span className="block text-[12px] text-zinc-500 truncate">Hoje em: {inBots(p)}</span>
                      </span>
                      <span className="shrink-0 text-[12.5px] text-zinc-400 tabular-nums">R$ {Number(p.price).toFixed(2).replace(".", ",")}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-white/[0.06] flex items-center gap-3">
          <p className={`flex-1 min-w-0 text-[12.5px] ${msg ? (msg.ok ? "text-emerald-400" : "text-red-400") : "text-zinc-500"}`}>
            {msg ? msg.text : `${picked.size} ${picked.size === 1 ? "produto" : "produtos"} · ${targets.size} ${targets.size === 1 ? "bot" : "bots"}`}
          </p>
          <button type="button" onClick={() => !busy && onClose()} className="h-9 px-4 rounded-[6px] text-[13px] font-medium text-zinc-300 hover:bg-white/[0.06]">
            Fechar
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || !picked.size || !targets.size}
            className="h-9 px-4 rounded-[6px] bg-[#3b82f6] hover:bg-[#2563eb] text-white text-[13px] font-semibold inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Copiar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
