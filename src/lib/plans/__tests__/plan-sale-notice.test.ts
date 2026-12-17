import { beforeEach, describe, expect, it, vi } from "vitest";

const { rows, notify, paid } = vi.hoisted(() => ({ rows: vi.fn(), notify: vi.fn(), paid: vi.fn() }));
vi.mock("@/lib/integrations/db-util", () => ({ rows, num: (v: unknown) => Number(v || 0) }));
vi.mock("../plan-messenger", () => ({ notifyAccount: notify }));
vi.mock("../plan-prices", () => ({ getPlanPrices: async () => ({ free: 0, start: 25000, pro: 35000 }) }));
vi.mock("@/lib/billing/platform-pix", () => ({ createPlatformPix: vi.fn(), isPlatformPixPaid: paid }));

import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import { checkPlanPayment } from "../plan-service";
import { planSaleText } from "../plan-sale-notice";

const pending = [{ user_id: "v", status: "pending", payment_id: "x", amount_cents: 35000 }];
const sale = [{ plan: "pro", amount_cents: 35000, name: "Ana", period_end: "2027-01-15T12:00:00Z", previous_plan: null }];

beforeEach(() => { rows.mockReset(); notify.mockReset(); paid.mockReset().mockResolvedValue(true); });

describe("aviso de plano pago", () => {
  it("avisa o dono quando o Pix é confirmado", async () => {
    rows.mockResolvedValueOnce(pending).mockResolvedValueOnce([{ user_id: "v" }]).mockResolvedValueOnce(sale);
    expect(await checkPlanPayment("p1")).toBe("paid");
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toBe(OWNER_USER_ID);
    expect(notify.mock.calls[0][1]).toMatchObject({ title: "Nova assinatura Pro: R$ 350,00", text: "Ana assinou o plano Pro. Vale até 15/01/2027." });
  });

  it("não avisa duas vezes se outra conferência já liberou, nem com Pix pendente", async () => {
    rows.mockResolvedValueOnce(pending).mockResolvedValueOnce([]);
    expect(await checkPlanPayment("p1")).toBe("paid");
    paid.mockResolvedValue(false);
    rows.mockResolvedValueOnce(pending);
    expect(await checkPlanPayment("p1")).toBe("pending");
    expect(notify).not.toHaveBeenCalled();
  });

  it("falha no aviso não impede a liberação", async () => {
    rows.mockResolvedValueOnce(pending).mockResolvedValueOnce([{ user_id: "v" }]).mockRejectedValueOnce(new Error("rede"));
    expect(await checkPlanPayment("p1")).toBe("paid");
  });

  it("diferencia renovação e mudança de plano", () => {
    const base = { name: "Ana", plan: "pro" as const, amountCents: 100, until: null };
    expect(planSaleText({ ...base, previousPlan: "pro" })).toEqual({ title: "Renovação do Pro: R$ 1,00", text: "Ana renovou o plano Pro." });
    expect(planSaleText({ ...base, previousPlan: "start" }).title).toBe("Mudança para o Pro: R$ 1,00");
  });
});
