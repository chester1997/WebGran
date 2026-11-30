"use server";

import { getCurrentUser } from "@/lib/auth";
import { aiAvailableFor } from "@/lib/ai/openrouter";
import { generateProductDescription } from "@/lib/ai/product-description";

/** O botão "Gerar com IA" só aparece para quem pode usar (hoje: conta proprietária + IA ligada no admin). */
export async function aiDescriptionAvailableAction(): Promise<boolean> {
  try {
    return await aiAvailableFor(await getCurrentUser());
  } catch {
    return false;
  }
}

export async function generateProductDescriptionAction(input: {
  title: string;
  kind?: string;
  imageUrl?: string | null;
  current?: string | null;
}): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!(await aiAvailableFor(user))) return { ok: false, error: "Recurso indisponível." };
  try {
    const text = await generateProductDescription({
      title: String(input?.title ?? ""),
      kind: String(input?.kind ?? ""),
      imageUrl: typeof input?.imageUrl === "string" ? input.imageUrl : null,
      current: typeof input?.current === "string" ? input.current : null,
    });
    return { ok: true, text };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "Não foi possível gerar agora." };
  }
}
