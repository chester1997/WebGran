/** O motor inteiro contra um Telegram simulado (nada sai para a rede nem para o banco) */
import bigInt from "big-integer";
import { Api } from "telegram";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ sets: [] as Record<string, unknown>[], logs: [] as Record<string, unknown>[] }));
vi.mock("@/db", () => ({
  db: {
    update: () => ({ set: (v: Record<string, unknown>) => ({ where: async () => void db.sets.push(v) }) }),
    insert: () => ({ values: async (v: Record<string, unknown>) => void db.logs.push(v) }),
  },
}));
vi.mock("@/lib/plans/plan-service", () => ({ storeLocked: async () => [] }));

import { forTests } from "../../../../workers/repost/index";
import { normalizeOptions, type RepostChat } from "../rules";
import { normalizeRun, restartRun } from "../run";

const SRC = "100";
const DST = "200";
type Msg = { id: number; topic: number; media: string; group?: string };

const build = (chat: string, m: Msg) =>
  new Api.Message({
    id: m.id,
    peerId: new Api.PeerChannel({ channelId: bigInt(chat) }),
    date: 1_700_000_000,
    message: "",
    ...(m.group ? { groupedId: bigInt(m.group) } : {}),
    ...(m.topic > 1 ? { replyTo: new Api.MessageReplyHeader({ forumTopic: true, replyToMsgId: m.topic }) } : {}),
    media: new Api.MessageMediaDocument({
      document: new Api.Document({ id: bigInt(m.media), accessHash: bigInt(1), fileReference: Buffer.from("x"), date: 0, mimeType: "video/mp4", size: bigInt(1000 + Number(m.media)), dcId: 1, attributes: [new Api.DocumentAttributeVideo({ duration: 10, w: 1, h: 1 })] }),
    }),
  });

class FakeTelegram {
  chats: Record<string, Msg[]> = { [SRC]: [], [DST]: [] };
  sent = 0;
  /** erro a lançar na próxima chamada de envio; `after` = o post chega e só depois dá erro */
  fail: { error: Error; after?: boolean } | null = null;
  /** leituras do grupo inteiro (sem tópico), por grupo */
  whole: Record<string, number> = {};
  /** mensagens que o Telegram diz ter no tópico (padrão: as que existem) */
  claims: number | null = null;
  hideInTopic = 0;
  private list(peer: Api.InputPeerChannel, o: { minId?: number; offsetId?: number; limit?: number; reverse?: boolean; replyTo?: number }) {
    const id = String(peer.channelId);
    if (!o.replyTo) this.whole[id] = (this.whole[id] ?? 0) + Math.min(o.limit ?? Infinity, this.chats[id].filter((m) => m.id > (o.minId ?? 0)).length);
    const all = this.chats[id].filter((m) => m.id > (o.minId ?? 0) && (!o.offsetId || m.id < o.offsetId) && (!o.replyTo || (m.topic === o.replyTo && m.id !== this.hideInTopic))).sort((a, b) => (o.reverse ? a.id - b.id : b.id - a.id));
    return all.slice(0, o.limit ?? all.length).map((m) => build(id, m));
  }
  async getMessages(peer: Api.InputPeerChannel, o: object) {
    const { replyTo, offsetId, minId } = o as { replyTo?: number; offsetId?: number; minId?: number };
    // igual à biblioteca: sem espaço entre os dois limites, ela quebra em vez de devolver vazio
    if (offsetId && minId && offsetId - minId <= 1) throw new Error("Request not set yet");
    const all = this.chats[String(peer.channelId)].filter((m) => !replyTo || m.topic === replyTo).length;
    return Object.assign(this.list(peer, o), { total: this.claims ?? all });
  }
  async *iterMessages(peer: Api.InputPeerChannel, o: object) {
    yield* this.list(peer, o);
  }
  async invoke(req: Api.messages.SendMedia | Api.messages.SendMultiMedia) {
    const f = this.fail;
    this.fail = null;
    if (f && !f.after) throw f.error;
    const medias = req instanceof Api.messages.SendMultiMedia ? req.multiMedia.map((x) => x.media) : [req.media];
    const topic = (req.replyTo as Api.InputReplyToMessage | undefined)?.replyToMsgId ?? 1;
    const list = this.chats[String((req.peer as Api.InputPeerChannel).channelId)];
    for (const m of medias) {
      this.sent++;
      list.push({ id: Math.max(0, ...list.map((x) => x.id)) + 1, topic, media: String(((m as Api.InputMediaDocument).id as Api.InputDocument).id) });
    }
    if (f) throw f.error;
  }
}

const dest = (topic: number): RepostChat => ({ id: DST, kind: "channel", title: "Destino", forum: true, topic: { id: topic, title: `T${topic}` } });
const topic = (id: number, to: number) => ({ id, title: `O${id}`, photos: true, videos: true, dests: [`${DST}:${to}`] });

let epoch = 0;
function setup(tg: FakeTelegram, extra: object = {}) {
  const options = normalizeOptions({ historyMode: "resume", linked: true, topics: [topic(2, 21), topic(3, 31)], ...extra });
  const rule = { id: "r", storeId: "s", accountId: "a", source: { id: SRC, kind: "channel" as const, title: "Origem", forum: true }, dests: [dest(21), dest(31)], options, run: normalizeRun({ run: restartRun(options, `e${++epoch}`) }), lastMessageId: 0 };
  const conn = { accountId: "a", sessionEnc: "", client: tg as never, rules: new Map([["r", rule]]), chain: Promise.resolve(), pending: new Map(), queued: new Set<string>(), index: new Map(), window: { count: 0, lastAt: 0, until: 0 } };
  forTests.conns.clear();
  forTests.conns.set("a", conn);
  return { rule, conn };
}
/** Faz o motor trabalhar até não ter mais o que fazer */
const work = async (s: ReturnType<typeof setup>, rounds = 12) => {
  for (let i = 0; i < rounds; i++) {
    const p = forTests.checkRule(s.conn, s.rule);
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    await p;
    if (s.conn.window.until > Date.now()) return;
  }
};
const inTopic = (tg: FakeTelegram, t: number) => tg.chats[DST].filter((m) => m.topic === t).map((m) => m.media);
const noRepeats = (tg: FakeTelegram) => [21, 31].every((t) => new Set(inTopic(tg, t)).size === inTopic(tg, t).length);

/** Origem: ids 11, 12, 13… alternando entre os tópicos 2 e 3; a mídia tem o mesmo número do post */
const source = (n: number): Msg[] => Array.from({ length: n }, (_, i) => ({ id: 11 + i, topic: 2 + (i % 2), media: String(11 + i) }));

describe("motor do repost", () => {
  let tg: FakeTelegram;
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    db.sets.length = 0;
    db.logs.length = 0;
    tg = new FakeTelegram();
    tg.chats[SRC] = source(20);
    // já encaminhado por fora: 11 e 13 no tópico 21 (faltou o 15 e foi o 17); 12 e 14 no 31
    tg.chats[DST] = [["11", 21], ["13", 21], ["17", 21], ["12", 31], ["14", 31]].map(([media, t], i) => ({ id: 500 + i, topic: Number(t), media: String(media) }));
  });

  it("verifica tudo antes do primeiro envio e depois começa sozinho", async () => {
    const s = setup(tg);
    await work(s, 1);
    expect(tg.sent).toBe(0);
    expect(s.rule.run.phase).toBe("go");
    expect(s.rule.run.report).toMatchObject([
      { topic: 2, dest: `${DST}:21`, have: 3, resume: 17, after: 6, gaps: 1 },
      { topic: 3, dest: `${DST}:31`, have: 2, resume: 14, after: 8, gaps: 0 },
    ]);
  });

  it("lê só os tópicos escolhidos, nunca o supergrupo inteiro", async () => {
    // 3 mil mensagens de outros tópicos dos dois lados, antes, no meio e depois
    const noise = (from: number, t: number) => Array.from({ length: 1000 }, (_, i) => ({ id: from + i, topic: t, media: String(90_000 + from + i) }));
    const lgbt = Array.from({ length: 450 }, (_, i) => ({ id: 2000 + i * 3, topic: 2, media: String(i + 1) }));
    tg.chats[SRC] = [...noise(1, 9), ...lgbt, ...noise(5000, 9), { id: 6500, topic: 2, media: "999" }, ...noise(7000, 8)];
    tg.chats[DST] = [...noise(1, 77), ...lgbt.slice(0, 250).map((m, i) => ({ id: 3000 + i, topic: 21, media: m.media })), ...noise(5000, 77)];
    const s = setup(tg, { topics: [topic(2, 21)] });
    s.rule.dests = [dest(21)];
    await work(s, 1);
    expect(s.rule.run).toMatchObject({ phase: "go", report: [{ have: 250, after: 201, gaps: 0 }] });
    expect(tg.whole).toEqual({});
    await work(s, 20);
    expect(inTopic(tg, 21)).toEqual([...lgbt.map((m) => m.media), "999"]);
    expect(tg.whole[DST]).toBeUndefined();
    expect(tg.whole[SRC]).toBeLessThan(1500);
    expect(s.rule.lastMessageId).toBe(7999);
    // em dia: segue com os posts novos
    tg.chats[SRC].push({ id: 9000, topic: 9, media: "5555" }, { id: 9001, topic: 2, media: "6666" });
    await work(s, 2);
    expect(inTopic(tg, 21).at(-1)).toBe("6666");
    expect(noRepeats(tg)).toBe(true);
  });

  it("confere o destino de novo quando os posts novos vêm logo depois do último lido", async () => {
    const s = setup(tg, { topics: [topic(2, 21)], batchSize: 10 });
    s.rule.dests = [dest(21)];
    for (let i = 0; i < 6; i++) {
      await work(s, 2);
      tg.chats[SRC].push({ id: 100 + i, topic: 2, media: String(100 + i) });
      await vi.advanceTimersByTimeAsync(40 * 60_000);
    }
    await work(s, 3);
    expect(inTopic(tg, 21).slice(-6)).toEqual(["100", "101", "102", "103", "104", "105"]);
    expect(db.sets.some((x) => String(x.lastError ?? "").includes("Request not set"))).toBe(false);
    expect(noRepeats(tg)).toBe(true);
  });

  it("dois tópicos atrasados em ritmos diferentes: nada fica para trás", async () => {
    const a = Array.from({ length: 330 }, (_, i) => ({ id: 1000 + i, topic: 2, media: String(i + 1) }));
    const b = Array.from({ length: 130 }, (_, i) => ({ id: 1001.5 + i * 20, topic: 3, media: String(5000 + i) })).map((m) => ({ ...m, id: Math.floor(m.id) + 10_000 }));
    tg.chats[SRC] = [...a, ...b.map((m, i) => ({ ...m, id: 1330 + i }))];
    tg.chats[DST] = [];
    const s = setup(tg, { batchSize: 600 });
    await work(s, 25);
    expect(inTopic(tg, 21)).toEqual(a.map((m) => m.media));
    expect(inTopic(tg, 31)).toEqual(b.map((m) => m.media));
  });

  it("se o Telegram entregar o tópico pela metade, confere no grupo inteiro e não repete", async () => {
    tg.claims = 500;
    tg.hideInTopic = 502; // o post "17" não aparece na leitura do tópico
    const s = setup(tg);
    await work(s, 1);
    expect(tg.whole[DST]).toBeGreaterThan(0);
    expect(s.rule.run.report[0]).toMatchObject({ have: 3, resume: 17 });
    await work(s);
    expect(noRepeats(tg)).toBe(true);
  });

  it("destino com conteúdo e nada igual: não envia, espera o vendedor conferir", async () => {
    for (let i = 0; i < 6; i++) tg.chats[DST].push({ id: 700 + i, topic: 41, media: String(7000 + i) });
    const s = setup(tg, { topics: [topic(2, 21), topic(3, 41)] });
    s.rule.dests = [dest(21), dest(41)];
    await work(s, 4);
    expect(tg.sent).toBe(0);
    expect(s.rule.run.phase).toBe("ready");
    s.rule.run.phase = "go";
    await work(s);
    expect(inTopic(tg, 41)).toHaveLength(16);
  });

  it("tópico de destino vazio recebe tudo, sem perguntar", async () => {
    const s = setup(tg, { topics: [topic(3, 51)] });
    s.rule.dests = [dest(51)];
    await work(s);
    expect(inTopic(tg, 51)).toEqual(["12", "14", "16", "18", "20", "22", "24", "26", "28", "30"]);
  });

  it("continua de onde cada tópico parou, no tópico certo e sem repetir", async () => {
    const s = setup(tg);
    await work(s, 1);
    await work(s);
    expect(inTopic(tg, 21)).toEqual(["11", "13", "17", "19", "21", "23", "25", "27", "29"]);
    expect(inTopic(tg, 31)).toEqual(["12", "14", "16", "18", "20", "22", "24", "26", "28", "30"]);
    // depois segue ao vivo
    tg.chats[SRC].push({ id: 40, topic: 2, media: "40" });
    await work(s, 2);
    expect(inTopic(tg, 21).at(-1)).toBe("40");
    expect(noRepeats(tg)).toBe(true);
  });

  it("pode mandar também o que ficou para trás", async () => {
    const s = setup(tg);
    await work(s);
    Object.assign(s.rule.run, { epoch: "outro", from: "gaps" }); // "Enviar também"
    s.rule.lastMessageId = 0;
    await work(s);
    expect(inTopic(tg, 21)).toContain("15");
    expect(inTopic(tg, 21)).toHaveLength(10);
    expect(noRepeats(tg)).toBe(true);
  });

  it("o que a outra automação mandou depois da verificação também não repete", async () => {
    const s = setup(tg);
    await work(s, 1);
    tg.chats[DST].push({ id: 900, topic: 21, media: "19" }, { id: 901, topic: 31, media: "16" });
    await work(s);
    expect(noRepeats(tg)).toBe(true);
    expect(inTopic(tg, 21)).toHaveLength(9);
  });

  it("para no limite do lote, descansa e continua sem pular nem repetir", async () => {
    tg.chats[SRC] = source(40);
    const s = setup(tg, { batchSize: 10 });
    await work(s, 1);
    const first = forTests.checkRule(s.conn, s.rule);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await first;
    expect(tg.sent).toBe(10);
    expect(s.conn.window.until - Date.now()).toBeGreaterThan(29 * 60_000);
    await forTests.checkRule(s.conn, s.rule); // no meio da pausa não sai nada
    expect(tg.sent).toBe(10);
    for (let i = 0; i < 8; i++) {
      await vi.advanceTimersByTimeAsync(36 * 60_000);
      await work(s, 1);
    }
    expect(inTopic(tg, 21)).toHaveLength(19); // 20 do tópico menos o 15, que ficou para trás
    expect(inTopic(tg, 31)).toHaveLength(20);
    expect(noRepeats(tg)).toBe(true);
  });

  it("limite do Telegram: espera e volta no mesmo post", async () => {
    const s = setup(tg);
    await work(s, 1);
    tg.fail = { error: Object.assign(new Error("A wait of 900 seconds is required"), { seconds: 900 }) };
    await forTests.checkRule(s.conn, s.rule);
    expect(tg.sent).toBe(0);
    expect(s.conn.window.until - Date.now()).toBe(930_000);
    await vi.advanceTimersByTimeAsync(931_000);
    await work(s);
    expect(inTopic(tg, 31)).toHaveLength(10);
    expect(noRepeats(tg)).toBe(true);
  });

  it("conexão cai depois de o post chegar: confere o destino e não manda de novo", async () => {
    const s = setup(tg);
    await work(s, 1);
    tg.fail = { error: new Error("TIMEOUT"), after: true };
    await work(s);
    expect(inTopic(tg, 31)).toHaveLength(10);
    expect(noRepeats(tg)).toBe(true);
  });

  it("motor reinicia no meio: relê o destino e não repete", async () => {
    const s = setup(tg, { batchSize: 10 });
    await work(s, 1);
    await work(s);
    const again = setup(tg);
    // o banco ficou para trás: volta com o último post antigo
    Object.assign(again.rule, { run: { ...s.rule.run, pauseUntil: null }, lastMessageId: 14 });
    await work(again);
    expect(inTopic(tg, 21)).toHaveLength(9);
    expect(inTopic(tg, 31)).toHaveLength(10);
    expect(noRepeats(tg)).toBe(true);
  });

  it("tópico fechado: não passa por cima, espera e continua", async () => {
    const s = setup(tg);
    await work(s, 1);
    tg.fail = { error: new Error("TOPIC_CLOSED") };
    const p = forTests.checkRule(s.conn, s.rule);
    await vi.advanceTimersByTimeAsync(60_000);
    await p;
    expect(tg.sent).toBe(0);
    expect(s.rule.lastMessageId).toBeLessThan(16);
    await work(s);
    expect(inTopic(tg, 31)).toHaveLength(10);
    expect(noRepeats(tg)).toBe(true);
  });

  it("álbum vai inteiro e conta cada mídia no lote", async () => {
    tg.chats[SRC] = [...source(4), { id: 30, topic: 2, media: "30", group: "7" }, { id: 31, topic: 2, media: "31", group: "7" }, { id: 40, topic: 3, media: "40" }];
    const s = setup(tg);
    await work(s, 1);
    expect(s.rule.run.report[0]).toMatchObject({ after: 1, afterMsgs: 2 });
    await work(s);
    expect(inTopic(tg, 21).slice(-2)).toEqual(["30", "31"]);
    expect(s.conn.window.count).toBe(3);
  });
});
