import { describe, it, expect, vi, beforeEach } from "vitest";

let ownerRow: { id: string; email: string | null } | null = null;
const visRows = [{ productId: "bot-only" }];
const generalRows = [{ id: "geral-1" }, { id: "geral-2" }];

vi.mock("@/db", () => ({
  db: {
    select: () => ({ from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => (ownerRow ? [ownerRow] : []) }) }) }) }),
    query: {
      productBotVisibility: { findMany: async () => visRows, findFirst: async () => null },
      products: { findMany: async () => generalRows, findFirst: async () => ({ id: "geral-1" }) },
    },
  },
}));

import { CatalogResolverService } from "@/lib/products/catalog-resolver";
import { OWNER_USER_ID } from "@/lib/bots/owner-guard";

describe("Produtos “Loja geral” no bot", () => {
  beforeEach(() => {
    ownerRow = { id: "vendedora", email: "vendedora@loja.com" };
  });

  it("loja sem Loja Web: aparecem no bot junto com os do bot", async () => {
    const ids = await CatalogResolverService.getVisibleProductIds("loja", "bot-1");
    expect(ids.sort()).toEqual(["bot-only", "geral-1", "geral-2"]);
    expect(await CatalogResolverService.isProductVisible("geral-1", "loja", "bot-1")).toBe(true);
  });

  it("loja com Loja Web (proprietário): continuam só na Loja Web", async () => {
    ownerRow = { id: OWNER_USER_ID, email: null };
    expect(await CatalogResolverService.getVisibleProductIds("loja", "bot-1")).toEqual(["bot-only"]);
    expect(await CatalogResolverService.isProductVisible("geral-1", "loja", "bot-1")).toBe(false);
  });
});
