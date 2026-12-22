"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/auth";
import { verifyOwnerActionAccess } from "@/lib/bots/owner-guard";
import { isNetwork, SocialError } from "@/lib/social/networks";
import { cancelPost, createPost, disconnectAccount, saveSlots, storeImage, type SocialPostView } from "@/lib/social/service";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const PATH = "/seller/automacoes/redes-sociais";

/** Redes sociais (fase de testes): só a conta proprietária; a loja é sempre a do usuário logado. */
async function run<T extends object>(fn: (storeId: string) => Promise<T>): Promise<Res<T>> {
  try {
    const auth = await verifyOwnerActionAccess();
    if (!auth.authorized) return { ok: false, error: auth.error || "Sem acesso." };
    const store = await getCurrentStore();
    if (!store) return { ok: false, error: "Loja não encontrada." };
    const r = await fn(store.id);
    revalidatePath(PATH);
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof SocialError) return { ok: false, error: e.message };
    const msg = (e as Error)?.message || "";
    if (/does not exist/i.test(msg)) return { ok: false, error: "Falta rodar a migração 0056 no banco." };
    console.error("[redes-sociais]", msg);
    return { ok: false, error: "Não foi possível concluir agora. Tente de novo." };
  }
}

export async function uploadImageAction(form: FormData) {
  return run(async (storeId) => {
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new SocialError("Escolha uma imagem.");
    if (file.size > 20 * 1024 * 1024) throw new SocialError("A imagem passa de 20 MB.");
    return { url: await storeImage(storeId, Buffer.from(await file.arrayBuffer())) };
  });
}

export async function createPostAction(input: { images: string[]; caption: string; networks: string[]; when: string }) {
  return run(async (storeId): Promise<{ post: SocialPostView }> => {
    const images = (Array.isArray(input.images) ? input.images : []).map(String).filter((u) => /^https:\/\//.test(u)).slice(0, 35);
    const networks = (Array.isArray(input.networks) ? input.networks : []).filter(isNetwork);
    return { post: await createPost(storeId, { images, caption: String(input.caption || "").slice(0, 4000), networks, when: String(input.when || "queue") }) };
  });
}

export async function cancelPostAction(id: string) {
  return run(async (storeId) => {
    await cancelPost(storeId, String(id));
    return {};
  });
}

export async function saveSlotsAction(slots: string[]) {
  return run(async (storeId) => ({ slots: await saveSlots(storeId, Array.isArray(slots) ? slots : []) }));
}

export async function disconnectAction(network: string) {
  return run(async (storeId) => {
    if (!isNetwork(network)) throw new SocialError("Rede inválida.");
    await disconnectAccount(storeId, network);
    return {};
  });
}
