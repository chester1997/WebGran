import { describe, it, expect, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));

import { recoveryRef } from "../sales-recovery";

describe("ref das mensagens de recuperação na fila", () => {
  it("cada mensagem do mesmo pedido tem uma ref diferente (a fila recusa duas pendentes iguais)", () => {
    const order = "bbe9e847-e07c-48eb-8b4f-1943648752d2";
    const refs = [0, 1, 2].map((step) => recoveryRef(order, step));
    expect(new Set(refs).size).toBe(3);
    expect(refs[0]).toBe(`${order}:0`);
    expect(refs.every((r) => r.split(":")[0] === order)).toBe(true);
  });
});
