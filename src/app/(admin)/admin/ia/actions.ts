"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { AiBusyError, aiChat, explainOpenRouterError, getAiSettings, listFreeModels, saveAiSettings, type FreeModel } from "@/lib/ai/openrouter";

/** Imagem de teste embutida (círculo vermelho em fundo azul): não depende de site externo. */
const TEST_IMAGE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAIAAABt+uBvAAABSUlEQVR4nO3cyw3CMBREUapJE3RHndTBmg6QEr/5OFxpCvA9a9uP5+vDfuwRP0H5AAIIIIAAKh5AAAEEEEDFAwgggO4J9D6Os/sLoAsuWSkf0AiNn8kBNE7jZNICSWk8TCogG42aSQIU0REZzQMFdRRGk0BxGgXTGFBcRGQ0AxS30BkBpAeKK0iNVoHi/WqjJaB4ucEIIBlQvNljBJAGKF5rMwJIABTvdBoBNA0ULzQbAQSQEyje5jcCCCCAAAIIoLYBBBBAAAFUPIAAAggggIqnArqH0alegAAyA+1udDYWIAHQvkYXSgHSAO1odC0TIBnQXkaXGwFSAu1itBLITXs9ULPRehpAFqBOo5EuXhwagUqYZnN49ZwA4t18HZMugb87CoBETJ5j839QGdCKVOSc/GEGEEAAAVQ8gAACCCCAigcQQAABlNwXmRaFXYjOpVQAAAAASUVORK5CYII=";

type R<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

/** Só a conta proprietária mexe na chave da IA. */
async function guard() {
  const user = await requireAdmin();
  if (!isOwnerUser(user)) throw new Error("Só a conta proprietária pode configurar a IA.");
}

export async function saveAiSettingsAction(input: {
  apiKey?: string;
  removeKey?: boolean;
  enabled: boolean;
  textModel: string;
  visionModel: string;
}): Promise<R> {
  try {
    await guard();
    const key = String(input?.apiKey ?? "").trim();
    if (key && !/^sk-or-[\w-]{10,}$/.test(key)) return { ok: false, error: "A chave do OpenRouter começa com sk-or-." };
    await saveAiSettings({
      apiKey: input?.removeKey ? null : key,
      enabled: !!input?.enabled,
      textModel: String(input?.textModel ?? "auto"),
      visionModel: String(input?.visionModel ?? "auto"),
    });
    revalidatePath("/admin/ia");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível salvar." };
  }
}

export async function refreshFreeModelsAction(): Promise<R<FreeModel[]>> {
  try {
    await guard();
    return { ok: true, data: await listFreeModels(true) };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível listar os modelos." };
  }
}

/** Teste rápido: manda uma frase e mostra qual modelo gratuito respondeu (só aqui no admin). */
export async function testAiAction(
  kind: "text" | "vision"
): Promise<R<{ model: string; reply: string; ms: number }> & { details?: string[]; hint?: string | null }> {
  try {
    await guard();
    const s = await getAiSettings();
    if (!s.hasKey) return { ok: false, error: "Salve a chave primeiro." };
    if (!s.enabled) return { ok: false, error: "Ligue a IA e salve antes de testar." };
    const t0 = Date.now();
    const r = await aiChat({
      kind,
      maxTokens: 600,
      budgetMs: 40_000,
      messages:
        kind === "vision"
          ? [
              {
                role: "user",
                content: [
                  { type: "text", text: "Em uma frase curta em português: quais formas e cores aparecem nesta imagem?" },
                  { type: "image_url", image_url: { url: TEST_IMAGE } },
                ],
              },
            ]
          : [{ role: "user", content: "Responda só: Olá! A IA da WebGran está funcionando." }],
    });
    return { ok: true, data: { model: r.model, reply: r.text.slice(0, 200), ms: Date.now() - t0 } };
  } catch (err) {
    if (err instanceof AiBusyError) return { ok: false, error: "Nenhum modelo gratuito respondeu.", details: err.details, hint: err.hint };
    const msg = (err as Error)?.message || "Falhou.";
    return { ok: false, error: msg, hint: explainOpenRouterError(msg) };
  }
}
