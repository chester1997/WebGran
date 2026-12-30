import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextPaymentCheckMs, watchPayment } from "../watch-payment";

let hidden = false;
let listeners: (() => void)[] = [];
const setHidden = (v: boolean) => {
  hidden = v;
  [...listeners].forEach((l) => l());
};

beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  listeners = [];
  vi.stubGlobal("document", {
    get hidden() {
      return hidden;
    },
    addEventListener: (_: string, l: () => void) => listeners.push(l),
    removeEventListener: (_: string, l: () => void) => (listeners = listeners.filter((x) => x !== l)),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("watchPayment", () => {
  it("consulta menos com o passar do tempo", () => {
    expect([0, 60_000, 180_000, 900_000].map(nextPaymentCheckMs)).toEqual([4_000, 4_000, 10_000, 30_000]);
  });

  it("para sozinho quando o pagamento é confirmado", async () => {
    const check = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    watchPayment(check);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(2);
    expect(listeners).toHaveLength(0);
  });

  it("não consulta com a tela escondida e confere na hora ao voltar", async () => {
    const check = vi.fn().mockResolvedValue(false);
    watchPayment(check);
    setHidden(true);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(check).not.toHaveBeenCalled();
    setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("esconder a tela durante uma consulta não deixa a espera parada", async () => {
    let answer: (v: boolean) => void = () => {};
    const check = vi.fn(() => new Promise<boolean>((r) => (answer = r)));
    watchPayment(check);
    await vi.advanceTimersByTimeAsync(4_000);
    setHidden(true);
    answer(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(1);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("erro de conexão não interrompe a espera; cancelar interrompe", async () => {
    const check = vi.fn().mockRejectedValue(new Error("offline"));
    const stop = watchPayment(check);
    await vi.advanceTimersByTimeAsync(8_500);
    expect(check).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(2);
  });
});
