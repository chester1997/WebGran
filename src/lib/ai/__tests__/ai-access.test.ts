import { expect, it, vi } from "vitest";

vi.mock("@/lib/encryption", () => ({ decrypt: (v: string) => v, encrypt: (v: string) => v }));
vi.mock("@/db", () => {
  const q = { from: () => q, where: async () => settings };
  const settings = new Proxy([] as unknown[], {});
  return { db: { select: () => q }, settings };
});

import { aiAvailableFor, AI_KEYS } from "../openrouter";
import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import * as mocked from "@/db";

it("com a IA ligada, só a conta proprietária usa; vendedores ficam bloqueados", async () => {
  (mocked as unknown as { settings: unknown[] }).settings.push({ key: AI_KEYS.apiKey, value: "chave" });
  expect(await aiAvailableFor({ id: OWNER_USER_ID })).toBe(true);
  expect(await aiAvailableFor({ id: "vendedor", email: "v@loja.com" })).toBe(false);
  expect(await aiAvailableFor(null)).toBe(false);
});
