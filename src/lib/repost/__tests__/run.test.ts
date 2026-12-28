import { describe, expect, it } from "vitest";
import { normalizeOptions } from "../rules";
import { addItems, checkChanged, estimateMinutes, missingItems, needsCheck, normalizeRun, readFrom, restartRun, takeSlot, type PostItem } from "../run";

const video = (id: string, x: Partial<PostItem> = {}): PostItem => ({ kind: "video", mediaId: id, ...x });
const photo = (id: string): PostItem => ({ kind: "photo", mediaId: id });
const setOf = (...items: PostItem[]) => {
  const s = new Set<string>();
  addItems(s, items);
  return s;
};

describe("reconhecer post repetido", () => {
  it("mesmo arquivo do Telegram é o mesmo post", () => {
    expect(missingItems([video("1")], setOf(video("1")))).toEqual([]);
    expect(missingItems([video("2")], setOf(video("1")))).toEqual([0]);
  });
  it("vídeo baixado e enviado de novo é reconhecido pelo tamanho e duração exatos", () => {
    const old = setOf(video("9", { size: 123456, duration: 61.2 }));
    expect(missingItems([video("1", { size: 123456, duration: 61 })], old)).toEqual([]);
    expect(missingItems([video("1", { size: 123457, duration: 61 })], old)).toEqual([0]);
  });
  it("álbum: manda só o que falta, e a capa sozinha não volta", () => {
    expect(missingItems([photo("a"), photo("b")], setOf(photo("a")))).toEqual([1]);
    expect(missingItems([photo("capa nova"), video("v")], setOf(video("v")))).toEqual([]);
    expect(missingItems([photo("capa"), video("v")], setOf(photo("capa")))).toEqual([1]);
  });
  it("texto: compara o original e o já trocado; mídia sem código nunca é dada como repetida", () => {
    expect(missingItems([{ kind: "text", text: "Oi  Mundo", sent: "Oi loja" }], setOf({ kind: "text", text: "oi loja" }))).toEqual([]);
    expect(missingItems([{ kind: "photo" }], setOf({ kind: "photo" }))).toEqual([0]);
  });
});

describe("lote e pausa", () => {
  const o = { batchSize: 600, pauseMin: 35 };
  const min = 60_000;
  it("600 mensagens, 35 minutos parado e volta com lote novo", () => {
    const w = { count: 0, lastAt: 0, until: 0 };
    let t = 1_000_000;
    for (let i = 0; i < 600; i++) expect(takeSlot(w, o, 1, (t += 1000))).toBe("ok");
    expect(takeSlot(w, o, 1, t)).toBe("pause");
    expect(takeSlot(w, o, 1, t + 35 * min - 1)).toBe("wait");
    expect(takeSlot(w, o, 1, t + 35 * min)).toBe("ok");
    expect(w.count).toBe(1);
  });
  it("álbum que passaria do limite espera o próximo lote", () => {
    const w = { count: 595, lastAt: 1000, until: 0 };
    expect(takeSlot(w, o, 10, 2000)).toBe("pause");
    expect(w.count).toBe(595);
  });
  it("nunca menos de 35 minutos nem mais de 600", () => {
    expect(normalizeOptions({ pauseMin: 5, batchSize: 5000 })).toMatchObject({ pauseMin: 35, batchSize: 600 });
    expect(normalizeOptions({ pauseMin: 90, batchSize: 500 })).toMatchObject({ pauseMin: 90, batchSize: 500 });
    expect(normalizeOptions({})).toMatchObject({ pauseMin: 35, batchSize: 600, checkDest: true });
  });
  it("tempo aproximado conta as pausas", () => {
    expect(estimateMinutes(normalizeOptions({ delaySec: 2 }), 600)).toBe(30);
    expect(estimateMinutes(normalizeOptions({ delaySec: 2 }), 1200)).toBe(95);
  });
});

describe("recomeço e verificação", () => {
  it("só posts novos não precisa verificar; continuar de onde parou sempre verifica", () => {
    expect(needsCheck(normalizeOptions({ historyMode: "new" }))).toBe(false);
    expect(needsCheck(normalizeOptions({ historyMode: "resume", checkDest: false }))).toBe(true);
    expect(needsCheck(normalizeOptions({ historyMode: "all", checkDest: false }))).toBe(false);
    expect(restartRun(normalizeOptions({ historyMode: "resume" }), "e")).toMatchObject({ phase: "check", from: "continue" });
  });
  it("lê a origem a partir do menor ponto; ligação sem nada encontrado lê do começo", () => {
    const pair = (resume: number) => ({ topic: 1, dest: "9", have: 0, resume, after: 0, afterMsgs: 0, gaps: 0, gapMsgs: 0 });
    const run = (from: string, ...r: number[]) => normalizeRun({ run: { from, start: -1, report: r.map(pair) } });
    expect(readFrom(run("continue", 50, 80))).toBe(50);
    expect(readFrom(run("continue", 0, 80))).toBe(-1);
    expect(readFrom(run("gaps", 50, 80))).toBe(-1);
  });
  it("trocar o destino verifica de novo; mudar só a pausa não", () => {
    const d = [{ id: "1", kind: "channel" as const, title: "A" }];
    const o = normalizeOptions({ historyMode: "resume" });
    expect(checkChanged({ options: o, dests: d }, { options: { ...o, pauseMin: 60 }, dests: d })).toBe(false);
    expect(checkChanged({ options: o, dests: d }, { options: o, dests: [{ ...d[0], id: "2" }] })).toBe(true);
  });
});
