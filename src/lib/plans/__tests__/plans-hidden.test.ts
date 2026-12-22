import { describe, expect, it, vi } from "vitest";

const rows = vi.fn();
vi.mock("@/lib/integrations/db-util", () => ({ rows: (q: unknown) => rows(q), num: (v: unknown) => Number(v ?? 0) || 0 }));
vi.mock("@/db", () => ({ db: {} }));

import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import { currentPlan, isFeeFreeAt } from "../plan-service";
import { planLapsed, plansEnabledFor, plansVisible } from "../plans";

const DAY = 86_400_000;

describe("Assinatura escondida dos lojistas", () => {
  it("só a conta proprietária vê", () => {
    expect(plansEnabledFor("u1")).toBe(false);
    expect(plansVisible({ id: "u1" })).toBe(false);
    expect(plansVisible({ id: OWNER_USER_ID })).toBe(true);
  });
  it("lojista não escolhe plano no cadastro nem fica bloqueado por vencimento", async () => {
    expect(await currentPlan("u1")).toMatchObject({ plan: "free", mustChoose: false, expired: null });
    expect(rows).not.toHaveBeenCalled();
    expect(planLapsed("u1", { plan: "start", periodEnd: new Date(Date.now() - DAY) })).toBe(false);
  });
  it("quem já pagou continua sem taxa até o fim do período", async () => {
    rows.mockResolvedValue([{ plan: "start", period_start: new Date(Date.now() - 5 * DAY), period_end: new Date(Date.now() + 20 * DAY) }]);
    expect(await isFeeFreeAt("u1", new Date())).toBe(true);
    expect(await isFeeFreeAt("u1", new Date(Date.now() + 21 * DAY))).toBe(false);
  });
});
