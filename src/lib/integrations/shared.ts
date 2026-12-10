/** Tipos e regras das Integrações — seguro para importar em componentes de cliente. */

export const EVENT_KINDS = ["lead", "order_created", "payment_approved"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const EVENT_LABEL: Record<EventKind, string> = {
  lead: "Novo lead",
  order_created: "Pedido gerado",
  payment_approved: "Pagamento aprovado",
};
export const isEventKind = (v: unknown): v is EventKind => EVENT_KINDS.includes(v as EventKind);

export const PROVIDERS = ["utmify", "meta", "tiktok"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
/** Tudo que o link guarda do anúncio. */
export const PARAM_KEYS = [...UTM_KEYS, "src", "sck", "fbclid", "ttclid"] as const;
export type TrackingParams = Partial<Record<(typeof PARAM_KEYS)[number], string>>;

/** Fica só com os parâmetros conhecidos, limpos e curtos. */
export function cleanParams(get: (key: string) => unknown): TrackingParams {
  const out: TrackingParams = {};
  for (const k of PARAM_KEYS) {
    const raw = get(k);
    if (typeof raw !== "string") continue;
    const v = Array.from(raw).filter((c) => c >= " ").join("").trim().slice(0, k === "fbclid" || k === "ttclid" ? 500 : 200);
    if (v) out[k] = v;
  }
  return out;
}

export const LINK_BASE = "https://www.webgran.online/r/";
/** Prefixo do ?start= que o redirecionador usa. */
export const START_PREFIX = "tk_";

export interface BotOption { id: string; label: string }

export interface TrackingRow {
  id: string;
  scope: string;
  provider: Provider;
  externalId: string | null;
  active: boolean;
  sent: number;
  failed: number;
  lastError: string | null;
}

export interface LinkRow {
  id: string;
  name: string;
  code: string;
  botId: string;
  backupBotId: string | null;
  useBackup: boolean;
  utm: TrackingParams;
  active: boolean;
  clicks: number;
  leads: number;
  sales: number;
  revenueCents: number;
}

export interface WebhookRow {
  id: string;
  name: string;
  url: string;
  events: EventKind[];
  active: boolean;
  sent: number;
  failed: number;
}

export interface DeliveryRow {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  lastStatus: number | null;
  lastError: string | null;
  createdAt: string | null;
}

/** Minutos até a próxima tentativa; acabou a lista, a entrega falhou de vez. */
export const RETRY_MINUTES = [1, 5, 30, 120, 360];
