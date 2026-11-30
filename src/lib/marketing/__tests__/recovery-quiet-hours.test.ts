import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));

import { respectQuietHours, parseStoredSteps, DEFAULT_STEPS } from "@/lib/marketing/sales-recovery";

// Horário de Brasília (UTC-3) → instante UTC
const brt = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 10, d, h + 3, m));

describe("Recuperação: horário sem envio definido pelo vendedor", () => {
  it("padrão 23h→8h: 23h30 espera até 8h do dia seguinte; 15h sai na hora", () => {
    expect(respectQuietHours(brt(10, 23, 30)).toISOString()).toBe(brt(11, 8).toISOString());
    expect(respectQuietHours(brt(10, 3)).toISOString()).toBe(brt(10, 8).toISOString());
    expect(respectQuietHours(brt(10, 15)).toISOString()).toBe(brt(10, 15).toISOString());
  });

  it("intervalo escolhido 22h→10h", () => {
    expect(respectQuietHours(brt(10, 22, 10), 22, 10).toISOString()).toBe(brt(11, 10).toISOString());
    expect(respectQuietHours(brt(10, 9, 59), 22, 10).toISOString()).toBe(brt(10, 10).toISOString());
    expect(respectQuietHours(brt(10, 10), 22, 10).toISOString()).toBe(brt(10, 10).toISOString());
  });

  it("intervalo no mesmo dia 12h→14h", () => {
    expect(respectQuietHours(brt(10, 13), 12, 14).toISOString()).toBe(brt(10, 14).toISOString());
    expect(respectQuietHours(brt(10, 11), 12, 14).toISOString()).toBe(brt(10, 11).toISOString());
  });

  it("lê a configuração antiga (só a lista) e a nova (lista + horário)", () => {
    expect(parseStoredSteps([])).toMatchObject({ quietStart: 23, quietEnd: 8 });
    const novo = parseStoredSteps({ list: DEFAULT_STEPS, quiet: { start: 21, end: 9 } });
    expect(novo).toMatchObject({ quietStart: 21, quietEnd: 9 });
    expect(novo.steps).toHaveLength(3);
    expect(parseStoredSteps({ list: [], quiet: { start: 99 } })).toMatchObject({ quietStart: 23, quietEnd: 8 });
  });
});
