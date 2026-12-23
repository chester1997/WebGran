import { describe, expect, it } from "vitest";
import { destKey, normalizeOptions, topicRoute, topicsError, type RepostChat } from "../rules";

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
