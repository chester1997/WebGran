// Estes testes valem com a Assinatura liberada para todos
process.env.WEBGRAN_TEST_PLANS = "1";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.fn();
const push = vi.fn();
const send = vi.fn();
let recipients: { chat: string; token: string }[] = [];
vi.mock("@/lib/integrations/db-util", () => ({ rows: (q: unknown) => rows(q) }));
vi.mock("@/lib/push/seller-push-service", () => ({ SellerPushService: { sendToSeller: (...a: unknown[]) => push(...a) } }));
vi.mock("@/lib/encryption", () => ({ decrypt: (v: string) => v }));
vi.mock("@/lib/telegram/bot", () => ({ TelegramBotService: class { sendMessage = send; } }));
vi.mock("@/db", () => {
  const q = { from: () => q, innerJoin: () => q, where: async () => recipients };
  return { db: { select: () => q } };
});

import { planNotice } from "../plan-notice";
import { sendPlanReminders } from "../plan-reminders";

const PRO = { name: "Pro", onSale: true };
const START = { name: "Start", onSale: true };
const end = new Date("2027-01-15T17:00:00Z"); // 15/01, 14h em Brasília

describe("Aviso de vencimento do plano", () => {
  it("só começa 3 dias antes", () => {
    expect(planNotice(PRO, end, new Date("2027-01-11T17:00:00Z"))).toBeNull();
    expect(planNotice(PRO, end, new Date("2027-01-12T12:00:00Z"))).toMatchObject({ kind: "soon", title: "Aviso: seu plano Pro vence em 3 dias" });
  });
  it("conta os dias pelo calendário de Brasília", () => {
    // 12/01 às 02h em UTC ainda é dia 11 em Brasília
    expect(planNotice(START, end, new Date("2027-01-12T02:00:00Z"))).toBeNull();
    expect(planNotice(START, end, new Date("2027-01-14T12:00:00Z"))?.title).toContain("vence amanhã");
    expect(planNotice(START, end, new Date("2027-01-15T12:00:00Z"))?.title).toContain("vence hoje");
  });
  it("avisa que venceu por 7 dias", () => {
    expect(planNotice(START, end, end)).toMatchObject({ kind: "expired", title: "Seu plano Start venceu" });
    expect(planNotice(START, end, new Date("2027-01-23T17:00:01Z"))).toBeNull();
  });
});

describe("Envio do aviso", () => {
  const due = [{ user_id: "u1", plan: "pro", name: "Pro", active: true, period_end: end.toISOString() }];
  const noon = new Date("2027-01-12T15:00:00Z");
  beforeEach(() => {
    rows.mockReset(); push.mockReset(); send.mockReset();
    recipients = [{ chat: "1", token: "a" }, { chat: "1", token: "b" }, { chat: "2", token: "a" }];
  });

  it("manda no painel e no Telegram, uma vez por pessoa", async () => {
    rows.mockResolvedValueOnce(due).mockResolvedValueOnce([{ key: "k" }]);
    expect(await sendPlanReminders(noon)).toBe(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.map((c) => c[0])).toEqual(["1", "2"]);
    expect(send.mock.calls[0][1]).toContain("vence em 3 dias");
  });
  it("não repete o mesmo aviso", async () => {
    rows.mockResolvedValueOnce(due).mockResolvedValueOnce([]);
    expect(await sendPlanReminders(noon)).toBe(0);
    expect(push).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it("de madrugada não manda nada", async () => {
    expect(await sendPlanReminders(new Date("2027-01-12T06:00:00Z"))).toBe(0);
    expect(rows).not.toHaveBeenCalled();
  });
});
