// Estes testes valem com a Assinatura liberada para todos
process.env.WEBGRAN_TEST_PLANS = "1";
import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();
vi.mock("@neondatabase/serverless", () => ({ neon: () => query }));
vi.mock("next-auth/middleware", () => ({ withAuth: (fn: unknown) => fn }));

import { NextRequest } from "next/server";
import middleware from "@/middleware";

const call = (method: string, path: string, token: unknown = { id: "u1", role: "seller" }) => {
  const req = new NextRequest(`https://x.com${path}`, { method });
  return (middleware as unknown as (r: unknown) => Promise<Response | undefined>)(Object.assign(req, { nextauth: { token } }));
};

describe("Middleware com o plano vencido", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = "postgresql://x";
    query.mockReset().mockResolvedValue([{ plan: "start", period_end: "2020-01-01T00:00:00Z" }]);
  });
  it("deixa ver as páginas e pagar", async () => {
    expect(await call("GET", "/seller/products")).toBeUndefined();
    expect(await call("POST", "/seller/assinatura")).toBeUndefined();
    expect(query).not.toHaveBeenCalled();
  });
  it("recusa ações do painel com o texto que a tela mostra", async () => {
    const r = await call("POST", "/seller/products");
    expect(r?.status).toBe(403);
    expect(r?.headers.get("content-type")).toBe("text/plain");
    expect(await r!.text()).toContain("Seu plano venceu");
  });
  it("recusa as APIs do painel em JSON", async () => {
    const r = await call("DELETE", "/api/seller/videos/1");
    expect(r?.status).toBe(403);
    expect(await r!.json()).toMatchObject({ success: false });
  });
  it("sem login, a própria rota responde", async () => {
    expect(await call("POST", "/api/seller/videos/bulk-delete", null)).toBeUndefined();
  });
  it("com o plano em dia, nada muda", async () => {
    query.mockResolvedValue([{ plan: "start", period_end: "2999-01-01T00:00:00Z" }]);
    expect(await call("POST", "/seller/products")).toBeUndefined();
  });
});
