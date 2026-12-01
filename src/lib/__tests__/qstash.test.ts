import { describe, it, expect, beforeEach } from "vitest";
import { createHash, createHmac } from "crypto";
import { verifyQstashSignature } from "@/lib/qstash";

const b64url = (b: Buffer) => b.toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

function sign(key: string, body: string, claims: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const p = b64url(
    Buffer.from(
      JSON.stringify({
        iss: "Upstash",
        sub: "https://x/api/qstash/flow-jobs",
        iat: now,
        nbf: now,
        exp: now + 300,
        body: b64url(createHash("sha256").update(body).digest()),
        ...claims,
      }),
    ),
  );
  const s = b64url(createHmac("sha256", key).update(`${h}.${p}`).digest());
  return `${h}.${p}.${s}`;
}

describe("verifyQstashSignature", () => {
  beforeEach(() => {
    process.env.QSTASH_CURRENT_SIGNING_KEY = "sig_current";
    process.env.QSTASH_NEXT_SIGNING_KEY = "sig_next";
  });

  it("aceita assinatura com a chave atual ou a próxima", () => {
    expect(verifyQstashSignature(sign("sig_current", "{}"), "{}")).toBe(true);
    expect(verifyQstashSignature(sign("sig_next", "{}"), "{}")).toBe(true);
  });

  it("recusa chave errada, corpo alterado, expirado ou sem assinatura", () => {
    expect(verifyQstashSignature(sign("outra", "{}"), "{}")).toBe(false);
    expect(verifyQstashSignature(sign("sig_current", "{}"), '{"a":1}')).toBe(false);
    expect(verifyQstashSignature(sign("sig_current", "{}", { exp: 1 }), "{}")).toBe(false);
    expect(verifyQstashSignature(null, "{}")).toBe(false);
  });
});
