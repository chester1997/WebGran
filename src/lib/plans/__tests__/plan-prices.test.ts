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

it("aceita o preço que o dono quiser; só barra texto inválido e o mínimo do Pix", () => {
  for (const [s, p] of [[100, 35000], [1000, 1000], [35000, 100], [50, 9999900]]) expect(planPriceError(s, p)).toBeNull();
  expect(planPriceError(25000, NaN)).toContain("Pro");
  expect(planPriceError(49, 35000)).toContain("R$ 0,50");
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

it("desconto de indicação nunca zera nem aumenta o Pix", () => {
  const off = { referralCents: 3000, creditCents: 90000 };
  const total = (start: number) => planQuote("start", off, { free: 0, start, pro: 35000 }).totalCents;
  expect(total(5000)).toBe(100);
  expect(total(2000)).toBe(100);
  expect(total(100)).toBe(100);
  expect(total(50)).toBe(50);
});
