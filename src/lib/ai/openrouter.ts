import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { encrypt, decrypt } from "@/lib/encryption";
import { isOwnerUser } from "@/lib/bots/owner-guard";

/**
 * Agente de IA da WebGran via OpenRouter, usando só modelos GRATUITOS.
 * A chave e os modelos ficam em system_settings (painel admin → IA). O vendedor nunca vê
 * qual modelo foi usado. Se um modelo grátis falhar (fila, limite, fora do ar), tenta o próximo.
 */

export const AI_KEYS = {
  apiKey: "ai_openrouter_key",
  enabled: "ai_enabled",
  textModel: "ai_text_model",
  visionModel: "ai_vision_model",
} as const;

/** "auto" = a WebGran escolhe entre os gratuitos e troca sozinha se um falhar. */
export const AUTO_MODEL = "auto";

export interface AiSettings {
  enabled: boolean;
  hasKey: boolean;
  keyHint: string | null;
  textModel: string;
  visionModel: string;
}

export interface FreeModel {
  id: string;
  name: string;
  context: number;
  vision: boolean;
}

const API = "https://openrouter.ai/api/v1";

async function readRows(): Promise<Record<string, string>> {
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, Object.values(AI_KEYS)));
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function writeSetting(key: string, value: string) {
  await db
    .insert(systemSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
}

function readKey(raw?: string): string | null {
  if (!raw) return null;
  try {
    const k = decrypt(raw);
    return k && k.trim() ? k.trim() : null;
  } catch {
    return null;
  }
}

export async function getAiSettings(): Promise<AiSettings> {
  try {
    const r = await readRows();
    const key = readKey(r[AI_KEYS.apiKey]);
    return {
      enabled: r[AI_KEYS.enabled] !== "0",
      hasKey: !!key,
      keyHint: key ? `••••${key.slice(-4)}` : null,
      textModel: r[AI_KEYS.textModel] || AUTO_MODEL,
      visionModel: r[AI_KEYS.visionModel] || AUTO_MODEL,
    };
  } catch (err) {
    console.warn("[ai] Falha ao ler configuração:", (err as Error)?.message);
    return { enabled: false, hasKey: false, keyHint: null, textModel: AUTO_MODEL, visionModel: AUTO_MODEL };
  }
}

/** Salva a configuração. `apiKey` vazio mantém a chave atual; `null` apaga. */
export async function saveAiSettings(input: { apiKey?: string | null; enabled: boolean; textModel: string; visionModel: string }) {
  if (input.apiKey === null) await writeSetting(AI_KEYS.apiKey, "");
  else if (typeof input.apiKey === "string" && input.apiKey.trim()) await writeSetting(AI_KEYS.apiKey, encrypt(input.apiKey.trim()));
  await writeSetting(AI_KEYS.enabled, input.enabled ? "1" : "0");
  await writeSetting(AI_KEYS.textModel, cleanModelId(input.textModel));
  await writeSetting(AI_KEYS.visionModel, cleanModelId(input.visionModel));
}

function cleanModelId(v: unknown) {
  const s = String(v ?? "").trim();
  return /^[\w.\-/:]{1,120}$/.test(s) ? s : AUTO_MODEL;
}

/** IA bloqueada para os vendedores por enquanto: só a conta proprietária. Para liberar a todos, troque para true. */
export const AI_RELEASED: boolean = false;

/** A IA aparece para quem está liberado, com a chave cadastrada e ligada no admin. */
export async function aiAvailableFor(user?: { id?: string; email?: string | null } | null): Promise<boolean> {
  if (!user?.id || !(AI_RELEASED || isOwnerUser(user))) return false;
  const s = await getAiSettings();
  return s.enabled && s.hasKey;
}

/* ---------------- Modelos gratuitos ---------------- */

let modelsCache: { at: number; list: FreeModel[] } | null = null;

const isFree = (m: { id?: string; pricing?: Record<string, string> }) => {
  if (String(m.id || "").endsWith(":free")) return true;
  const p = m.pricing || {};
  return Number(p.prompt) === 0 && Number(p.completion) === 0 && Number(p.request || 0) === 0;
};

/** Lista pública de modelos do OpenRouter, filtrada para os gratuitos (cache de 1 hora). */
export async function listFreeModels(force = false): Promise<FreeModel[]> {
  if (!force && modelsCache && Date.now() - modelsCache.at < 3_600_000) return modelsCache.list;
  const res = await fetch(`${API}/models`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`OpenRouter respondeu ${res.status} ao listar modelos.`);
  const json = (await res.json()) as { data?: Array<Record<string, any>> };
  const list: FreeModel[] = (json.data || [])
    .filter((m) => m && typeof m.id === "string" && isFree(m))
    // Roteadores que escolhem modelo pago por conta própria ficam de fora
    .filter((m) => !/^openrouter\/(auto|router)/.test(m.id))
    .map((m) => {
      const inputs: string[] = m.architecture?.input_modalities || [];
      const modality = String(m.architecture?.modality || "");
      const outputs: string[] = m.architecture?.output_modalities || ["text"];
      return {
        id: m.id,
        name: String(m.name || m.id),
        context: Number(m.context_length) || 0,
        vision: inputs.includes("image") || /image.*->/.test(modality),
        textOut: outputs.includes("text"),
      };
    })
    .filter((m) => m.textOut)
    .map(({ textOut: _t, ...m }) => m)
    .sort((a, b) => a.name.localeCompare(b.name));
  modelsCache = { at: Date.now(), list };
  return list;
}

// Famílias que costumam escrever bem em português e seguir instruções de formato.
const TEXT_PREF = [/gemma-4|gemma-3/i, /deepseek/i, /qwen/i, /llama-3\.3|llama-4/i, /gemini/i, /nemotron-3(\.5)?-(ultra|super|lightning)/i, /mistral/i, /gpt-oss/i, /ernie/i, /^openrouter\/free$/i];
const VISION_PREF = [/gemma-4|gemma-3/i, /gemini/i, /qwen.*vl/i, /llama-4|llama.*vision/i, /nemotron.*vl/i, /mistral-small/i, /^openrouter\/free$/i];

function rank(list: FreeModel[], prefs: RegExp[]) {
  const score = (m: FreeModel) => {
    const i = prefs.findIndex((r) => r.test(m.id));
    let sc = i === -1 ? prefs.length : i;
    // Modelos que "pensam" gastam os tokens antes de responder; minúsculos escrevem mal
    if (/reasoning|thinking|-r1\b/i.test(m.id)) sc += 20;
    if (/[-_](0\.5|1|1\.5|1\.7|2|3)b\b/i.test(m.id)) sc += 30;
    return sc;
  };
  return [...list].sort((a, b) => score(a) - score(b) || b.context - a.context);
}

/** Ordem de tentativa: o modelo escolhido no admin (se houver) e depois os melhores gratuitos. */
export async function pickModels(kind: "text" | "vision", chosen: string, max = 3): Promise<string[]> {
  let free: FreeModel[] = [];
  try {
    free = await listFreeModels();
  } catch (err) {
    console.warn("[ai] Lista de modelos indisponível:", (err as Error)?.message);
  }
  const pool = kind === "vision" ? free.filter((m) => m.vision) : free;
  const ranked = rank(pool, kind === "vision" ? VISION_PREF : TEXT_PREF).map((m) => m.id);
  const order = chosen && chosen !== AUTO_MODEL ? [chosen, ...ranked.filter((id) => id !== chosen)] : ranked;
  return order.slice(0, max);
}

/* ---------------- Chamada ---------------- */

export type ChatContent = string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: ChatContent;
}

/** Nenhum modelo respondeu: `details` (modelo → motivo) só é mostrado no admin. */
export class AiBusyError extends Error {
  details: string[];
  hint: string | null;
  constructor(details: string[]) {
    super("A IA está ocupada agora. Tente de novo em alguns segundos.");
    this.details = details;
    this.hint = explainOpenRouterError(details.join(" | "));
  }
}

/** Tradução dos erros mais comuns do OpenRouter para o que fazer no painel deles. */
export function explainOpenRouterError(msg: string): string | null {
  if (/data policy|privacy|No endpoints found matching/i.test(msg))
    return "No OpenRouter, abra Settings → Privacy e libere os modelos gratuitos (“Enable free endpoints that may train on inputs / publish prompts”). Sem isso, nenhum modelo grátis atende.";
  if (/rate limit|429|free-models-per-day|per-day/i.test(msg))
    return "Limite de uso dos modelos gratuitos atingido (por minuto ou por dia). Espere um pouco; contas com pelo menos US$ 10 de crédito no OpenRouter ganham um limite diário bem maior nos modelos grátis.";
  if (/401|403|invalid|User not found|No auth/i.test(msg)) return "A chave parece inválida ou foi desativada. Gere outra em openrouter.ai → Keys.";
  if (/resposta vazia/i.test(msg)) return "O modelo respondeu vazio (comum nos que “pensam” antes). Tente outro modelo ou deixe no Automático.";
  return null;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super("A IA ainda não está configurada.");
  }
}

/**
 * Manda a conversa para o primeiro modelo gratuito que responder.
 * Nunca devolve o nome do modelo para a tela do vendedor.
 */
export async function aiChat(opts: {
  kind: "text" | "vision";
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  budgetMs?: number;
}): Promise<{ text: string; model: string }> {
  const settings = await getAiSettings();
  const rows = await readRows().catch(() => ({} as Record<string, string>));
  const key = readKey(rows[AI_KEYS.apiKey]);
  if (!settings.enabled || !key) throw new AiNotConfiguredError();

  const models = await pickModels(opts.kind, opts.kind === "vision" ? settings.visionModel : settings.textModel);
  if (!models.length) throw new Error("Nenhum modelo gratuito disponível agora.");

  const deadline = Date.now() + (opts.budgetMs ?? 50_000);
  let lastErr = "";
  const details: string[] = [];
  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 4_000) break;
    try {
      const res = await fetch(`${API}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://www.webgran.online",
          "X-Title": "WebGran",
        },
        body: JSON.stringify({
          model,
          messages: opts.messages,
          max_tokens: Math.max(opts.maxTokens ?? 800, 600),
          temperature: opts.temperature ?? 0.7,
          // Modelos que "pensam": pensar pouco e não devolver o raciocínio
          reasoning: { effort: "low", exclude: true },
        }),
        signal: AbortSignal.timeout(Math.min(left, 40_000)),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      if (!res.ok || json?.error) {
        const raw = json?.error?.metadata?.raw ? ` (${String(json.error.metadata.raw).slice(0, 160)})` : "";
        lastErr = `HTTP ${res.status}: ${String(json?.error?.message || res.statusText || "erro")}${raw}`;
        details.push(`${model} → ${lastErr}`);
        if (res.status === 401 || res.status === 403) throw new Error("Chave do OpenRouter inválida ou sem permissão.");
        continue;
      }
      const text = String(json?.choices?.[0]?.message?.content ?? "").trim();
      if (!text) {
        lastErr = `resposta vazia (finish: ${json?.choices?.[0]?.finish_reason ?? "?"})`;
        details.push(`${model} → ${lastErr}`);
        continue;
      }
      return { text, model };
    } catch (err) {
      const msg = (err as Error)?.message || "erro";
      if (/Chave do OpenRouter/.test(msg)) throw err;
      lastErr = /aborted|timeout/i.test(msg) ? "demorou demais" : msg;
      details.push(`${model} → ${lastErr}`);
    }
  }
  if (!details.length) details.push("sem tempo para tentar nenhum modelo");
  console.warn("[ai] Nenhum modelo gratuito respondeu:", details.join(" | "));
  throw new AiBusyError(details);
}

/** Pega o primeiro objeto JSON de uma resposta (os modelos às vezes cercam com ``` ou texto). */
export function extractJson<T = unknown>(text: string): T | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
