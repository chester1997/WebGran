import crypto from "node:crypto";
import dns from "node:dns";
import https from "node:https";
import net from "node:net";

/** Faixas internas: um webhook nunca pode apontar para a rede do servidor. */
// Uma lista por família: numa só, a regra ::ffff:0:0/96 casaria com todo IPv4.
const blocked4 = new net.BlockList();
const blocked6 = new net.BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked4.addSubnet(ip, bits, "ipv4");
for (const [ip, bits] of [
  ["::", 96], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) blocked6.addSubnet(ip, bits, "ipv6");

export function isBlockedIp(ip: string): boolean {
  const v = net.isIP(ip);
  return v === 0 || (v === 6 ? blocked6.check(ip, "ipv6") : blocked4.check(ip, "ipv4"));
}

export function parseWebhookUrl(raw: string): { ok: true; url: URL } | { ok: false; error: string } {
  let url: URL;
  try {
    url = new URL(String(raw || "").trim());
  } catch {
    return { ok: false, error: "URL inválida." };
  }
  if (url.protocol !== "https:") return { ok: false, error: "A URL precisa começar com https://" };
  if (url.username || url.password) return { ok: false, error: "A URL não pode ter usuário e senha." };
  if (url.port && url.port !== "8443") return { ok: false, error: "Use a porta padrão do HTTPS." };
  if (url.href.length > 500) return { ok: false, error: "URL muito longa." };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) ? isBlockedIp(host) : !host.includes(".")) return { ok: false, error: "Essa URL não é pública." };
  return { ok: true, url };
}

/** Confere o IP na hora de conectar, para o DNS não trocar o destino depois da validação. */
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { family: options.family, hints: options.hints, all: true }, (err, list) => {
    if (err) return callback(err, "", 0);
    if (!list.length || list.some((a) => isBlockedIp(a.address))) {
      return callback(Object.assign(new Error("A URL aponta para um endereço interno."), { code: "EBLOCKED" }), "", 0);
    }
    if (options.all) return (callback as (e: null, l: dns.LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

export const signBody = (secret: string, timestamp: string, body: string) =>
  `sha256=${crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;

export interface SendResult { ok: boolean; status: number | null; error: string | null }

/** POST assinado. Não segue redirecionamento e nunca lança. */
export function sendWebhook(rawUrl: string, secret: string, event: string, deliveryId: string, data: unknown): Promise<SendResult> {
  const parsed = parseWebhookUrl(rawUrl);
  if (!parsed.ok) return Promise.resolve({ ok: false, status: null, error: parsed.error });
  const body = JSON.stringify(data);
  const ts = String(Math.floor(Date.now() / 1000));
  return new Promise((resolve) => {
    const req = https.request(
      parsed.url,
      {
        method: "POST",
        agent: false,
        lookup: safeLookup,
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          "User-Agent": "WebGran-Webhooks/1.0",
          "x-webgran-event": event,
          "x-webgran-delivery": deliveryId,
          "x-webgran-timestamp": ts,
          "x-webgran-signature": signBody(secret, ts, body),
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        res.on("error", () => {});
        res.destroy();
        const ok = status >= 200 && status < 300;
        resolve({ ok, status, error: ok ? null : `O servidor respondeu ${status}.` });
      }
    );
    req.on("error", (e: NodeJS.ErrnoException) => {
      const error =
        e.name === "AbortError" || e.name === "TimeoutError" ? "O servidor demorou mais de 8 segundos."
        : e.code === "EBLOCKED" ? e.message
        : e.code === "ENOTFOUND" ? "Endereço não encontrado."
        : `Falha na conexão (${e.code || "erro"}).`;
      resolve({ ok: false, status: null, error });
    });
    req.end(body);
  });
}
