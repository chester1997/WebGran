import { describe, it, expect, vi, beforeEach } from "vitest";

const getCurrentUser = vi.fn();
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => getCurrentUser() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error("REDIRECT:" + to); } }));
vi.mock("@/db", () => ({ db: { query: { stores: { findFirst: vi.fn() } } } }));

import {
  PLATFORM_V2_RELEASED,
  hasPlatformV2,
  verifyPlatformV2ActionAccess,
  verifyOwnerActionAccess,
  requirePlatformV2Account,
  canUseWebStore,
  isWebStorePioneer,
  OWNER_USER_ID,
} from "@/lib/bots/owner-guard";
import { recoveryAllowedForOwner } from "@/lib/marketing/sales-recovery";

const seller = { id: "vendedor-comum", email: "vendedor@loja.com", role: "seller" };
const owner = { id: OWNER_USER_ID, email: "x@y.z", role: "admin" };

describe("Liberação do Redesign V2 para todos os vendedores", () => {
  beforeEach(() => getCurrentUser.mockReset());

  it("a chave está ligada", () => {
    expect(PLATFORM_V2_RELEASED).toBe(true);
  });

  it("qualquer vendedor logado vê o V2; sem login, não", () => {
    expect(hasPlatformV2(seller)).toBe(true);
    expect(hasPlatformV2(owner)).toBe(true);
    expect(hasPlatformV2(null)).toBe(false);
    expect(hasPlatformV2({ id: "" })).toBe(false);
  });

  it("ações liberadas exigem login, mas aceitam qualquer vendedor", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect((await verifyPlatformV2ActionAccess()).authorized).toBe(false);
    getCurrentUser.mockResolvedValue(seller);
    expect((await verifyPlatformV2ActionAccess()).authorized).toBe(true);
  });

  it("páginas liberadas mandam para o login sem sessão", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(requirePlatformV2Account()).rejects.toThrow("REDIRECT:/login");
    getCurrentUser.mockResolvedValue(seller);
    await expect(requirePlatformV2Account()).resolves.toEqual(seller);
  });

  it("continua restrito ao proprietário: ações de teste (Repost); Loja Web liberada sem tirar produtos dos bots", async () => {
    getCurrentUser.mockResolvedValue(seller);
    expect((await verifyOwnerActionAccess()).authorized).toBe(false);
    getCurrentUser.mockResolvedValue(owner);
    expect((await verifyOwnerActionAccess()).authorized).toBe(true);
    expect(canUseWebStore(seller)).toBe(true);
    expect(canUseWebStore(null)).toBe(false);
    expect(isWebStorePioneer(seller)).toBe(false);
    expect(isWebStorePioneer(owner)).toBe(true);
  });

  it("Recuperação de vendas liberada para qualquer loja com dono", () => {
    expect(recoveryAllowedForOwner("qualquer-dono")).toBe(true);
    expect(recoveryAllowedForOwner(null)).toBe(false);
  });
});
