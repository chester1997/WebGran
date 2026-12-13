import "server-only";
import { TelegramClient, Api } from "telegram";
import { StringSession } from "telegram/sessions";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { repostAccounts, repostRules } from "@/db/schema";
import { encrypt, decrypt } from "@/lib/encryption";
import type { RepostChat } from "./rules";

/**
 * Conta pessoal do Telegram do Repost (GramJS = Telethon em JavaScript).
 * No painel só fazemos o login e listamos os canais; quem fica ligado 24 h é o motor (workers/repost).
 * Precisa de TELEGRAM_API_ID e TELEGRAM_API_HASH (um par da plataforma, criado em my.telegram.org).
 */
export function apiCredentials() {
  const apiId = Number(process.env.TELEGRAM_API_ID || 0);
  const apiHash = process.env.TELEGRAM_API_HASH || "";
  if (!apiId || !apiHash) throw new Error("O Repost ainda não foi configurado na plataforma (TELEGRAM_API_ID e TELEGRAM_API_HASH).");
  return { apiId, apiHash };
}

export function repostConfigured(): boolean {
  return Boolean(Number(process.env.TELEGRAM_API_ID || 0) && process.env.TELEGRAM_API_HASH);
}

async function openClient(sessionEnc?: string | null) {
  const { apiId, apiHash } = apiCredentials();
  const client = new TelegramClient(new StringSession(sessionEnc ? decrypt(sessionEnc) : ""), apiId, apiHash, {
    connectionRetries: 2,
    deviceModel: "WebGran Repost",
    appVersion: "1.0",
  });
  client.setLogLevel("error" as never);
  await client.connect();
  return client;
}

async function close(client: TelegramClient) {
  try {
    await client.disconnect();
    await client.destroy();
  } catch {}
}

const msgOf = (e: unknown) => String((e as { errorMessage?: string })?.errorMessage || (e as Error)?.message || e);

function friendly(e: unknown): string {
  const m = msgOf(e);
  if (/PHONE_NUMBER_INVALID/.test(m)) return "Número inválido. Use o formato +55 DDD número.";
  if (/PHONE_CODE_INVALID/.test(m)) return "Código errado. Confira no Telegram e tente de novo.";
  if (/PHONE_CODE_EXPIRED/.test(m)) return "O código expirou. Peça um novo.";
  if (/PASSWORD_HASH_INVALID/.test(m)) return "Senha de duas etapas errada.";
  if (/FLOOD_WAIT_(\d+)/.test(m)) return `O Telegram pediu para esperar ${Math.ceil(Number(/FLOOD_WAIT_(\d+)/.exec(m)![1]) / 60)} min antes de tentar de novo.`;
  if (/PHONE_NUMBER_BANNED/.test(m)) return "Este número está bloqueado pelo Telegram.";
  return "Não foi possível falar com o Telegram agora. Tente de novo.";
}

async function saveMe(storeId: string, client: TelegramClient) {
  const me = (await client.getMe()) as Api.User;
  await db
    .update(repostAccounts)
    .set({
      sessionEnc: encrypt(String(client.session.save())),
      phoneCodeHash: null,
      status: "active",
      tgUserId: String(me.id),
      tgName: [me.firstName, me.lastName].filter(Boolean).join(" ") || null,
      tgUsername: me.username || null,
      updatedAt: new Date(),
    })
    .where(eq(repostAccounts.storeId, storeId));
}

/** 1) Envia o código para o Telegram do número */
export async function startLogin(storeId: string, rawPhone: string): Promise<{ ok: boolean; error?: string }> {
  const phone = rawPhone.replace(/[^\d+]/g, "").replace(/^(?!\+)/, "+");
  if (phone.length < 11) return { ok: false, error: "Informe o número com DDI e DDD, ex.: +55 11 99999-9999." };
  const client = await openClient();
  try {
    const { phoneCodeHash } = await client.sendCode(apiCredentials(), phone);
    const values = { phone, sessionEnc: encrypt(String(client.session.save())), phoneCodeHash, status: "code_sent", updatedAt: new Date() };
    await db.insert(repostAccounts).values({ storeId, ...values }).onConflictDoUpdate({ target: repostAccounts.storeId, set: values });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  } finally {
    await close(client);
  }
}

/** 2) Confere o código. Se a conta tiver senha de duas etapas, pede a senha. */
export async function confirmCode(storeId: string, code: string): Promise<{ ok: boolean; needPassword?: boolean; error?: string }> {
  const acc = await db.query.repostAccounts.findFirst({ where: eq(repostAccounts.storeId, storeId) });
  if (!acc?.sessionEnc || !acc.phoneCodeHash) return { ok: false, error: "Peça o código de novo." };
  const client = await openClient(acc.sessionEnc);
  try {
    await client.invoke(new Api.auth.SignIn({ phoneNumber: acc.phone, phoneCodeHash: acc.phoneCodeHash, phoneCode: code.replace(/\D/g, "") }));
    await saveMe(storeId, client);
    return { ok: true };
  } catch (e) {
    if (/SESSION_PASSWORD_NEEDED/.test(msgOf(e))) {
      await db.update(repostAccounts).set({ status: "password", sessionEnc: encrypt(String(client.session.save())), updatedAt: new Date() }).where(eq(repostAccounts.storeId, storeId));
      return { ok: false, needPassword: true };
    }
    return { ok: false, error: friendly(e) };
  } finally {
    await close(client);
  }
}

/** 3) Senha de duas etapas */
export async function confirmPassword(storeId: string, password: string): Promise<{ ok: boolean; error?: string }> {
  const acc = await db.query.repostAccounts.findFirst({ where: eq(repostAccounts.storeId, storeId) });
  if (!acc?.sessionEnc || acc.status !== "password") return { ok: false, error: "Comece o login de novo." };
  const client = await openClient(acc.sessionEnc);
  try {
    let failure: unknown = null;
    await client.signInWithPassword(apiCredentials(), {
      password: async () => password,
      onError: async (err) => {
        failure = err;
        return true;
      },
    });
    if (failure) return { ok: false, error: friendly(failure) };
    await saveMe(storeId, client);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  } finally {
    await close(client);
  }
}

/** Desconecta: encerra a sessão no Telegram (quando der) e apaga a sessão. As regras ficam guardadas, desligadas. */
export async function disconnectAccount(storeId: string) {
  const acc = await db.query.repostAccounts.findFirst({ where: eq(repostAccounts.storeId, storeId) });
  if (acc?.sessionEnc && acc.status === "active") {
    try {
      const client = await openClient(acc.sessionEnc);
      try {
        await client.invoke(new Api.auth.LogOut());
      } finally {
        await close(client);
      }
    } catch {}
  }
  if (!acc) return;
  await db.update(repostRules).set({ active: false, updatedAt: new Date() }).where(eq(repostRules.accountId, acc.id));
  await db
    .update(repostAccounts)
    .set({ sessionEnc: null, phoneCodeHash: null, status: "disconnected", tgUserId: null, tgName: null, tgUsername: null, updatedAt: new Date() })
    .where(eq(repostAccounts.id, acc.id));
}

export type ChatOption = RepostChat & { canPost: boolean; type: "canal" | "grupo" };

/** Canais e grupos que a conta segue (origem: qualquer um; destino: onde ela pode postar) */
export async function listChats(storeId: string): Promise<{ ok: boolean; chats?: ChatOption[]; error?: string }> {
  const acc = await db.query.repostAccounts.findFirst({ where: eq(repostAccounts.storeId, storeId) });
  if (!acc?.sessionEnc || acc.status !== "active") return { ok: false, error: "Conecte a conta primeiro." };
  const client = await openClient(acc.sessionEnc);
  try {
    const dialogs = await client.getDialogs({ limit: 500 });
    const out: ChatOption[] = [];
    for (const d of dialogs) {
      const e = d.entity;
      if (e instanceof Api.Channel) {
        const isGroup = Boolean(e.megagroup);
        const admin = Boolean(e.creator || e.adminRights?.postMessages);
        const canPost = isGroup ? !e.defaultBannedRights?.sendMessages || admin : admin;
        out.push({ id: String(e.id), accessHash: e.accessHash ? String(e.accessHash) : null, kind: "channel", title: e.title, username: e.username || null, canPost, type: isGroup ? "grupo" : "canal" });
      } else if (e instanceof Api.Chat && !e.deactivated) {
        out.push({ id: String(e.id), accessHash: null, kind: "chat", title: e.title, username: null, canPost: true, type: "grupo" });
      }
    }
    return { ok: true, chats: out };
  } catch (e) {
    if (/AUTH_KEY_UNREGISTERED|SESSION_REVOKED|USER_DEACTIVATED/.test(msgOf(e))) {
      await db.update(repostAccounts).set({ status: "expired", updatedAt: new Date() }).where(eq(repostAccounts.storeId, storeId));
      return { ok: false, error: "A sessão foi encerrada no Telegram. Conecte a conta de novo." };
    }
    return { ok: false, error: friendly(e) };
  } finally {
    await close(client);
  }
}
