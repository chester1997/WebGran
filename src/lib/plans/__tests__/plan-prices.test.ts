import { expect, it, vi } from "vitest";

const rows = vi.fn();
vi.mock("@/lib/integrations/db-util", () => ({ rows: (q: unknown) => rows(q) }));

import { getPlanPrices } from "../plan-prices";
import { parseBRL, PLAN_PRICE_CENTS, planPriceError, planQuote } from "../plans";

it("lê o valor digitado em reais", () => {
  expect(parseBRL("250")).toBe(25000);
  expect(parseBRL("R$ 1.250,50")).toBe(125050);
  expect(parseBRL("299,9")).toBe(29990);
  for (const bad of ["", "abc", "-10", "2.50", "1,234"]) expect(parseBRL(bad)).toBeNaN();
});

it("recusa preço fora da faixa ou Pro mais barato que o Start", () => {
  expect(planPriceError(25000, 35000)).toBeNull();
  expect(planPriceError(4999, 35000)).toContain("Start");
  expect(planPriceError(25000, NaN)).toContain("Pro");
  expect(planPriceError(35000, 35000)).toContain("mais que o Start");
});

it("usa o preço do admin; sem nada salvo, o padrão; com erro, não chuta", async () => {
  rows.mockResolvedValueOnce([]);
  expect(await getPlanPrices()).toEqual(PLAN_PRICE_CENTS);
  rows.mockResolvedValueOnce([{ value: '{"start":19900,"pro":29900}' }]);
  const prices = await getPlanPrices();
  expect(planQuote("pro", { referralCents: 3000, creditCents: 5000 }, prices).totalCents).toBe(21900);
  rows.mockRejectedValueOnce(new Error("fora do ar"));
  await expect(getPlanPrices()).rejects.toThrow();
});

it("no preço mínimo, os descontos ainda deixam pelo menos R$ 1 no Pix", () => {
  expect(planQuote("start", { referralCents: 3000, creditCents: 90000 }, { free: 0, start: 5000, pro: 6000 }).totalCents).toBe(100);
});
