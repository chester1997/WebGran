import { describe, it, expect, vi, beforeEach } from "vitest";

const findAccess = vi.fn();
const findOrder = vi.fn();
const set = vi.fn();
vi.mock("@/db", () => ({
  db: {
    query: { accesses: { findFirst: (...a: unknown[]) => findAccess(...a) }, orders: { findFirst: (...a: unknown[]) => findOrder(...a) } },
    update: () => ({ set: (v: unknown) => (set(v), { where: async () => {} }) }),
  },
}));
vi.mock("@/lib/encryption", () => ({ decrypt: (v: string) => v }));
const member = vi.fn();
const create = vi.fn();
const revoke = vi.fn();
vi.mock("@/lib/delivery/telegram-delivery-service", () => ({
  TelegramDeliveryService: {
    checkBuyerMembership: () => member(),
    createTelegramInvite: () => create(),
    revokeInvite: (...a: unknown[]) => revoke(...a),
  },
}));
import { AccessLifecycleService as S } from "../access-lifecycle-service";

const min = 60_000;
const access = (ageMs: number) => ({
  id: "a1", orderId: "o1", storeId: "s1", status: "ACTIVE", inviteLink: "https://t.me/+old", inviteExpiresAt: null, expiresAt: null,
  updatedAt: new Date(Date.now() - ageMs),
  product: { id: "p1", deliveryType: "telegram", deliveryValue: "-1001", duration: "lifetime", botId: null, status: "deleted" },
  customer: { telegramUserId: "77" },
  store: { id: "s1", slug: "loja", bots: [{ id: "b1", status: "active", tokenEncrypted: "t" }] },
});

describe("convite de uso único", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findOrder.mockResolvedValue({ status: "paid", paymentMethod: "pix", paymentId: "1" });
    member.mockResolvedValue(false);
    create.mockResolvedValue({ inviteLink: "https://t.me/+new", expireDate: null });
  });

  it("cliente identificado fora do grupo recebe um convite novo e o antigo é cancelado", async () => {
    findAccess.mockResolvedValue(access(10 * min));
    const r = await S.resolveAccessDestination("a1", "loja", "77");
    expect(r.destinationUrl).toBe("https://t.me/+new");
    expect(revoke).toHaveBeenCalledWith("t", "-1001", "https://t.me/+old");
  });

  it("logo após a entrega mantém o mesmo convite", async () => {
    findAccess.mockResolvedValue(access(1 * min));
    expect((await S.resolveAccessDestination("a1", "loja", "77")).destinationUrl).toBe("https://t.me/+old");
    expect(create).not.toHaveBeenCalled();
  });

  it("sem identificação renova no máximo uma vez por dia", async () => {
    findAccess.mockResolvedValue(access(60 * min));
    expect((await S.resolveAccessDestination("a1", "loja")).destinationUrl).toBe("https://t.me/+old");
    findAccess.mockResolvedValue(access(25 * 60 * min));
    expect((await S.resolveAccessDestination("a1", "loja")).destinationUrl).toBe("https://t.me/+new");
  });

  it("abrir a lista de acessos não renova nada", async () => {
    findAccess.mockResolvedValue(access(99 * 60 * min));
    await S.resolveAccessDestination("a1", "loja", undefined, { renewInvite: false });
    expect(create).not.toHaveBeenCalled();
  });

  it("se o Telegram falhar, devolve o convite que já existe", async () => {
    findAccess.mockResolvedValue(access(10 * min));
    create.mockRejectedValue(new Error("sem permissão"));
    const r = await S.resolveAccessDestination("a1", "loja", "77");
    expect(r).toMatchObject({ success: true, destinationUrl: "https://t.me/+old" });
    expect(revoke).not.toHaveBeenCalled();
  });

  it("quem já está no grupo vai direto, sem convite", async () => {
    member.mockResolvedValue(true);
    findAccess.mockResolvedValue(access(10 * min));
    expect((await S.resolveAccessDestination("a1", "loja", "77")).destinationType).toBe("DIRECT_CHAT");
    expect(create).not.toHaveBeenCalled();
  });
});
