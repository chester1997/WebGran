import { OWNER_USER_ID } from "@/lib/bots/owner-guard";
import { pushinPayProvider } from "@/lib/payments/providers/pushinpay";

/** Pix que a própria plataforma recebe (Start, Pro e Biblioteca de Vídeos): PushinPay da conta proprietária. */

/** A PushinPay recusou a cobrança (ex.: valor acima do limite da conta). */
export class PlatformPixError extends Error {}

async function token(): Promise<string> {
  const conn = await pushinPayProvider.getPushinPayConnection(OWNER_USER_ID);
  if (!conn?.token) throw new Error("PushinPay da plataforma não está conectada.");
  return conn.token;
}

export async function createPlatformPix(kind: "plan" | "video", id: string, amountCents: number): Promise<{ paymentId: string; pixCode: string; expiresAt: string }> {
  const app = (process.env.NEXT_PUBLIC_APP_URL || "https://www.webgran.online").replace(/\/+$/, "").replace("://webgran.online", "://www.webgran.online");
  const res = await fetch(`${pushinPayProvider.getBaseUrl()}/pix/cashIn`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await token()}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ value: amountCents, webhook_url: `${app}/api/webhooks/pushinpay/platform?k=${kind}&p=${id}` }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.id || !data?.qr_code) {
    const reason = String(data?.message || data?.error || `HTTP ${res.status}`).slice(0, 200);
    console.error("[platform-pix] cash-in recusado:", res.status, amountCents, reason);
    throw new PlatformPixError(reason);
  }
  return { paymentId: String(data.id), pixCode: String(data.qr_code), expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() };
}

/** Confere na PushinPay se o Pix foi mesmo pago, e pelo valor certo. */
export async function isPlatformPixPaid(paymentId: string, amountCents: number): Promise<boolean> {
  const tx = await pushinPayProvider.getPixPaymentStatus(paymentId, await token());
  return !!tx && String(tx.id).toLowerCase() === paymentId.toLowerCase() && String(tx.status).toLowerCase() === "paid" && Number(tx.value) === amountCents;
}
