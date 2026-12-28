"use client";

import { Check, Loader2 } from "lucide-react";
import { destKey, GENERAL_TOPIC, type RepostChat } from "@/lib/repost/rules";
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
