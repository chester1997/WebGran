"use client";

import { useState } from "react";
import { ArrowRight, ChevronDown, Search, Wand2 } from "lucide-react";
import { GENERAL_TOPIC, linkKey, matchTopicsByName, setTopicLink, type RepostChat, type RepostTopic } from "@/lib/repost/rules";
import { MEDIA, pill, Status, type TopicsState } from "./TopicRoutes";

/**
 * Ligação direta: uma linha por tópico da origem, e nela o tópico (ou o grupo) que recebe.
 * `groups` são os grupos de destino, sem tópico; quem recebe fica em `value[].dests`.
 */
export function TopicLinks({
  source,
  groups,
  topicsOf,
  value,
  onChange,
  savedTitle,
  onRetry,
}: {
  source: RepostChat;
  groups: RepostChat[];
  topicsOf: Record<string, TopicsState>;
  value: RepostTopic[];
  onChange: (v: RepostTopic[]) => void;
  /** Nome salvo de um tópico de destino (para quando ele sumiu da lista) */
  savedTitle: (key: string) => string | undefined;
  onRetry: (c: RepostChat) => void;
}) {
  const [q, setQ] = useState("");
  const [matched, setMatched] = useState<number | null>(null);
  const topics = topicsOf[source.id];
  const listed = Array.isArray(topics) ? topics : [];
  // Tópico salvo que foi apagado no Telegram continua na lista, para poder desligar
  const rows = [
    ...listed.map((t) => ({ id: t.id, title: t.title, gone: false })),
    ...value.filter((v) => !listed.some((t) => t.id === v.id)).map((v) => ({ id: v.id, title: v.title, gone: Array.isArray(topics) })),
  ];
  const shown = rows.filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()));
  const forums = groups.filter((g) => g.forum);
  const plain = groups.filter((g) => !g.forum);
  const ready = listed.length > 0 && forums.length > 0 && forums.every((g) => Array.isArray(topicsOf[g.id]));

  const match = () => {
    let next = value;
    let count = 0;
    for (const g of forums) {
      const list = topicsOf[g.id];
      if (!Array.isArray(list)) continue;
      for (const [from, to] of matchTopicsByName(listed, list)) {
        // todo grupo tem um Geral: esse só liga quem escolher
        if (from.id === GENERAL_TOPIC || to.id === GENERAL_TOPIC) continue;
        // o que já foi escolhido à mão não muda
        if (next.find((t) => t.id === from.id)?.dests?.some((k) => k === g.id || k.startsWith(`${g.id}:`))) continue;
        next = setTopicLink(next, from, g.id, linkKey(g.id, to.id));
        count++;
      }
    }
    setMatched(count);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <Status topics={topics} onRetry={() => onRetry(source)} />
      {forums.map((g) => {
        const t = topicsOf[g.id];
        return t && "error" in t ? (
          <div key={g.id}>
            <p className="text-[12.5px] text-zinc-400">{g.title}</p>
            <Status topics={t} onRetry={() => onRetry(g)} />
          </div>
        ) : null;
      })}

      {rows.length > 0 && (
        <div className="rounded-md border border-white/10 bg-black/20">
          <div className="flex flex-wrap items-center gap-x-3 border-b border-white/[0.06] px-3">
            <Search className="h-4 w-4 shrink-0 text-zinc-500" />
            <input aria-label="Buscar tópico" className="h-10 min-w-[120px] flex-1 bg-transparent text-[13.5px] text-white outline-none placeholder:text-zinc-500" placeholder="Buscar tópico" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="shrink-0 text-[12px] tabular-nums text-zinc-400">{value.length} de {rows.length} ligados</span>
            {forums.length > 0 && (
              <button type="button" onClick={match} disabled={!ready} className="inline-flex h-10 shrink-0 items-center gap-1.5 text-[12.5px] font-medium text-[#60a5fa] hover:underline disabled:opacity-50">
                <Wand2 className="h-3.5 w-3.5" /> Ligar nomes parecidos
              </button>
            )}
          </div>
          {matched !== null && (
            <p role="status" className="border-b border-white/[0.06] px-3.5 py-2 text-[12.5px] text-zinc-300">
              {matched === 0 ? "Nenhum nome parecido para ligar. Escolha em cada linha." : `${matched} ${matched === 1 ? "tópico ligado" : "tópicos ligados"} pelo nome. Confira antes de salvar.`}
            </p>
          )}
          <ul className="max-h-[560px] divide-y divide-white/[0.05] overflow-y-auto">
            {shown.length === 0 && <li className="px-3 py-6 text-center text-[12.5px] text-zinc-500">Nenhum tópico com esse nome.</li>}
            {shown.map((t) => {
              const v = value.find((x) => x.id === t.id);
              const keys = v?.dests ?? [];
              return (
                <li key={t.id} className={`grid gap-3 px-3.5 py-3.5 lg:grid-cols-[minmax(0,1fr)_20px_minmax(0,1.6fr)] ${v ? "bg-[#3b82f6]/[0.06]" : ""}`}>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[13.5px] font-medium text-white lg:min-h-10">
                      <span className="min-w-0 truncate">{t.title}</span>
                      {t.gone && <span className="shrink-0 text-[12px] font-normal text-amber-200">não existe mais</span>}
                    </p>
                    {v && (
                      <div role="group" aria-label={`O que pegar de ${t.title}`} className="mt-1.5 flex flex-wrap gap-1.5">
                        {MEDIA.map((m) => (
                          <button key={m.key} type="button" aria-pressed={v[m.key]} onClick={() => onChange(value.map((x) => (x.id === t.id ? { ...x, [m.key]: !x[m.key] } : x)))} className={pill(v[m.key])}>{m.label}</button>
                        ))}
                      </div>
                    )}
                  </div>
                  <ArrowRight className={`hidden h-4 w-4 lg:mt-3 lg:block ${v ? "text-[#60a5fa]" : "text-zinc-600"}`} />
                  <div className="min-w-0 space-y-2.5">
                    {forums.map((g) => {
                      const list = topicsOf[g.id];
                      const cur = keys.find((k) => k === g.id || k.startsWith(`${g.id}:`)) ?? "";
                      const options = Array.isArray(list) ? list : [];
                      const known = options.some((x) => linkKey(g.id, x.id) === cur);
                      return (
                        <label key={g.id} className="block min-w-0">
                          <span className="mb-1 block truncate text-[12px] text-zinc-400">Enviar para qual tópico de {g.title}?</span>
                          <span className="relative block">
                          <select
                            value={cur}
                            disabled={!Array.isArray(list)}
                            onChange={(e) => onChange(setTopicLink(value, t, g.id, e.target.value || null))}
                            className="h-10 w-full appearance-none truncate rounded-md border border-white/10 bg-[#0d0f14] pl-3 pr-9 text-[13.5px] text-white outline-none focus:border-[#3b82f6]/60 disabled:opacity-60"
                          >
                            <option value="">{list ? "Não enviar este tópico" : "Buscando os tópicos…"}</option>
                            {cur && !known && <option value={cur}>{savedTitle(cur) ?? "Geral"}{Array.isArray(list) ? " (não existe mais)" : ""}</option>}
                            {options.map((x) => (
                              <option key={x.id} value={linkKey(g.id, x.id)}>{x.title}{x.closed ? " (fechado)" : ""}{x.id === GENERAL_TOPIC && x.title !== "Geral" ? " (Geral)" : ""}</option>
                            ))}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-zinc-400" />
                          </span>
                        </label>
                      );
                    })}
                    {plain.length > 0 && (
                      <div role="group" aria-label={`Grupos que recebem ${t.title}`}>
                        <p className="mb-1 text-[12px] text-zinc-400">{forums.length > 0 ? "Enviar também para" : "Enviar para"}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {plain.length > 1 && (() => {
                            const all = plain.every((g) => keys.includes(g.id));
                            return <button type="button" aria-pressed={all} onClick={() => onChange(plain.reduce((acc, g) => setTopicLink(acc, t, g.id, all ? null : g.id), value))} className={pill(all)}>Todos ({plain.length})</button>;
                          })()}
                          {plain.map((g) => {
                            const on = keys.includes(g.id);
                            return <button key={g.id} type="button" aria-pressed={on} onClick={() => onChange(setTopicLink(value, t, g.id, on ? null : g.id))} className={pill(on)}>{g.title}</button>;
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
