/**
 * Repost automático: regras de um post (sem banco e sem Telegram; usado pelo painel e pelo motor).
 * A legenda chega em HTML do Telegram (<b>, <a href>…) para manter a formatação e os links escondidos.
 */

export type RepostChat = {
  id: string;
  accessHash?: string | null;
  kind: "channel" | "chat" | "user";
  title: string;
  username?: string | null;
  /** Supergrupo com tópicos */
  forum?: boolean;
  /** Só em destino: em qual tópico postar (sem isso, vai no Geral) */
  topic?: { id: number; title: string } | null;
};

/** O tópico "Geral" de todo supergrupo */
export const GENERAL_TOPIC = 1;

/** Um tópico da origem: o que pegar dele e para onde mandar */
export type RepostTopic = {
  id: number;
  title: string;
  photos: boolean;
  videos: boolean;
  documents: boolean;
  text: boolean;
  /** Chaves (destKey) dos destinos deste tópico; null = todos os destinos do repost */
  dests: string[] | null;
};

/** O mesmo grupo pode ser destino mais de uma vez, um para cada tópico dele */
export const destKey = (d: Pick<RepostChat, "id" | "topic">) => (d.topic && d.topic.id !== GENERAL_TOPIC ? `${d.id}:${d.topic.id}` : d.id);

export type RepostOptions = {
  photos: boolean;
  videos: boolean;
  documents: boolean;
  text: boolean;
  /** Pula o post inteiro se a legenda tiver estes termos */
  excludeTerms: string[];
  excludeMode: "any" | "all";
  /** Troca exata de um texto por outro (link, @, chave Pix, nome…) */
  replacements: { from: string; to: string }[];
  /** Todo link que sobrar vira este (vazio = não mexe) */
  allLinksTo: string;
  /** Todo @ que sobrar vira este (vazio = não mexe) */
  allMentionsTo: string;
  /** Apaga as linhas que tiverem estes textos */
  removeLines: string[];
  footerMode: "off" | "append" | "prepend" | "replace";
  footerText: string;
  /** Respiro entre um destino e outro, em segundos */
  delaySec: number;
  /** Posts de venda (Pix, preço, "compre"…) da origem */
  salesMode: "forward" | "block" | "strip";
  salesTerms: string[];
  /** Por onde começa: só os novos, de onde o destino parou, todo o histórico ou as últimas N mídias */
  historyMode: "new" | "resume" | "all" | "last";
  historyCount: number;
  /** No histórico completo: pula as N primeiras mídias (as mais antigas) */
  skipFirst: number;
  /** Supergrupo: só estes tópicos, cada um com seu filtro e destinos. Vazio = o grupo todo */
  topics: RepostTopic[];
  /** Criado em "Ligar tópicos": cada tópico aponta direto para quem recebe */
  linked: boolean;
  /** Não manda o que já está no destino (com histórico, compara tudo antes de começar) */
  checkDest: boolean;
  /** Pausa a conta a cada N mensagens enviadas (até 600)… */
  batchSize: number;
  /** …por estes minutos (nunca menos de 35) */
  pauseMin: number;
};

export const MAX_BATCH = 600;
export const MIN_PAUSE = 35;

export const DEFAULT_SALES_TERMS = ["pix", "r$", "compre", "comprovante", "combo"];

export const DEFAULT_OPTIONS: RepostOptions = {
  photos: true,
  videos: true,
  documents: false,
  text: false,
  excludeTerms: [],
  excludeMode: "any",
  replacements: [],
  allLinksTo: "",
  allMentionsTo: "",
  removeLines: [],
  footerMode: "off",
  footerText: "",
  delaySec: 2,
  salesMode: "block",
  salesTerms: DEFAULT_SALES_TERMS,
  historyMode: "new",
  historyCount: 100,
  skipFirst: 0,
  topics: [],
  linked: false,
  checkDest: true,
  batchSize: MAX_BATCH,
  pauseMin: MIN_PAUSE,
};

const int = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

const lines = (v: unknown) =>
  (Array.isArray(v) ? v : [])
    .map((x) => String(x ?? "").trim())
    .filter(Boolean)
    .slice(0, 50);

function normalizeTopics(raw: unknown): RepostTopic[] {
  const seen = new Map<number, RepostTopic>();
  for (const t of (Array.isArray(raw) ? raw : []) as Partial<RepostTopic>[]) {
    const id = Math.floor(Number(t?.id));
    if (!(id > 0) || seen.size >= 300) continue;
    seen.set(id, {
      id,
      title: String(t.title ?? "").slice(0, 200),
      photos: Boolean(t.photos),
      videos: Boolean(t.videos),
      documents: Boolean(t.documents),
      text: Boolean(t.text),
      dests: Array.isArray(t.dests) ? [...new Set(t.dests.map(String))].slice(0, 200) : null,
    });
  }
  return [...seen.values()];
}

/** Para onde vai um post deste tópico e quais mídias valem. null = tópico não escolhido. */
export function topicRoute<D extends Pick<RepostChat, "id" | "topic">>(
  opts: RepostOptions,
  topicId: number,
  dests: D[],
): { types: Pick<RepostOptions, "photos" | "videos" | "documents" | "text">; dests: D[] } | null {
  if (!opts.topics.length) return { types: opts, dests };
  const t = opts.topics.find((x) => x.id === topicId);
  if (!t) return null;
  const only = t.dests;
  return { types: t, dests: only ? dests.filter((d) => only.includes(destKey(d))) : dests };
}

/** Problema na escolha dos tópicos, ou null */
export function topicsError(opts: RepostOptions, dests: RepostChat[]): string | null {
  for (const t of opts.topics) {
    if (!t.photos && !t.videos && !t.documents && !t.text) return `Marque o que pegar do tópico "${t.title}".`;
    if (!topicRoute(opts, t.id, dests)?.dests.length) return `Escolha para onde vai o tópico "${t.title}".`;
  }
  return null;
}

/** Chave de um tópico dentro de um grupo de destino (o Geral é o próprio grupo) */
export const linkKey = (chatId: string, topicId: number) => (topicId === GENERAL_TOPIC ? chatId : `${chatId}:${topicId}`);

/** Liga um tópico da origem a um grupo (ou tópico dele). key null = desliga. Sem destino, o tópico sai da lista. */
export function setTopicLink(topics: RepostTopic[], from: { id: number; title: string }, chatId: string, key: string | null): RepostTopic[] {
  const cur = topics.find((t) => t.id === from.id);
  const dests = [...(cur?.dests ?? []).filter((k) => k !== chatId && !k.startsWith(`${chatId}:`)), ...(key ? [key] : [])];
  if (!dests.length) return topics.filter((t) => t.id !== from.id);
  if (cur) return topics.map((t) => (t.id === from.id ? { ...t, dests } : t));
  return [...topics, { id: from.id, title: from.title, photos: true, videos: true, documents: false, text: false, dests }];
}

const nameKey = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Palavras do nome, sem o plural ("DUBLADOS" = "DUBLADO") */
const nameWords = (s: string) => nameKey(s).split(" ").filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));

/**
 * Pares de tópicos com o mesmo nome (sem ligar para acento, maiúscula, emoji e plural) ou com um nome
 * dentro do outro ("REELS ASIÁTICOS" e "ASIATICOS"). Só liga quando não há dúvida: um para um.
 */
export function matchTopicsByName<T extends { id: number; title: string }>(from: T[], to: T[]): [T, T][] {
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((w, i) => w === b[i]);
  const inside = (a: string[], b: string[]) => a.every((w) => b.includes(w)) || b.every((w) => a.includes(w));
  const pairs: [T, T][] = [];
  for (const like of [same, inside]) {
    const left = from.filter((f) => nameWords(f.title).length && !pairs.some(([a]) => a === f));
    const right = to.filter((t) => nameWords(t.title).length && !pairs.some(([, b]) => b === t));
    const hits = (x: T, list: T[]) => list.filter((y) => like(nameWords(x.title), nameWords(y.title)));
    pairs.push(...left.flatMap((f) => {
      const [t, more] = hits(f, right);
      return t && !more && hits(t, left).length === 1 ? [[f, t] as [T, T]] : [];
    }));
  }
  return pairs;
}

/** Monta a lista de destinos do repost a partir das ligações */
export function linkedDests(topics: RepostTopic[], groups: RepostChat[], titleOf: (chatId: string, topicId: number) => string | undefined): RepostChat[] {
  const keys = [...new Set(topics.flatMap((t) => t.dests ?? []))];
  return keys.flatMap((k) => {
    const [chatId, topicId] = k.split(":");
    const g = groups.find((x) => x.id === chatId);
    if (!g) return [];
    return [{ ...g, topic: topicId ? { id: Number(topicId), title: titleOf(chatId, Number(topicId)) ?? "Tópico" } : null }];
  });
}

/** Normaliza o que vem do painel ou do banco */
export function normalizeOptions(raw: unknown): RepostOptions {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<RepostOptions>;
  const reps = (Array.isArray(o.replacements) ? o.replacements : [])
    .map((r) => ({ from: String(r?.from ?? "").slice(0, 500), to: String(r?.to ?? "").slice(0, 500) }))
    .filter((r) => r.from.trim())
    .slice(0, 50);
  return {
    photos: o.photos ?? DEFAULT_OPTIONS.photos,
    videos: o.videos ?? DEFAULT_OPTIONS.videos,
    documents: o.documents ?? DEFAULT_OPTIONS.documents,
    text: o.text ?? DEFAULT_OPTIONS.text,
    excludeTerms: lines(o.excludeTerms),
    excludeMode: o.excludeMode === "all" ? "all" : "any",
    replacements: reps,
    allLinksTo: String(o.allLinksTo ?? "").trim().slice(0, 300),
    allMentionsTo: String(o.allMentionsTo ?? "").trim().replace(/^@+/, "").slice(0, 64),
    removeLines: lines(o.removeLines),
    footerMode: (["off", "append", "prepend", "replace"] as const).includes(o.footerMode as never) ? (o.footerMode as RepostOptions["footerMode"]) : "off",
    footerText: String(o.footerText ?? "").slice(0, 2000),
    delaySec: Math.min(30, Math.max(1, Number(o.delaySec) || DEFAULT_OPTIONS.delaySec)),
    salesMode: o.salesMode === "forward" || o.salesMode === "strip" ? o.salesMode : "block",
    salesTerms: Array.isArray(o.salesTerms) ? lines(o.salesTerms) : DEFAULT_SALES_TERMS,
    historyMode: o.historyMode === "all" || o.historyMode === "last" || o.historyMode === "resume" ? o.historyMode : "new",
    historyCount: int(o.historyCount, 1, 100_000, DEFAULT_OPTIONS.historyCount),
    skipFirst: int(o.skipFirst, 0, 1_000_000, 0),
    topics: normalizeTopics(o.topics),
    linked: o.linked === true,
    checkDest: o.historyMode === "resume" || (o.checkDest ?? DEFAULT_OPTIONS.checkDest),
    batchSize: int(o.batchSize, 10, MAX_BATCH, MAX_BATCH),
    pauseMin: int(o.pauseMin, MIN_PAUSE, 1440, MIN_PAUSE),
  };
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Texto visível de um HTML do Telegram (para os filtros) */
export const plainText = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

/** O post deve ser pulado pelos termos? */
export function isExcluded(opts: RepostOptions, html: string): string | null {
  if (!opts.excludeTerms.length) return null;
  const text = plainText(html).toLowerCase();
  const hits = opts.excludeTerms.filter((t) => text.includes(t.toLowerCase()));
  if (opts.excludeMode === "all" ? hits.length === opts.excludeTerms.length : hits.length > 0) return hits.join(", ");
  return null;
}

/** É post de venda? Devolve os termos achados (ou null). */
export function salesHit(opts: RepostOptions, html: string): string | null {
  if (!opts.salesTerms.length) return null;
  const text = plainText(html).toLowerCase();
  const hits = opts.salesTerms.filter((t) => text.includes(t.toLowerCase()));
  return hits.length ? hits.join(", ") : null;
}

/** O que fazer com o post: pular (motivo) ou a legenda final. */
export function decidePost(opts: RepostOptions, html: string, textOnly: boolean): { skip: string | null; caption: string } {
  const excluded = isExcluded(opts, html);
  if (excluded) return { skip: `Pulado: tem "${excluded}"`, caption: "" };
  const sale = opts.salesMode === "forward" ? null : salesHit(opts, html);
  if (sale && (opts.salesMode === "block" || textOnly)) return { skip: `Post de venda bloqueado (${sale})`, caption: "" };
  return { skip: null, caption: applyCaption(opts, sale ? "" : html) };
}

const LINK_RE = /(?:https?:\/\/|www\.|t\.me\/)[^\s<>"']+/gi;
const MENTION_RE = /(^|[\s(>])@([A-Za-z][A-Za-z0-9_]{3,31})\b/g;

/** Aplica trocas, links, @, linhas apagadas e a mensagem padrão. Devolve HTML. */
export function applyCaption(opts: RepostOptions, html: string): string {
  let out = html || "";

  // 1) linhas apagadas (compara com o texto visível da linha)
  if (opts.removeLines.length) {
    out = out
      .split("\n")
      .filter((line) => {
        const t = plainText(line).toLowerCase();
        return !opts.removeLines.some((r) => t.includes(r.toLowerCase()));
      })
      .join("\n");
  }

  // 2) trocas exatas (no texto e nos links escondidos)
  for (const r of opts.replacements) {
    const from = escapeHtml(r.from);
    out = out.replace(new RegExp(escapeRe(from), "g"), escapeHtml(r.to));
    if (from !== r.from) out = out.split(r.from).join(r.to);
  }

  // 3) todo link que sobrar
  if (opts.allLinksTo) {
    const to = opts.allLinksTo;
    out = out.replace(/<a\s+href="[^"]*"/gi, `<a href="${escapeHtml(to)}"`);
    out = out.replace(/(^|>)([^<]*)/g, (_m, a: string, txt: string) => a + txt.replace(LINK_RE, escapeHtml(to)));
  }

  // 4) todo @ que sobrar
  if (opts.allMentionsTo) {
    const to = opts.allMentionsTo.replace(/^@?/, "@");
    out = out.replace(/(^|>)([^<]*)/g, (_m, a: string, txt: string) => a + txt.replace(MENTION_RE, (_x, pre: string) => `${pre}${to}`));
  }

  out = out.replace(/\n{3,}/g, "\n\n").trim();

  // 5) mensagem padrão
  const footer = escapeHtml(opts.footerText.trim());
  if (footer && opts.footerMode !== "off") {
    if (opts.footerMode === "replace") out = footer;
    else if (opts.footerMode === "append") out = out ? `${out}\n\n${footer}` : footer;
    else out = out ? `${footer}\n\n${out}` : footer;
  }
  return out;
}

/** Para o "Testar regras" do painel: recebe texto comum e mostra como sai. */
export function previewRules(opts: RepostOptions, text: string): { skipped: string | null; result: string } {
  const html = escapeHtml(text || "");
  const d = decidePost(opts, html, false);
  return { skipped: d.skip, result: d.skip ? "" : plainText(d.caption) };
}

/** Limites do Telegram: legenda de mídia 1024 caracteres, mensagem 4096 */
export const CAPTION_LIMIT = 1024;
export const MESSAGE_LIMIT = 4096;
