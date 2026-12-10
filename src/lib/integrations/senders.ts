import crypto from "crypto";
import type { EventKind, Provider, TrackingParams } from "./shared";
import type { SendResult } from "./webhook-http";

/** Conteúdo de um evento, igual para webhooks e pixels. */
export interface EventPayload {
  bot: { id: string; username: string } | null;
  customer: { telegram_id: string; name: string; username: string | null } | null;
  order: {
    id: string;
    total: number;
    currency: string;
    payment_method: string;
    created_at: string;
    paid_at: string | null;
    items: { id: string; name: string; quantity: number; price: number }[];
  } | null;
  tracking: TrackingParams;
  link: string | null;
  /** Hora do clique no anúncio (para o fbc da Meta). */
  clicked_at?: number | null;
}

const sha256 = (v: string) => crypto.createHash("sha256").update(v.trim().toLowerCase()).digest("hex");
const stamp = (iso: string) => new Date(iso).toISOString().slice(0, 19).replace("T", " ");

async function post(url: string, body: unknown, headers: Record<string, string> = {}): Promise<SendResult> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const text = (await res.text()).slice(0, 2000);
    // O TikTok responde 200 mesmo quando recusa: o resultado vem em "code"
    let code = 0;
    try {
      const parsed = JSON.parse(text)?.code;
      if (typeof parsed === "number") code = parsed;
    } catch {}
    const ok = res.ok && code === 0;
    return { ok, status: res.status, error: ok ? null : text.slice(0, 200) || `Resposta ${res.status}` };
  } catch (e) {
    return { ok: false, status: null, error: (e as Error)?.name === "TimeoutError" ? "Sem resposta em 8 segundos." : "Falha na conexão." };
  }
}

/** Mesmo id de evento do Meus Fluxos: se o pixel estiver nos dois lugares, a plataforma de anúncio conta uma vez só. */
export function adEventId(kind: EventKind, storeId: string, p: EventPayload, at: number): string {
  if (kind === "lead" || !p.order) return `lead-${storeId}-${p.customer?.telegram_id}-${Math.floor(at / 3600)}`;
  return `${kind === "order_created" ? "checkout" : "purchase"}-${p.order.id}`;
}

export function buildMeta(kind: EventKind, storeId: string, p: EventPayload, at: number) {
  const [first, ...rest] = (p.customer?.name || "").split(" ").filter(Boolean);
  const o = p.order;
  const fbclid = p.tracking.fbclid;
  return {
    event_name: kind === "lead" ? "Lead" : kind === "order_created" ? "InitiateCheckout" : "Purchase",
    event_time: at,
    event_id: adEventId(kind, storeId, p, at),
    action_source: "chat",
    user_data: {
      external_id: [sha256(p.customer?.telegram_id || p.order?.id || "")],
      ...(first ? { fn: [sha256(first)] } : {}),
      ...(rest.length ? { ln: [sha256(rest.join(" "))] } : {}),
      ...(fbclid ? { fbc: `fb.1.${p.clicked_at || at * 1000}.${fbclid}` } : {}),
    },
    ...(o ? { custom_data: { currency: o.currency, value: o.total, content_name: o.items[0]?.name, content_ids: o.items.map((i) => i.id), content_type: "product" } } : {}),
  };
}

export function buildTikTok(kind: EventKind, storeId: string, p: EventPayload, at: number) {
  const o = p.order;
  return {
    event: kind === "lead" ? "Lead" : kind === "order_created" ? "InitiateCheckout" : "CompletePayment",
    event_time: at,
    event_id: adEventId(kind, storeId, p, at),
    user: { external_id: sha256(p.customer?.telegram_id || o?.id || ""), ...(p.tracking.ttclid ? { ttclid: p.tracking.ttclid } : {}) },
    ...(o ? { properties: { currency: o.currency, value: o.total, content_type: "product", contents: o.items.map((i) => ({ content_id: i.id, content_name: i.name, price: i.price, quantity: i.quantity })) } } : {}),
  };
}

export function buildUtmify(kind: EventKind, p: EventPayload) {
  const o = p.order!;
  const cents = Math.round(o.total * 100);
  const t = p.tracking;
  // O total dos produtos precisa bater com o pedido: com desconto ou vários itens, vai uma linha só
  const single = o.items.length === 1 && o.items[0].quantity === 1;
  const name = o.items.map((i) => i.name).join(" + ").slice(0, 120) || "Pedido";
  return {
    orderId: o.id,
    platform: "WebGran",
    paymentMethod: o.payment_method === "credit_card" ? "credit_card" : "pix",
    status: kind === "payment_approved" ? "paid" : "waiting_payment",
    createdAt: stamp(o.created_at),
    approvedDate: kind === "payment_approved" ? stamp(o.paid_at || new Date().toISOString()) : null,
    refundedAt: null,
    customer: {
      name: p.customer?.name || "Cliente",
      email: `tg${p.customer?.telegram_id || o.id}@telegram.webgran.app`,
      phone: null,
      document: null,
      country: "BR",
    },
    products: [{ id: single ? o.items[0].id : o.id, name, planId: null, planName: null, quantity: 1, priceInCents: cents }],
    trackingParameters: {
      src: t.src || null,
      sck: t.sck || null,
      utm_source: t.utm_source || null,
      utm_campaign: t.utm_campaign || null,
      utm_medium: t.utm_medium || null,
      utm_content: t.utm_content || null,
      utm_term: t.utm_term || null,
    },
    commission: { totalPriceInCents: cents, gatewayFeeInCents: 0, userCommissionInCents: cents },
    isTest: false,
  };
}

export async function sendToProvider(
  provider: Provider, token: string, externalId: string | null, kind: EventKind, storeId: string, p: EventPayload, at: number
): Promise<SendResult> {
  if (provider === "utmify") {
    if (!p.order) return { ok: true, status: null, error: null };
    return post("https://api.utmify.com.br/api-credentials/orders", buildUtmify(kind, p), { "x-api-token": token });
  }
  if (provider === "meta") {
    return post(`https://graph.facebook.com/v23.0/${encodeURIComponent(externalId || "")}/events`, { data: [buildMeta(kind, storeId, p, at)], access_token: token });
  }
  return post(
    "https://business-api.tiktok.com/open_api/v1.3/event/track/",
    { event_source: "web", event_source_id: externalId, data: [buildTikTok(kind, storeId, p, at)] },
    { "Access-Token": token }
  );
}
