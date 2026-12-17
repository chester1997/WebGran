import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/integrations/db-util", () => ({ rows: vi.fn(), num: (v: unknown) => Number(v ?? 0) || 0 }));

import { checkCoupon } from "../plan-coupons";
import { couponError, revenueByMonth, subscribersCsv, subStatus, type Subscriber } from "../plan-admin-shared";
import { parseBRL, planError, planQuote, type Coupon } from "../plans";

const plan = (priceCents: number, id = "start") => ({ id, priceCents });
const none = { referralCents: 0, creditCents: 0 };
const coupon = (c: Partial<Coupon>): Coupon => ({ id: "c", code: "X", kind: "percent", value: 50, plans: [], left: null, ...c });

it("lê o valor digitado em reais", () => {
  expect(parseBRL("250")).toBe(25000);
  expect(parseBRL("R$ 1.250,50")).toBe(125050);
  expect(parseBRL("299,9")).toBe(29990);
  for (const bad of ["", "abc", "-10", "2.50", "1,234"]) expect(parseBRL(bad)).toBeNaN();
});

it("aceita o preço que o dono quiser; só barra texto inválido e o mínimo do Pix", () => {
  for (const priceCents of [50, 100, 1000, 9999900]) expect(planError({ name: "X", priceCents, days: 30 })).toBeNull();
  expect(planError({ name: "X", priceCents: 49, days: 30 })).toContain("R$ 0,50");
  expect(planError({ name: "X", priceCents: NaN, days: 30 })).toBeTruthy();
  expect(planError({ name: " ", priceCents: 100, days: 30 })).toBeTruthy();
});

describe("desconto", () => {
  it("de indicação nunca zera nem aumenta o Pix", () => {
    const off = { referralCents: 3000, creditCents: 90000 };
    expect([5000, 2000, 100, 50].map((p) => planQuote(plan(p), off).totalCents)).toEqual([100, 100, 100, 50]);
  });
  it("cupom e indicação não somam: vale o maior", () => {
    const off = { referralCents: 3000, creditCents: 5000 };
    expect(planQuote(plan(25000), off, coupon({}))).toEqual({ totalCents: 12500, referralCents: 0, creditCents: 0, couponCents: 12500 });
    expect(planQuote(plan(25000), off, coupon({ value: 10 }))).toEqual({ totalCents: 17000, referralCents: 3000, creditCents: 5000, couponCents: 0 });
  });
  it("cupom de 100% deixa R$ 1 e só vale nos planos dele", () => {
    expect(planQuote(plan(25000), none, coupon({ value: 100 })).totalCents).toBe(100);
    expect(planQuote(plan(25000), none, coupon({ plans: ["pro"] })).totalCents).toBe(25000);
    expect(planQuote(plan(25000), none, coupon({ kind: "fixed", value: 4000 })).totalCents).toBe(21000);
  });
});

describe("cupom", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const row = { id: "c", code: "X", kind: "percent", value: 50, plans: [], cycles: 6, max_uses: 10, starts_at: null, ends_at: null, active: true, mine: 0, others: 0 };
  it("recusa vencido, desligado, futuro e esgotado", () => {
    expect(checkCoupon(undefined, now).error).toBeTruthy();
    for (const bad of [{ active: false }, { ends_at: "2026-12-16T00:00:00Z" }, { starts_at: "2026-12-18T00:00:00Z" }, { others: 10 }]) expect(checkCoupon({ ...row, ...bad }, now).error).toBeTruthy();
    expect(checkCoupon(row, now).coupon?.left).toBe(6);
  });
  it("quem já usou mantém o desconto prometido até acabar", () => {
    expect(checkCoupon({ ...row, mine: 2, active: false, ends_at: "2026-12-01T00:00:00Z", others: 10 }, now).coupon?.left).toBe(4);
    expect(checkCoupon({ ...row, mine: 6 }, now).error).toContain("já usou");
  });
  it("confere o que o dono digitou", () => {
    const c = { code: "LANCAMENTO", kind: "percent" as const, value: 50, plans: [], cycles: 6, maxUses: null, startsAt: null, endsAt: null };
    expect(couponError(c)).toBeNull();
    for (const bad of [{ code: "A" }, { value: 101 }, { value: NaN }, { cycles: 0 }, { startsAt: "2026-12-20T00:00:00-03:00", endsAt: "2026-12-19T23:59:59-03:00" }]) expect(couponError({ ...c, ...bad })).toBeTruthy();
  });
});

describe("relatório", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  it("situação do vendedor", () => {
    expect(subStatus(true, new Date("2027-02-01T00:00:00Z"), true, now)).toBe("active");
    expect(subStatus(true, new Date("2027-01-12T00:00:00Z"), true, now)).toBe("ending");
    expect(subStatus(false, null, true, now)).toBe("left");
    expect(subStatus(false, null, false, now)).toBe("never");
  });
  it("separa por mês de Brasília e por plano", () => {
    const pay = (planId: string, amountCents: number, paidAt: string) => ({ id: paidAt, userId: "u", planId, planName: planId, amountCents, couponCode: null, paidAt });
    const [jan, dez] = revenueByMonth([pay("pro", 35000, "2027-01-05T12:00:00Z"), pay("start", 25000, "2027-01-01T01:00:00Z"), pay("pro", 100, "2026-12-03T12:00:00Z")], now);
    expect(jan).toMatchObject({ key: "2027-01", totalCents: 35000 });
    expect(dez).toMatchObject({ key: "2026-12", totalCents: 25100 });
    expect(dez.byPlan.map((p) => p.id)).toEqual(["start", "pro"]);
  });
  it("planilha não deixa um nome virar fórmula", () => {
    const s: Subscriber = { id: "1", name: '=1+1"', email: "a@a", joinedAt: "2026-12-01T12:00:00Z", status: "never", planId: null, planName: null, until: null, origin: null, grantId: null, payments: 0, paidCents: 2500, unpaid: null };
    expect(subscribersCsv([s]).split("\r\n")[1]).toBe(`"'=1+1""";"a@a";"Nunca assinou";"";"";"0";"25,00";"01/12/2026"`);
  });
});
