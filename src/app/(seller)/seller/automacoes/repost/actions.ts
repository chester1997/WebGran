"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStore } from "@/lib/auth";
import { verifyPlatformV2ActionAccess } from "@/lib/bots/owner-guard";
import { planLocks } from "@/lib/plans/plan-service";
import type { RepostChat } from "@/lib/repost/rules";
import { LOCKED_MESSAGE } from "@/lib/plans/plans";
import { confirmCode, confirmPassword, disconnectAccount, friendly, listChats, listTopics, saveApiKeys, startLogin, type ChatOption, type TopicOption } from "@/lib/repost/telegram-account";
import { cleanChat, deleteRule, recheckRule, saveRule, sendGaps, setRuleActive, startAfterCheck, type RuleInput } from "@/lib/repost/service";

type Res<T = object> = { ok: boolean; error?: string } & Partial<T>;
const fail = <T,>(error: string) => ({ ok: false, error }) as Res<T>;
const PATH = "/seller/automacoes/repost";

/** Repost: a conta proprietária e quem tem o recurso no plano; a loja é sempre a do usuário logado. */
async function guard(): Promise<{ storeId: string } | { error: string }> {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) return { error: auth.error || "Sem acesso." };
  if (await planLocks(auth.user.id, "repost")) return { error: LOCKED_MESSAGE };
  const store = await getCurrentStore();
  if (!store) return { error: "Loja não encontrada." };
  return { storeId: store.id };
}

async function run<T>(fn: (storeId: string) => Promise<Res<T>>): Promise<Res<T>> {
  const g = await guard();
  if ("error" in g) return fail<T>(g.error);
  try {
    const res = await fn(g.storeId);
    revalidatePath(PATH);
    return res;
  } catch (e) {
    const msg = (e as Error)?.message || "";
    if (/does not exist/i.test(msg)) return fail<T>("Falta rodar a migração 0053 no banco.");
    console.error("[repost]", msg);
    return fail<T>(friendly(e));
  }
}

export async function saveKeysAction(apiId: string, apiHash: string) {
  return run((storeId) => saveApiKeys(storeId, String(apiId || ""), String(apiHash || "")));
}

export async function sendCodeAction(phone: string) {
  return run((storeId) => startLogin(storeId, String(phone || "")));
}

export async function confirmCodeAction(code: string) {
  return run<{ needPassword: boolean }>((storeId) => confirmCode(storeId, String(code || "")));
}

export async function confirmPasswordAction(password: string) {
  return run((storeId) => confirmPassword(storeId, String(password || "")));
}

export async function disconnectAction() {
  return run(async (storeId) => {
    await disconnectAccount(storeId);
    return { ok: true };
  });
}

export async function listChatsAction() {
  return run<{ chats: ChatOption[] }>((storeId) => listChats(storeId));
}

export async function listTopicsAction(chat: RepostChat) {
  return run<{ topics: TopicOption[] }>((storeId) => listTopics(storeId, cleanChat(chat)));
}

export async function saveRuleAction(input: RuleInput) {
  return run<{ id: string }>((storeId) => saveRule(storeId, input));
}

export async function toggleRuleAction(id: string, active: boolean) {
  return run(async (storeId) => {
    await setRuleActive(storeId, String(id), Boolean(active));
    return { ok: true };
  });
}

export async function startAfterCheckAction(id: string, epoch: string, from: "continue" | "gaps") {
  return run((storeId) => startAfterCheck(storeId, String(id), String(epoch), from === "gaps" ? "gaps" : "continue"));
}

export async function sendGapsAction(id: string, epoch: string) {
  return run((storeId) => sendGaps(storeId, String(id), String(epoch)));
}

export async function recheckRuleAction(id: string, resume = false) {
  return run((storeId) => recheckRule(storeId, String(id), resume === true));
}

export async function deleteRuleAction(id: string) {
  return run(async (storeId) => {
    await deleteRule(storeId, String(id));
    return { ok: true };
  });
}
