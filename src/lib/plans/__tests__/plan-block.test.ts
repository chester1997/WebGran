// Estes testes valem com a Assinatura liberada para todos
process.env.WEBGRAN_TEST_PLANS = "1";
import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();
vi.mock("@neondatabase/serverless", () => ({ neon: () => query }));

import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import { planBlocked } from "../plan-block";
import { allowedWhenBlocked, planLapsed } from "../plans";

const now = new Date("2027-01-20T12:00:00Z");
const ontem = new Date("2027-01-19T12:00:00Z");
const amanha = new Date("2027-01-21T12:00:00Z");

describe("Plano vencido bloqueia a conta", () => {
  it("só bloqueia plano pago com a data passada", () => {
    expect(planLapsed("u1", { plan: "start", periodEnd: ontem }, now)).toBe(true);
    expect(planLapsed("u1", { plan: "pro", periodEnd: now }, now)).toBe(true);
    expect(planLapsed("u1", { plan: "pro", periodEnd: amanha }, now)).toBe(false);
  });
  it("não bloqueia Free, conta nova nem quem nunca assinou", () => {
    expect(planLapsed("u1", { plan: "free", periodEnd: null }, now)).toBe(false);
    expect(planLapsed("u1", { plan: "pending", periodEnd: null }, now)).toBe(false);
    expect(planLapsed("u1", null, now)).toBe(false);
  });
  it("nunca bloqueia a conta proprietária", () => {
    expect(planLapsed(OWNER_USER_ID, { plan: "pro", periodEnd: ontem }, now)).toBe(false);
  });
});

describe("O que funciona com a conta bloqueada", () => {
  it("consultar, pagar e cuidar do login", () => {
    expect(allowedWhenBlocked("GET", "/seller/products")).toBe(true);
    expect(allowedWhenBlocked("POST", "/seller")).toBe(true);
    expect(allowedWhenBlocked("POST", "/seller/assinatura")).toBe(true);
    expect(allowedWhenBlocked("POST", "/api/seller/change-password")).toBe(true);
    expect(allowedWhenBlocked("POST", "/api/seller/push/subscribe")).toBe(true);
  });
  it("mexer no resto, não", () => {
    for (const p of ["/seller/products", "/seller/bots/123", "/seller/assinaturas", "/api/seller/payments/pushinpay", "/api/flows/media"]) expect(allowedWhenBlocked("POST", p)).toBe(false);
    expect(allowedWhenBlocked("DELETE", "/api/seller/videos/1")).toBe(false);
  });
});

describe("Consulta ao banco", () => {
  beforeEach(() => { query.mockReset(); process.env.DATABASE_URL = "postgresql://x"; });
  it("bloqueia o vencido e libera depois de ir para o Free", async () => {
    query.mockResolvedValueOnce([{ plan: "start", period_end: "2020-01-01T00:00:00Z" }]);
    expect(await planBlocked("u1")).toBe(true);
    query.mockResolvedValueOnce([{ plan: "free", period_end: null }]);
    expect(await planBlocked("u1")).toBe(false);
  });
  it("se o banco falhar, não bloqueia ninguém", async () => {
    query.mockRejectedValueOnce(new Error("fora do ar"));
    expect(await planBlocked("u1")).toBe(false);
  });
});
