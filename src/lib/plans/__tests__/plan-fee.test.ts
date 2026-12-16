import { beforeEach, describe, expect, it, vi } from "vitest";

const { rows, order } = vi.hoisted(() => ({ rows: vi.fn(), order: { value: null as Record<string, unknown> | null } }));
vi.mock("@/lib/integrations/db-util", () => ({ rows, num: (v: unknown) => Number(v || 0) }));
vi.mock("@/lib/affiliates/affiliate-service", () => ({ getReferredFee: vi.fn().mockResolvedValue(null) }));
vi.mock("@/db", () => ({
  db: {
    query: {
      orders: { findFirst: vi.fn(async () => order.value) },
      stores: { findFirst: vi.fn(async () => ({ id: "loja", ownerId: "vendedor" })) },
      sellerCommissionSettings: { findFirst: vi.fn(async () => null) },
      platformCommissionSettings: { findFirst: vi.fn(async () => ({ feeCents: 50, updatedAt: new Date() })) },
    },
    update: () => ({ set: () => ({ where: async () => [] }) }),
  },
}));

import { PushinPayProvider } from "@/lib/payments/providers/pushinpay";
import { MercadoPagoProvider } from "@/lib/payments/providers/mercado-pago";

const DAY = 86_400_000;
const row = (plan: string, startDays: number, endDays: number) => [
  { plan, period_start: new Date(Date.now() + startDays * DAY), period_end: new Date(Date.now() + endDays * DAY) },
];
const params = { sellerId: "vendedor", storeId: "loja", orderId: "pedido-12345678", amount: 20, description: "x" };
const card = { token: "t", paymentMethodId: "visa" };
let sent: Record<string, unknown>;

async function charge(kind: "pushinpay" | "mp-pix" | "mp-cartao") {
  if (kind === "pushinpay") {
    const p = new PushinPayProvider();
    vi.spyOn(p, "getPushinPayConnection").mockResolvedValue({ id: "c", token: "t", storeId: "loja" } as never);
    await p.createPixPayment(params as never);
  } else {
    const p = new MercadoPagoProvider();
    vi.spyOn(p as never as { getValidAccessToken: () => Promise<string> }, "getValidAccessToken").mockResolvedValue("t");
    await (kind === "mp-pix" ? p.createPixPayment(params as never) : p.createCardPayment({ ...params, card } as never));
  }
  return sent;
}

beforeEach(() => {
  rows.mockReset();
  order.value = null;
  vi.stubEnv("PUSHINPAY_PLATFORM_ACCOUNT_ID", "conta-plataforma");
  vi.stubEnv("PUSHINPAY_PLATFORM_STORE_ID", "outra-loja");
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => {
    sent = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ id: "1", qr_code: "pix", status: "pending" }) };
  }));
});

describe.each(["pushinpay", "mp-pix", "mp-cartao"] as const)("taxa por venda: %s", (kind) => {
  const fee = (body: Record<string, unknown>) =>
    kind === "pushinpay" ? (body.split_rules as { value: number }[] | undefined)?.[0]?.value : body.application_fee === undefined ? undefined : Number(body.application_fee) * 100;

  it.each(["start", "pro"])("%s em vigor: o banco não recebe nenhum split", async (plan) => {
    rows.mockResolvedValue(row(plan, -1, 29));
    expect(fee(await charge(kind))).toBeUndefined();
  });

  it("Free paga a taxa", async () => {
    rows.mockResolvedValue([{ plan: "free", period_start: null, period_end: null }]);
    expect(fee(await charge(kind))).toBe(50);
  });

  it("plano vencido volta a pagar a taxa", async () => {
    rows.mockResolvedValue(row("pro", -31, -1));
    expect(fee(await charge(kind))).toBe(50);
  });

  it("falha passageira ao ler o plano não cobra taxa de quem é assinante", async () => {
    rows.mockRejectedValueOnce(new Error("rede")).mockResolvedValue(row("start", -1, 29));
    expect(fee(await charge(kind))).toBeUndefined();
  });

  it("pedido que já nasceu sem taxa continua sem taxa", async () => {
    order.value = { id: params.orderId, storeId: "loja", splitAmountCents: 0, splitError: "COMISSAO_ZERO", createdAt: new Date() };
    rows.mockResolvedValue([{ plan: "free", period_start: null, period_end: null }]);
    expect(fee(await charge(kind))).toBeUndefined();
  });
});
