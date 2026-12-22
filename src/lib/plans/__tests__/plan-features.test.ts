// Estes testes valem com a Assinatura liberada para todos
process.env.WEBGRAN_TEST_PLANS = "1";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.fn();
vi.mock("@/lib/integrations/db-util", () => ({ rows: (q: unknown) => rows(q), num: (v: unknown) => Number(v ?? 0) || 0 }));

vi.mock("@/db", () => ({ db: {} }));

import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import { cleanFeatures, freeFeaturesOf, packFeatures } from "../plan-catalog";
import { currentPlan, storeLockedRecent } from "../plan-service";
import { ALL_FEATURES, DEFAULT_FEATURES } from "../plans";

const DAY = 86_400_000;
const row = (r: object) => rows.mockResolvedValueOnce([{ plan: null, period_end: null, name: null, features: null, active: null, free_features: null, repost: false, ...r }]);
const one = (features: unknown, days = 10) => ({ plan: "one", name: "One", features, active: true, period_end: new Date(Date.now() + days * DAY) });
beforeEach(() => rows.mockReset());

describe("recursos salvos", () => {
  it("plano antigo não perde o que já era de todos, e o Repost não entra sozinho", () => {
    const start = cleanFeatures([]);
    expect(start).toEqual(["bots", "webstore", "recovery", "affiliates", "themes", "personalization", "notifications"]);
    expect(cleanFeatures(["tracking", "links", "webhooks", "videos", "flows"])).toEqual(DEFAULT_FEATURES);
  });
  it("depois de salvo, vale exatamente o que o dono marcou", () => {
    expect(cleanFeatures(packFeatures([]))).toEqual([]);
    expect(cleanFeatures(packFeatures(["repost", "bots"]))).toEqual(["bots", "repost"]);
    expect(cleanFeatures(packFeatures(ALL_FEATURES))).toEqual(ALL_FEATURES);
    expect(freeFeaturesOf(packFeatures(["bots"]))).toEqual(["bots"]);
    expect(freeFeaturesOf(null)).toEqual(DEFAULT_FEATURES);
  });
});

describe("o que fica bloqueado na conta", () => {
  it("Free nunca editado: só o Repost, que nem aparece no menu", async () => {
    row({});
    expect(await currentPlan("u1")).toMatchObject({ plan: "free", locked: ["repost"], repostReleased: false });
  });
  it("Free editado segue o que o dono marcou", async () => {
    row({ plan: "free", free_features: packFeatures(["bots", "flows"]) });
    expect((await currentPlan("u1")).locked).toEqual(ALL_FEATURES.filter((f) => f !== "bots" && f !== "flows"));
  });
  it("plano pago segue o plano, não o Free", async () => {
    row({ ...one(JSON.parse(packFeatures(ALL_FEATURES))), free_features: packFeatures(["bots"]), repost: true });
    expect(await currentPlan("u1")).toMatchObject({ plan: "one", locked: [], repostReleased: true });
  });
  it("vencido: param as automações", async () => {
    row(one(JSON.parse(packFeatures(ALL_FEATURES)), -1));
    expect(await currentPlan("u1")).toMatchObject({ plan: "free", expired: "One", locked: ["repost", "recovery"] });
  });
  it("a conta proprietária no Free não perde nada", async () => {
    row({ plan: "free", free_features: packFeatures([]) });
    expect((await currentPlan(OWNER_USER_ID)).locked).toEqual([]);
  });
  it("banco fora do ar não tira o que já era liberado", async () => {
    rows.mockRejectedValueOnce(new Error("x"));
    expect((await currentPlan("u1")).locked).toEqual(["repost"]);
  });
  it("o Mini App consulta no máximo uma vez por minuto", async () => {
    rows.mockResolvedValue([]);
    const t = Date.now();
    await storeLockedRecent("loja-x", t);
    await storeLockedRecent("loja-x", t + 59_000);
    expect(rows).toHaveBeenCalledTimes(1);
    await storeLockedRecent("loja-x", t + 61_000);
    expect(rows).toHaveBeenCalledTimes(2);
  });
});
