/**
 * Repost: não repetir o que já está no destino, continuar de onde parou e pausar a cada lote.
 * Sem banco e sem Telegram (usado pelo painel, pelo motor e pelos testes).
 */
import { destKey, type RepostChat, type RepostOptions } from "./rules";

// ── Reconhecer o mesmo post nos dois lados ─────────────────────────────────

export type PostItem = {
  kind: "photo" | "video" | "document" | "text";
  /** Código do arquivo no Telegram: não muda quando a mídia é encaminhada ou copiada */
  mediaId?: string;
  size?: number;
  duration?: number;
  name?: string;
  /** Texto visível (só importa em post só de texto) */
  text?: string;
  /** O mesmo texto depois das trocas do repost (é assim que ele fica no destino) */
  sent?: string;
};

const textKey = (s: string) => `t:${s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()}`;

/** Sinais que identificam um item. Basta um igual para ser o mesmo. */
export function itemKeys(i: PostItem): string[] {
  if (i.kind === "text") return [i.text, i.sent].flatMap((s) => (s?.trim() ? [textKey(s)] : []));
  const keys = i.mediaId ? [`m:${i.mediaId}`] : [];
  // Baixado e enviado de novo ganha outro código, mas o arquivo tem exatamente o mesmo tamanho (foto não: o Telegram recomprime)
  if (i.kind === "video" && i.size && i.duration) keys.push(`v:${i.size}:${Math.round(i.duration)}`);
  if (i.kind === "document" && i.size && i.name) keys.push(`d:${i.size}:${i.name.toLowerCase()}`);
  return keys;
}

export function addItems(set: Set<string>, items: PostItem[]) {
  for (const i of items) for (const k of itemKeys(i)) set.add(k);
}

/** Posições dos itens do post que ainda não estão no destino. Vazio = o post já está lá. */
export function missingItems(items: PostItem[], has: Set<string>): number[] {
  const missing = items.map((i, n) => (itemKeys(i).some((k) => has.has(k)) ? -1 : n)).filter((n) => n >= 0);
  // vídeo com capa: se todos os vídeos já estão lá, a capa sozinha não vai de novo
  const isMain = (i: PostItem) => i.kind === "video" || i.kind === "document";
  if (items.some(isMain) && !missing.some((n) => isMain(items[n]))) return [];
  return missing;
}

// ── Verificação: comparar origem e destino antes de enviar ─────────────────

/** Uma ligação (tópico da origem → destino) depois de comparada */
export type CheckPair = {
  topic: number;
  dest: string;
  /** Posts da origem que já estão no destino */
  have: number;
  /** Último post da origem encontrado no destino (0 = nenhum) */
  resume: number;
  /** Faltam depois desse ponto: posts e mensagens (álbum conta cada mídia) */
  after: number;
  afterMsgs: number;
  /** Faltam antes desse ponto (ficaram para trás) */
  gaps: number;
  gapMsgs: number;
  /** Quanto conteúdo o destino já tem, igual ou não (0 = vazio) */
  there: number;
};

/** Repost do grupo todo não separa por tópico */
export const pairTopic = (o: RepostOptions, topicId: number) => (o.topics.length ? topicId : 0);
export const pairKey = (topic: number, dest: string) => `${topic}>${dest}`;

type Working = CheckPair & { pending: [id: number, msgs: number][]; planned: Set<string> };

export class CheckPlan {
  private pairs = new Map<string, Working>();

  constructor(private options: RepostOptions) {}

  private pair(topic: number, dest: string): Working {
    const k = pairKey(topic, dest);
    let p = this.pairs.get(k);
    if (!p) this.pairs.set(k, (p = { topic, dest, have: 0, resume: 0, after: 0, afterMsgs: 0, gaps: 0, gapMsgs: 0, there: 0, pending: [], planned: new Set() }));
    return p;
  }

  /** Garante que a ligação apareça no resultado mesmo sem nenhum post */
  touch(topicId: number, dests: Pick<RepostChat, "id" | "topic">[]) {
    for (const d of dests) this.pair(pairTopic(this.options, topicId), destKey(d));
  }

  /** Posts na ordem da origem. `blocked` = os filtros não deixam passar (mas serve para achar onde parou). */
  add(post: { id: number; topicId: number; items: PostItem[]; blocked: boolean }, dests: Pick<RepostChat, "id" | "topic">[], has: (dest: string) => Set<string>) {
    for (const d of dests) {
      const key = destKey(d);
      const p = this.pair(pairTopic(this.options, post.topicId), key);
      const missing = missingItems(post.items, has(key));
      if (!missing.length) {
        p.have++;
        p.resume = Math.max(p.resume, post.id);
        continue;
      }
      if (post.blocked) continue;
      // o mesmo post repetido na origem só vai uma vez
      const items = missing.map((n) => post.items[n]);
      const fresh = missingItems(items, p.planned);
      if (!fresh.length) continue;
      addItems(p.planned, items);
      p.pending.push([post.id, fresh.length]);
    }
  }

  result(there: (dest: string) => number = () => 0): CheckPair[] {
    return [...this.pairs.values()].map(({ pending, ...rest }) => {
      const p: CheckPair = { topic: rest.topic, dest: rest.dest, have: rest.have, resume: rest.resume, after: 0, afterMsgs: 0, gaps: 0, gapMsgs: 0, there: there(rest.dest) };
      for (const [id, msgs] of pending) {
        if (id > p.resume) {
          p.after++;
          p.afterMsgs += msgs;
        } else {
          p.gaps++;
          p.gapMsgs += msgs;
        }
      }
      return p;
    });
  }
}

// ── Estado do repost (guardado dentro de options.run) ──────────────────────

export type RepostRun = {
  /** Muda quando o repost recomeça; o motor não grava nada em cima de um recomeço */
  epoch: string;
  /** check = comparando; ready = ficou em dúvida e espera o vendedor; go = enviando */
  phase: "check" | "ready" | "go";
  progress: string | null;
  report: CheckPair[];
  /** Post da origem em que a verificação começou (-1 = desde o primeiro) */
  start: number;
  /** continue = só depois do último encontrado; gaps = tudo o que falta */
  from: "continue" | "gaps";
  /** Mensagens enviadas desde a última pausa */
  count: number;
  lastSendAt: string | null;
  pauseUntil: string | null;
  pauseReason: "batch" | "telegram" | null;
};

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

export function normalizeRun(options: unknown): RepostRun {
  const r = ((options as { run?: unknown } | null)?.run ?? {}) as Partial<RepostRun>;
  return {
    epoch: String(r.epoch ?? ""),
    phase: r.phase === "check" || r.phase === "ready" ? r.phase : "go",
    progress: r.progress ? String(r.progress).slice(0, 200) : null,
    report: (Array.isArray(r.report) ? r.report : []).map((p) => ({
      topic: num(p?.topic),
      dest: String(p?.dest ?? ""),
      have: num(p?.have),
      resume: num(p?.resume),
      after: num(p?.after),
      afterMsgs: num(p?.afterMsgs),
      gaps: num(p?.gaps),
      gapMsgs: num(p?.gapMsgs),
      there: num(p?.there),
    })),
    start: num(r.start),
    from: r.from === "gaps" ? "gaps" : "continue",
    count: Math.max(0, num(r.count)),
    lastSendAt: iso(r.lastSendAt),
    pauseUntil: iso(r.pauseUntil),
    pauseReason: r.pauseReason === "telegram" ? "telegram" : r.pauseReason === "batch" ? "batch" : null,
  };
}

/**
 * O destino já tem conteúdo e nada dele bate com a origem: pode ser o tópico errado, ou fotos reenviadas
 * que não dá para reconhecer. Só neste caso o envio espera o vendedor conferir.
 */
export const isDoubtful = (p: CheckPair) => p.have === 0 && p.after > 0 && p.there > 4;

/** Com mensagens antigas para trazer, compara com o destino antes de enviar */
export const needsCheck = (o: RepostOptions) => o.checkDest && o.historyMode !== "new";

/** O que muda no estado quando o repost (re)começa. O contador do lote continua. */
export const restartRun = (o: RepostOptions, epoch: string) => ({
  epoch,
  phase: needsCheck(o) ? "check" : "go",
  progress: null,
  report: [],
  start: 0,
  from: o.historyMode === "resume" ? "continue" : "gaps",
});

/** Mudou algo que torna a verificação antiga inválida? */
export function checkChanged(a: { options: RepostOptions; dests: RepostChat[] }, b: { options: RepostOptions; dests: RepostChat[] }) {
  const sign = (x: typeof a) =>
    JSON.stringify([
      needsCheck(x.options),
      x.dests.map(destKey).sort(),
      x.options.topics.map((t) => [t.id, t.photos, t.videos, t.documents, t.text, t.dests && [...t.dests].sort()]).sort(),
      x.options.topics.length ? null : [x.options.photos, x.options.videos, x.options.documents, x.options.text],
    ]);
  return sign(a) !== sign(b);
}

/** Este destino recebe este post? (quem continua de onde parou ignora o que veio antes) */
export function afterResume(run: RepostRun, o: RepostOptions, topicId: number, dest: string, postId: number) {
  if (!needsCheck(o) || run.from === "gaps") return true;
  const p = run.report.find((x) => x.topic === pairTopic(o, topicId) && x.dest === dest);
  return postId > (p?.resume ?? 0);
}

/** De onde ler a origem depois do "pode começar" */
export function readFrom(run: RepostRun): number {
  if (run.from === "gaps" || !run.report.length) return run.start || -1;
  const first = Math.min(...run.report.map((p) => p.resume));
  return Math.max(run.start, first) || -1;
}

// ── Lote e pausa ───────────────────────────────────────────────────────────

export type SendWindow = { count: number; lastAt: number; until: number };

/** Pode mandar mais n mensagens agora? Se bater o limite, já marca até quando pausar. */
export function takeSlot(w: SendWindow, o: Pick<RepostOptions, "batchSize" | "pauseMin">, n: number, now: number): "ok" | "wait" | "pause" {
  if (w.until > now) return "wait";
  const pause = o.pauseMin * 60_000;
  // acabou a pausa, ou a conta já descansou esse tempo sozinha: começa outro lote
  if (w.until || (w.lastAt && now - w.lastAt >= pause)) {
    w.until = 0;
    w.count = 0;
  }
  if (w.count > 0 && w.count + n > o.batchSize) {
    w.until = now + pause;
    return "pause";
  }
  w.count += n;
  w.lastAt = now;
  return "ok";
}

/** Tempo aproximado para mandar n mensagens, em minutos */
export const estimateMinutes = (o: RepostOptions, msgs: number) => Math.ceil((msgs * (o.delaySec + 1)) / 60) + Math.floor(Math.max(0, msgs - 1) / o.batchSize) * o.pauseMin;
