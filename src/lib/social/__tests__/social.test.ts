import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/integrations/db-util", () => ({ rows: vi.fn(), str: (v: unknown) => (v == null ? null : String(v)) }));
vi.mock("@/db", () => ({ db: {} }));

import { authorizeUrl, needsRefresh, pkce } from "../networks";
import { cleanSlots, nextFreeSlot, postError } from "../service";

const at = (s: string) => new Date(s);

describe("fila de horários (Brasília)", () => {
  const slots = ["09:00", "14:00", "20:00"];
  it("pega o próximo horário de hoje", () => {
    // 10h em Brasília = 13h UTC
    expect(nextFreeSlot(slots, [], at("2027-01-10T13:00:00Z")).toISOString()).toBe("2027-01-10T17:00:00.000Z");
  });
  it("pula os ocupados e vira o dia", () => {
    const taken = [at("2027-01-10T17:00:00Z"), at("2027-01-10T23:00:00Z")];
    expect(nextFreeSlot(slots, taken, at("2027-01-10T13:00:00Z")).toISOString()).toBe("2027-01-11T12:00:00.000Z");
  });
  it("não marca em cima da hora", () => {
    expect(nextFreeSlot(slots, [], at("2027-01-10T16:59:00Z")).toISOString()).toBe("2027-01-10T23:00:00.000Z");
  });
  it("limpa horários digitados", () => {
    expect(cleanSlots(["20:00", "9:00", "09:00", "25:00", "09:00", "14:30"])).toEqual(["09:00", "14:30", "20:00"]);
  });
});

describe("conferência do post", () => {
  const ok = { images: ["https://cdn/x.jpg"], caption: "oi", networks: ["x" as const], when: "queue" };
  it("aceita o básico", () => expect(postError(ok, ["x"])).toBeNull());
  it("exige rede conectada, imagem e texto dentro do limite", () => {
    expect(postError({ ...ok, networks: [] }, ["x"])).toContain("rede");
    expect(postError(ok, ["instagram"])).toContain("Conecte o X");
    expect(postError({ ...ok, images: [] }, ["x"])).toContain("imagem");
    expect(postError({ ...ok, images: Array(5).fill("https://a") }, ["x"])).toContain("até 4");
    expect(postError({ ...ok, caption: "a".repeat(281) }, ["x"])).toContain("280");
    expect(postError({ ...ok, caption: "a".repeat(281), networks: ["instagram"] }, ["instagram"])).toBeNull();
    expect(postError({ ...ok, when: "2020-01-01T00:00:00Z" }, ["x"])).toContain("data");
  });
});

describe("login e acesso", () => {
  it("monta o endereço de login de cada rede", () => {
    process.env.X_CLIENT_ID = "xid"; process.env.X_CLIENT_SECRET = "s";
    process.env.INSTAGRAM_APP_ID = "ig"; process.env.INSTAGRAM_APP_SECRET = "s";
    process.env.TIKTOK_CLIENT_KEY = "tt"; process.env.TIKTOK_CLIENT_SECRET = "s";
    process.env.NEXT_PUBLIC_APP_URL = "https://webgran.online";
    const { challenge } = pkce();
    const x = new URL(authorizeUrl("x", "st", challenge));
    expect(x.origin + x.pathname).toBe("https://x.com/i/oauth2/authorize");
    expect(x.searchParams.get("redirect_uri")).toBe("https://www.webgran.online/api/social/callback/x");
    expect(x.searchParams.get("scope")).toContain("media.write");
    expect(x.searchParams.get("code_challenge_method")).toBe("S256");
    expect(new URL(authorizeUrl("instagram", "st", challenge)).searchParams.get("scope")).toBe("instagram_business_basic,instagram_business_content_publish");
    expect(new URL(authorizeUrl("tiktok", "st", challenge)).searchParams.get("client_key")).toBe("tt");
  });
  it("renova antes de vencer", () => {
    const now = Date.now();
    const t = (ms: number) => ({ access: "a", refresh: "r", expiresAt: new Date(now + ms), refreshExpiresAt: null });
    expect(needsRefresh("x", t(60_000), now)).toBe(true);
    expect(needsRefresh("x", t(3_600_000), now)).toBe(false);
    expect(needsRefresh("instagram", t(5 * 86_400_000), now)).toBe(true);
    expect(needsRefresh("instagram", t(50 * 86_400_000), now)).toBe(false);
  });
});

describe("imagem enviada", () => {
  it("vira JPEG dentro da proporção do Instagram, sem cortar", async () => {
    const uploads: { buf: Buffer; path: string }[] = [];
    vi.doMock("@/lib/storage/provider", () => ({ getStorageProvider: () => ({ upload: async (buf: Buffer, path: string) => (uploads.push({ buf, path }), { url: `https://cdn.x/${path}` }) }) }));
    vi.resetModules();
    const { storeImage } = await import("../service");
    const sharp = (await import("sharp")).default;
    for (const [w, h, ew, eh] of [[3000, 1000, 1440, 754], [800, 2000, 1152, 1440], [1200, 1200, 1200, 1200]] as const) {
      const png = await sharp({ create: { width: w, height: h, channels: 4, background: "#3b82f6" } }).png().toBuffer();
      const url = await storeImage("loja-1", png);
      const meta = await sharp(uploads.at(-1)!.buf).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", ew, eh]);
      expect(url).toMatch(/^https:\/\/cdn\.x\/stores\/loja-1\/social\/.+\.jpg$/);
    }
  });
});
