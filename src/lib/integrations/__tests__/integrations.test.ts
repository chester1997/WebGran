import crypto from "crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
import { adEventId, buildMeta, buildTikTok, buildUtmify, type EventPayload } from "../senders";
import { cleanParams } from "../shared";
import { isBlockedIp, parseWebhookUrl, signBody } from "../webhook-http";
import { isCrawler } from "../links";

const payload: EventPayload = {
  bot: { id: "b", username: "meu_bot" },
  customer: { telegram_id: "123", name: "Maria Silva", username: null },
  order: { id: "o1", total: 29.9, currency: "BRL", payment_method: "pix", created_at: "2026-12-10T18:00:00.000Z", paid_at: "2026-12-10T18:02:00.000Z", items: [{ id: "p", name: "Plano", quantity: 2, price: 20 }] },
  tracking: { utm_source: "FB", fbclid: "abc" },
  link: null,
  clicked_at: 1000,
};

describe("webhooks", () => {
  it.each(["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.0.1", "172.16.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "lixo"])("bloqueia o IP interno %s", (ip) => {
    expect(isBlockedIp(ip)).toBe(true);
  });
  it.each(["8.8.8.8", "2606:4700:4700::1111"])("aceita o IP público %s", (ip) => expect(isBlockedIp(ip)).toBe(false));
  it.each(["http://site.com", "https://localhost/x", "https://127.0.0.1", "https://[::1]/", "https://a:b@site.com", "https://site.com:22", "nada", "https://2130706433/"])("recusa %s", (u) => {
    expect(parseWebhookUrl(u).ok).toBe(false);
  });
  it("aceita https público", () => expect(parseWebhookUrl("https://site.com/hook?x=1").ok).toBe(true));
  it("assina timestamp.corpo", () => {
    expect(signBody("k", "1", "{}")).toBe(`sha256=${crypto.createHmac("sha256", "k").update("1.{}").digest("hex")}`);
  });
});

describe("pixels", () => {
  it("usa o mesmo id de evento do Meus Fluxos, para não contar duas vezes", () => {
    expect(adEventId("payment_approved", "s", payload, 0)).toBe("purchase-o1");
    expect(adEventId("order_created", "s", payload, 0)).toBe("checkout-o1");
    expect(adEventId("lead", "s", { ...payload, order: null }, 7200)).toBe("lead-s-123-2");
  });
  it("Meta: compra com valor e clique do anúncio, sem dado pessoal aberto", () => {
    const e = buildMeta("payment_approved", "s", payload, 10);
    expect(e).toMatchObject({ event_name: "Purchase", custom_data: { value: 29.9, currency: "BRL" }, user_data: { fbc: "fb.1.1000.abc" } });
    expect(JSON.stringify(e)).not.toMatch(/Maria|"123"/);
  });
  it("TikTok: nomes dos eventos", () => {
    expect(buildTikTok("order_created", "s", payload, 1).event).toBe("InitiateCheckout");
    expect(buildTikTok("payment_approved", "s", payload, 1).event).toBe("CompletePayment");
  });
  it("UTMify: produtos somam o total do pedido", () => {
    const u = buildUtmify("payment_approved", payload);
    expect(u.status).toBe("paid");
    expect(u.products.reduce((n, p) => n + p.priceInCents * p.quantity, 0)).toBe(2990);
    expect(u.trackingParameters.utm_source).toBe("FB");
    expect(u.approvedDate).toBe("2026-12-10 18:02:00");
  });
});

describe("links", () => {
  it("guarda só parâmetros conhecidos", () => {
    const q = new URLSearchParams("utm_source=FB&senha=1&utm_term=" + "x".repeat(400));
    const p = cleanParams((k) => q.get(k));
    expect(Object.keys(p)).toEqual(["utm_source", "utm_term"]);
    expect(p.utm_term).toHaveLength(200);
  });
  it("separa gente de robô", () => {
    expect(isCrawler("facebookexternalhit/1.1")).toBe(true);
    expect(isCrawler("")).toBe(true);
    expect(isCrawler("Mozilla/5.0 (Linux; Android 10; CUBOT X30) [FBAN/EMA;FBAV/400]")).toBe(false);
    expect(isCrawler("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Instagram 300.0")).toBe(false);
  });
});
