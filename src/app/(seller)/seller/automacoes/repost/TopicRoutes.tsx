"use client";

import { useState } from "react";
import { Check, Loader2, Search } from "lucide-react";
import { destKey, GENERAL_TOPIC, type RepostChat, type RepostTopic } from "@/lib/repost/rules";
import type { TopicOption } from "@/lib/repost/telegram-account";

/** undefined = ainda buscando */
export type TopicsState = TopicOption[] | { error: string } | undefined;

export const pill = (on: boolean) =>
  `h-8 max-w-full truncate rounded-md border px-3 text-[12.5px] font-medium transition-colors ${on ? "border-[#3b82f6]/50 bg-[#3b82f6]/15 text-[#bfdbfe]" : "border-white/10 text-zinc-400 hover:text-white"}`;

export const destLabel = (d: RepostChat) => (d.topic ? `${d.title} › ${d.topic.title}` : d.title);

export function Status({ topics, onRetry }: { topics: TopicsState; onRetry: () => void }) {
  if (!topics) return <p className="flex items-center gap-2 text-[13px] text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Buscando os tópicos…</p>;
  if ("error" in topics)
    return (
      <p role="alert" className="text-[13px] text-amber-200">
        {topics.error} <button type="button" onClick={onRetry} className="ml-1 text-[#60a5fa] hover:underline">Tentar de novo</button>
      </p>
    );
  return null;
}

export const MEDIA: { key: "photos" | "videos" | "documents" | "text"; label: string }[] = [
  { key: "photos", label: "Fotos" },
  { key: "videos", label: "Vídeos" },
  { key: "documents", label: "Arquivos" },
  { key: "text", label: "Só texto" },
];

/** Origem com tópicos: quais pegar, o que pegar de cada um e para quais destinos */
export function SourceTopics({ topics, value, onChange, dests, onRetry }: { topics: TopicsState; value: RepostTopic[]; onChange: (v: RepostTopic[]) => void; dests: RepostChat[]; onRetry: () => void }) {
  const [q, setQ] = useState("");
  const listed = Array.isArray(topics) ? topics : [];
  // Tópico salvo que sumiu da lista (apagado no Telegram) continua aparecendo, para poder desmarcar
  const gone = Array.isArray(topics) ? value.filter((v) => !listed.some((t) => t.id === v.id)) : value;
  const all = [...listed.map((t) => ({ id: t.id, title: t.title, gone: false })), ...gone.map((t) => ({ id: t.id, title: t.title, gone: Array.isArray(topics) }))];
  const shown = all.filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()));

  const blank = (t: { id: number; title: string }): RepostTopic => ({ id: t.id, title: t.title, photos: true, videos: true, documents: false, text: false, dests: null });
  const set = (id: number, patch: Partial<RepostTopic>) => onChange(value.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const everyOn = listed.length > 0 && listed.every((t) => value.some((v) => v.id === t.id));

  const toggleDest = (t: RepostTopic, key: string) => {
    const keys = dests.map(destKey);
    const cur = t.dests ? t.dests.filter((k) => keys.includes(k)) : [];
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    set(t.id, { dests: next });
  };

  return (
    <div className="space-y-3">
      <Status topics={topics} onRetry={onRetry} />
      {all.length > 0 && (
        <div className="rounded-md border border-white/10 bg-black/20">
          <div className="flex items-center gap-2 border-b border-white/[0.06] px-3">
            <Search className="h-4 w-4 shrink-0 text-zinc-500" />
            <input aria-label="Buscar tópico" className="h-10 min-w-0 flex-1 bg-transparent text-[13.5px] text-white outline-none placeholder:text-zinc-500" placeholder="Buscar tópico" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="shrink-0 text-[12px] tabular-nums text-zinc-400">{value.length} de {all.length}</span>
            {listed.length > 0 && (
              <button type="button" onClick={() => onChange(everyOn ? [] : [...value, ...listed.filter((t) => !value.some((v) => v.id === t.id)).map(blank)])} className="shrink-0 text-[12.5px] font-medium text-[#60a5fa] hover:underline">
                {everyOn ? "Desmarcar todos" : "Marcar todos"}
              </button>
            )}
          </div>
          <ul className="max-h-[520px] divide-y divide-white/[0.05] overflow-y-auto">
            {shown.length === 0 && <li className="px-3 py-6 text-center text-[12.5px] text-zinc-500">Nenhum tópico com esse nome.</li>}
            {shown.map((t) => {
              const v = value.find((x) => x.id === t.id);
              return (
                <li key={t.id} className={v ? "bg-[#3b82f6]/[0.06]" : ""}>
                  <label className="flex cursor-pointer items-center gap-3 px-3.5 py-3 text-[13.5px] text-white">
                    <input type="checkbox" checked={!!v} onChange={() => onChange(v ? value.filter((x) => x.id !== t.id) : [...value, blank(t)])} className="h-4 w-4 shrink-0 accent-[#3b82f6]" />
                    <span className="min-w-0 truncate">{t.title}</span>
                    {t.gone && <span className="shrink-0 text-[12px] text-amber-200">não existe mais</span>}
                  </label>
                  {v && (
                    <div className="grid gap-3 px-3.5 pb-4 pl-[42px] lg:grid-cols-2">
                      <div role="group" aria-label={`O que pegar de ${t.title}`}>
                        <p className="mb-1.5 text-[12px] text-zinc-400">Pegar</p>
                        <div className="flex flex-wrap gap-1.5">
                          {MEDIA.map((m) => (
                            <button key={m.key} type="button" aria-pressed={v[m.key]} onClick={() => set(t.id, { [m.key]: !v[m.key] })} className={pill(v[m.key])}>{m.label}</button>
                          ))}
                        </div>
                      </div>
                      <div role="group" aria-label={`Para onde vai ${t.title}`} className="min-w-0">
                        <p className="mb-1.5 text-[12px] text-zinc-400">Enviar para</p>
                        {dests.length === 0 ? (
                          <p className="text-[12.5px] text-zinc-500">Escolha os destinos na Rota, logo acima.</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            <button type="button" aria-pressed={!v.dests} onClick={() => set(t.id, { dests: v.dests ? null : [] })} className={pill(!v.dests)}>Todos ({dests.length})</button>
                            {dests.map((d) => {
                              const k = destKey(d);
                              const on = !!v.dests?.includes(k);
                              return <button key={k} type="button" aria-pressed={on} onClick={() => toggleDest(v, k)} className={pill(on)}>{destLabel(d)}</button>;
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Destino com tópicos: em quais postar (cada um vira um destino separado) */
export function DestTopics({ chat, topics, selected, onChange, onRetry }: { chat: RepostChat; topics: TopicsState; selected: RepostChat[]; onChange: (v: RepostChat[]) => void; onRetry: () => void }) {
  const plain: RepostChat = { ...chat, topic: null };
  const keys = selected.map(destKey);
  const list = Array.isArray(topics) ? topics : selected.map((d) => ({ id: d.topic?.id ?? GENERAL_TOPIC, title: d.topic?.title ?? "Geral", closed: false }));
  const toggle = (t: TopicOption) => {
    const d: RepostChat = t.id === GENERAL_TOPIC ? plain : { ...plain, topic: { id: t.id, title: t.title } };
    const k = destKey(d);
    const next = keys.includes(k) ? selected.filter((x) => destKey(x) !== k) : [...selected, d];
    if (next.length) onChange(next); // para tirar o grupo todo, desmarque na lista de destinos
  };
  return (
    <div className="rounded-md border border-white/[0.08] bg-white/[0.02] p-3.5">
      <p className="mb-2 text-[13px] text-zinc-300">Postar em quais tópicos de <b className="font-semibold text-white">{chat.title}</b>?</p>
      <Status topics={topics} onRetry={onRetry} />
      <div className="mt-1 flex max-h-[180px] flex-wrap gap-1.5 overflow-y-auto">
        {list.map((t) => {
          const on = keys.includes(t.id === GENERAL_TOPIC ? chat.id : `${chat.id}:${t.id}`);
          return (
            <button key={t.id} type="button" aria-pressed={on} onClick={() => toggle(t)} className={`${pill(on)} inline-flex items-center gap-1.5`}>
              {on && <Check className="h-3.5 w-3.5 shrink-0" />}<span className="truncate">{t.title}{t.closed ? " (fechado)" : ""}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
