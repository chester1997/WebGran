import { describe, expect, it } from "vitest";
import { destKey, linkedDests, linkKey, matchTopicsByName, normalizeOptions, setTopicLink, topicRoute, topicsError, type RepostChat } from "../rules";

const d = (id: string, topic?: number): RepostChat => ({ id, kind: "channel", title: `G${id}`, ...(topic ? { forum: true, topic: { id: topic, title: `T${topic}` } } : {}) });
const dests = [d("10"), d("20"), d("30", 7), d("30", 9)];
const t = (x: object) => ({ id: 5, title: "Lançamentos", photos: false, videos: true, dests: null, ...x });

describe("repost por tópico", () => {
  it("sem tópicos escolhidos continua igual: grupo todo, todos os destinos", () => {
    const o = normalizeOptions({ photos: true, videos: false });
    expect(o.topics).toEqual([]);
    expect(topicRoute(o, 99, dests)).toMatchObject({ types: { photos: true, videos: false }, dests });
  });
  it("cada tópico tem sua mídia e seus destinos; o que não foi marcado fica de fora", () => {
    const o = normalizeOptions({ topics: [t({ dests: ["10", "30:9"] }), t({ id: 1, title: "Geral", photos: true, videos: false })] });
    expect(topicRoute(o, 5, dests)).toMatchObject({ types: { photos: false, videos: true }, dests: [dests[0], dests[3]] });
    expect(topicRoute(o, 1, dests)?.dests).toHaveLength(4);
    expect(topicRoute(o, 6, dests)).toBeNull();
  });
  it("o mesmo grupo vira destinos diferentes por tópico, e o Geral é o próprio grupo", () => {
    expect(dests.map(destKey)).toEqual(["10", "20", "30:7", "30:9"]);
    expect(destKey(d("30", 1))).toBe("30");
  });
  it("avisa tópico sem mídia ou sem destino", () => {
    const o = (x: object) => normalizeOptions({ topics: [t(x)] });
    expect(topicsError(o({}), dests)).toBeNull();
    expect(topicsError(o({ videos: false }), dests)).toContain("o que pegar");
    expect(topicsError(o({ dests: [] }), dests)).toContain("para onde");
    expect(topicsError(o({ dests: ["99"] }), dests)).toContain("para onde");
  });
  it("limpa o que vem errado do navegador ou do banco", () => {
    expect(normalizeOptions({ topics: [{ id: "x" }, t({}), t({ title: "repetido" }), null] }).topics).toHaveLength(1);
  });
});

describe("ligar tópico com tópico", () => {
  const from = [{ id: 2, title: "🎬 Dublagem" }, { id: 3, title: "Legendado" }, { id: 4, title: "IA" }];
  const to = [{ id: 21, title: "dublagem" }, { id: 31, title: "LEGENDADO ✅" }, { id: 41, title: "Outros" }];
  const forum: RepostChat = { id: "50", kind: "channel", title: "Destino", forum: true };
  const group: RepostChat = { id: "60", kind: "channel", title: "Grupo" };

  it("acha os nomes iguais sem ligar para emoji, acento e maiúscula; nome repetido fica de fora", () => {
    expect(matchTopicsByName(from, to).map(([a, b]) => [a.id, b.id])).toEqual([[2, 21], [3, 31]]);
    expect(matchTopicsByName(from, [...to, { id: 99, title: "Dublagem" }]).map(([a]) => a.id)).toEqual([3]);
    expect(matchTopicsByName([{ id: 8, title: "🔥" }], [{ id: 9, title: "🎉" }])).toEqual([]);
  });

  it("liga plural e nome dentro do outro, mas não chuta quando há dúvida", () => {
    const names = (list: string[], base: number) => list.map((title, i) => ({ id: base + i, title }));
    const a = names(["REELS AMERICANOS/LEGENDADO", "REELS ASIÁTICOS", "LGBT", "IA - CURTA METRAGEM", "REELS DUBLADOS"], 1);
    const b = names(["IA - CURTA METRAGEM", "REELS DUBLADO", "LGBT", "REELS LEG", "ASIATICOS", "ANIME"], 20);
    expect(Object.fromEntries(matchTopicsByName(a, b).map(([x, y]) => [x.title, y.title]))).toEqual({
      "REELS ASIÁTICOS": "ASIATICOS",
      LGBT: "LGBT",
      "IA - CURTA METRAGEM": "IA - CURTA METRAGEM",
      "REELS DUBLADOS": "REELS DUBLADO",
    });
    expect(matchTopicsByName(names(["REELS"], 1), names(["REELS A", "REELS B"], 5))).toEqual([]);
  });

  it("cada tópico cai só no tópico ligado, e também em grupos comuns", () => {
    let topics = setTopicLink([], from[0], "50", linkKey("50", 21));
    topics = setTopicLink(topics, from[0], "60", "60");
    topics = setTopicLink(topics, from[1], "50", linkKey("50", 31));
    const all = linkedDests(topics, [forum, group], (_c, id) => to.find((x) => x.id === id)?.title);
    const o = normalizeOptions({ topics, linked: true });
    expect(o.linked).toBe(true);
    expect(topicsError(o, all)).toBeNull();
    expect(topicRoute(o, 2, all)?.dests.map(destKey).sort()).toEqual(["50:21", "60"]);
    expect(topicRoute(o, 3, all)?.dests.map((x) => x.topic?.title)).toEqual(["LEGENDADO ✅"]);
    expect(topicRoute(o, 4, all)).toBeNull();
  });

  it("trocar o tópico substitui o anterior, e desligar tudo tira a linha", () => {
    let topics = setTopicLink([], from[0], "50", "50:21");
    topics = setTopicLink(topics, from[0], "50", linkKey("50", 1));
    expect(topics[0].dests).toEqual(["50"]);
    expect(setTopicLink(topics, from[0], "50", null)).toEqual([]);
  });
});
