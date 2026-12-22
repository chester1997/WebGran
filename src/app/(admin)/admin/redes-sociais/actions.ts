"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { saveSocialKeys, saveXLimits, type AppNetwork } from "@/lib/social/settings";

type Res = { ok: true } | { ok: false; error: string };
const NETS: AppNetwork[] = ["x", "instagram", "tiktok"];

/** Só a conta proprietária mexe nas chaves dos apps e nos limites. */
async function run(fn: () => Promise<void>): Promise<Res> {
  try {
    if (!isOwnerUser(await requireAdmin())) return { ok: false, error: "Sem permissão." };
    await fn();
    revalidatePath("/admin/redes-sociais");
    revalidatePath("/seller/automacoes/redes-sociais");
    return { ok: true };
  } catch (e) {
    console.error("[admin/redes-sociais]", (e as Error)?.message);
    return { ok: false, error: "Não foi possível salvar agora. Tente de novo." };
  }
}

export async function saveKeyAction(network: string, id: string, secret: string) {
  if (!NETS.includes(network as AppNetwork)) return { ok: false as const, error: "Rede inválida." };
  const cleanId = String(id || "").trim();
  const cleanSecret = String(secret || "").trim();
  if (!/^[\w.-]{4,200}$/.test(cleanId)) return { ok: false as const, error: "Cole o ID do app (sem espaços)." };
  if (cleanSecret && !/^[\w.~+/=-]{8,400}$/.test(cleanSecret)) return { ok: false as const, error: "O segredo colado parece incompleto." };
  return run(() => saveSocialKeys({ network: network as AppNetwork, id: cleanId, secret: cleanSecret }));
}

export async function removeKeyAction(network: string) {
  if (!NETS.includes(network as AppNetwork)) return { ok: false as const, error: "Rede inválida." };
  return run(() => saveSocialKeys({ network: network as AppNetwork, id: "", secret: "", remove: true }));
}

export async function setTiktokPublicAction(on: boolean) {
  return run(() => saveSocialKeys({ tiktokPublic: on === true }));
}

export async function saveXLimitsAction(limits: Record<string, number>) {
  return run(() => saveXLimits(Object.fromEntries(Object.entries(limits || {}).map(([k, v]) => [k, Math.floor(Number(v))]))));
}
