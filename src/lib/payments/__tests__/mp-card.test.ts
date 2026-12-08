import { describe, it, expect, vi } from "vitest";

vi.mock("@/db", () => ({ db: { execute: vi.fn() } }));

import { cardAllowedForOwner, cardRejectionMessage } from "../mp-card";

describe("cartão de crédito (fase de testes)", () => {
  it("só libera para a conta proprietária", () => {
    expect(cardAllowedForOwner("ead2ec50-ac72-4917-9d9c-1c68de270070")).toBe(true);
    expect(cardAllowedForOwner("00000000-0000-0000-0000-000000000000")).toBe(false);
    expect(cardAllowedForOwner(null)).toBe(false);
  });

  it("traduz o motivo da recusa", () => {
    expect(cardRejectionMessage("cc_rejected_insufficient_amount")).toContain("limite");
    expect(cardRejectionMessage("cc_rejected_bad_filled_security_code")).toContain("CVV");
    expect(cardRejectionMessage("qualquer_outro")).toContain("recusado");
  });
});
