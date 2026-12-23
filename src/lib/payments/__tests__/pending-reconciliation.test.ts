import { describe, it, expect, vi, beforeEach } from "vitest";
const rows = vi.fn();
const sync = vi.fn();
const deliver = vi.fn();
vi.mock("@/lib/integrations/db-util", () => ({ rows: () => rows() }));
vi.mock("../order-sync", () => ({ syncOrderWithMercadoPago: (id: string) => sync(id) }));
vi.mock("@/lib/delivery/access-delivery-service", () => ({
  AccessDeliveryService: { processOrderDelivery: (id: string) => deliver(id), isOrderFullyDelivered: (r: { deliveryStatus: string }[]) => r.length > 0 && r.every((x) => x.deliveryStatus === "DELIVERED") },
}));
import { reconcilePayments } from "../pending-reconciliation";

describe("conferência de pagamentos", () => {
  beforeEach(() => vi.clearAllMocks());

  it("recupera só o que o gateway confirma e não para quando um pedido dá erro", async () => {
    rows.mockResolvedValueOnce([{ id: "pago" }, { id: "erro" }, { id: "aberto" }]).mockResolvedValueOnce([]);
    sync.mockImplementation(async (id: string) => {
      if (id === "erro") throw new Error("522");
      return { status: id === "pago" ? "paid" : "pending" };
    });
    const r = await reconcilePayments();
    expect(r).toMatchObject({ checked: 3, recovered: ["pago"], errors: 1 });
    expect(deliver).not.toHaveBeenCalled();
  });

  it("entrega de novo o pedido pago que ficou sem acesso", async () => {
    rows.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "x" }, { id: "y" }]);
    deliver.mockImplementation(async (id: string) => [{ deliveryStatus: id === "x" ? "DELIVERED" : "FAILED" }]);
    expect((await reconcilePayments()).redelivered).toEqual(["x"]);
  });
});
