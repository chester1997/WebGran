import "server-only";
import { TelegramClient, Api, sessions } from "telegram";
import bigInt from "big-integer";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { repostAccounts, repostRules } from "@/db/schema";
import { repostEncrypt as encrypt, repostDecrypt as decrypt, repostKeyConfigured } from "./crypto";
import { GENERAL_TOPIC, type RepostChat } from "./rules";

/**
 * Conta pessoal do Telegram do Repost (GramJS = Telethon em JavaScript).
 * No painel só fazemos o login e listamos os canais; quem fica ligado 24 h é o motor (workers/repost).
 * Cada vendedor salva o próprio api_id e api_hash (my.telegram.org), guardados criptografados.
 * Se a plataforma tiver TELEGRAM_API_ID/HASH, eles servem de reserva para quem ainda não salvou.
 */
export type Creds = { apiId: number; apiHash: string };

export function envCreds(): Creds | null {
  const apiId = Number(process.env.TELEGRAM_API_ID || 0);
  const apiHash = process.env.TELEGRAM_API_HASH || "";
  return apiId && apiHash ? { apiId, apiHash } : null;
}

export function credsOf(acc?: { apiId: number | null; apiHashEnc: string | null } | null): Creds | null {
  if (acc?.apiId && acc.apiHashEnc) {
    try {
      return { apiId: acc.apiId, apiHash: decrypt(acc.apiHashEnc) };
    } catch {
      throw new Error("KEY_MISMATCH");
    }
  }
  return envCreds();
}

const getAcc = (storeId: string) => db.query.repostAccounts.findFirst({ where: eq(repostAccounts.storeId, storeId) });
const NO_KEYS = "Salve o api_id e o api_hash do seu app do Telegram primeiro.";

/** Salva a chave do app (my.telegram.org). Não mexe na sessão já conectada. */
export async function saveApiKeys(storeId: string, rawId: string, rawHash: string): Promise<{ ok: boolean; error?: string }> {
  const apiId = Number(String(rawId).replace(/\D/g, ""));
  const apiHash = String(rawHash).trim().toLowerCase();
  if (!repostKeyConfigured()) return { ok: false, error: "Falta configurar a REPOST_ENCRYPTION_KEY na Vercel (e o Redeploy)." };
  if (!apiId || apiId > 2_147_483_647) return { ok: false, error: "O api_id tem só números (ex.: 12345678)." };
  if (!/^[0-9a-f]{32}$/.test(apiHash)) return { ok: false, error: "O api_hash tem 32 letras e números (ex.: 0123456789abcdef0123456789abcdef)." };
  const values = { apiId, apiHashEnc: encrypt(apiHash), updatedAt: new Date() };
  await db.insert(repostAccounts).values({ storeId, status: "pending", ...values }).onConflictDoUpdate({ target: repostAccounts.storeId, set: values });
  return { ok: true };
}

async function openClient(creds: Creds, sessionEnc?: string | null) {
  const client = new TelegramClient(new sessions.StringSession(sessionEnc ? decrypt(sessionEnc) : ""), creds.apiId, creds.apiHash, {
    connectionRetries: 2,
    deviceModel: "WebGran Repost",
    appVersion: "1.0",
  });
  client.setLogLevel("error" as never);
  try {
    await client.connect();
  } catch (e) {
    throw new Error(`TG_CONNECT ${msgOf(e)}`);
  }
  return client;
}

async function close(client: TelegramClient) {
  try {
    await client.disconnect();
    await client.destroy();
  } catch {}
}

const msgOf = (e: unknown) => String((e as { errorMessage?: string })?.errorMessage || (e as Error)?.message || e);

export function friendly(e: unknown): string {
  const m = msgOf(e);
  if (/KEY_MISMATCH|unable to authenticate data/i.test(m))
    return "A chave salva não abre com a REPOST_ENCRYPTION_KEY atual. Clique em Trocar e salve o api_id e o api_hash de novo.";
  if (/REPOST_ENCRYPTION_KEY/.test(m)) return "Falta configurar a REPOST_ENCRYPTION_KEY na Vercel (e o Redeploy).";
  if (/^TG_CONNECT/.test(m)) return `Não consegui conectar ao Telegram (${m.slice(11, 90)}). Tente de novo em instantes.`;
  if (/PHONE_NUMBER_INVALID/.test(m)) return "Número inválido. Use o formato +55 DDD número.";
  if (/PHONE_CODE_INVALID/.test(m)) return "Código errado. Confira no Telegram e tente de novo.";
  if (/PHONE_CODE_EXPIRED/.test(m)) return "O código expirou. Peça um novo.";
  if (/PASSWORD_HASH_INVALID/.test(m)) return "Senha de duas etapas errada.";
  if (/FLOOD_WAIT_(\d+)/.test(m)) return `O Telegram pediu para esperar ${Math.ceil(Number(/FLOOD_WAIT_(\d+)/.exec(m)![1]) / 60)} min antes de tentar de novo.`;
  if (/PHONE_NUMBER_BANNED/.test(m)) return "Este número está bloqueado pelo Telegram.";
  if (/API_ID_INVALID|API_ID_PUBLISHED_FLOOD/.test(m)) return "O api_id ou o api_hash não confere. Copie de novo do my.telegram.org.";
  return `Não foi possível falar com o Telegram agora (${m.slice(0, 90)}). Tente de novo.`;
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
  const creds = credsOf(await getAcc(storeId));
  if (!creds) return { ok: false, error: NO_KEYS };
  const client = await openClient(creds);
  try {
    const { phoneCodeHash } = await client.sendCode(creds, phone);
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
  const acc = await getAcc(storeId);
  const creds = credsOf(acc);
  if (!acc?.sessionEnc || !acc.phoneCodeHash) return { ok: false, error: "Peça o código de novo." };
  if (!creds) return { ok: false, error: NO_KEYS };
  const client = await openClient(creds, acc.sessionEnc);
  try {
    await client.invoke(new Api.auth.SignIn({ phoneNumber: acc.phone || "", phoneCodeHash: acc.phoneCodeHash, phoneCode: code.replace(/\D/g, "") }));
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
  const acc = await getAcc(storeId);
  const creds = credsOf(acc);
  if (!acc?.sessionEnc || acc.status !== "password") return { ok: false, error: "Comece o login de novo." };
  if (!creds) return { ok: false, error: NO_KEYS };
  const client = await openClient(creds, acc.sessionEnc);
  try {
    let failure: unknown = null;
    await client.signInWithPassword(creds, {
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
  const acc = await getAcc(storeId);
  const creds = credsOf(acc);
  if (acc?.sessionEnc && acc.status === "active" && creds) {
    try {
      const client = await openClient(creds, acc.sessionEnc);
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
  const acc = await getAcc(storeId);
  const creds = credsOf(acc);
  if (!acc?.sessionEnc || acc.status !== "active") return { ok: false, error: "Conecte a conta primeiro." };
  if (!creds) return { ok: false, error: NO_KEYS };
  const client = await openClient(creds, acc.sessionEnc);
  try {
    const dialogs = await client.getDialogs({ limit: 500 });
    const out: ChatOption[] = [];
    for (const d of dialogs) {
      const e = d.entity;
      if (e instanceof Api.Channel) {
        const isGroup = Boolean(e.megagroup);
        const admin = Boolean(e.creator || e.adminRights?.postMessages);
        const canPost = isGroup ? !e.defaultBannedRights?.sendMessages || admin : admin;
        out.push({ id: String(e.id), accessHash: e.accessHash ? String(e.accessHash) : null, kind: "channel", title: e.title, username: e.username || null, canPost, type: isGroup ? "grupo" : "canal", ...(e.forum ? { forum: true } : {}) });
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

export type TopicOption = { id: number; title: string; closed: boolean };

/** Tópicos de um supergrupo que a conta segue */
export async function listTopics(storeId: string, chat: RepostChat): Promise<{ ok: boolean; topics?: TopicOption[]; error?: string }> {
  const acc = await getAcc(storeId);
  const creds = credsOf(acc);
  if (!acc?.sessionEnc || acc.status !== "active") return { ok: false, error: "Conecte a conta primeiro." };
  if (!creds) return { ok: false, error: NO_KEYS };
  if (!chat.id || !chat.accessHash) return { ok: false, error: "Atualize a lista de grupos e tente de novo." };
  const client = await openClient(creds, acc.sessionEnc);
  try {
    const channel = new Api.InputChannel({ channelId: bigInt(chat.id), accessHash: bigInt(chat.accessHash) });
    const found = new Map<number, TopicOption>();
    let offset = { offsetDate: 0, offsetId: 0, offsetTopic: 0 };
    for (let page = 0; page < 10; page++) {
      const res = await client.invoke(new Api.channels.GetForumTopics({ channel, limit: 100, ...offset }));
      const list = res.topics.filter((t): t is Api.ForumTopic => t instanceof Api.ForumTopic);
      const before = found.size;
      for (const t of list) found.set(t.id, { id: t.id, title: t.title, closed: Boolean(t.closed) });
      const last = list[list.length - 1];
      if (!last || found.size === before || found.size >= res.count) break;
      const top = res.messages.find((m) => m.id === last.topMessage);
      offset = { offsetDate: top && "date" in top ? Number(top.date) : last.date, offsetId: last.topMessage, offsetTopic: last.id };
    }
    // Geral primeiro; os outros na ordem do Telegram
    return { ok: true, topics: [...found.values()].sort((a, b) => Number(b.id === GENERAL_TOPIC) - Number(a.id === GENERAL_TOPIC)) };
  } catch (e) {
    if (/CHANNEL_FORUM_MISSING/.test(msgOf(e))) return { ok: false, error: "Este grupo não tem mais tópicos." };
    return { ok: false, error: friendly(e) };
  } finally {
    await close(client);
  }
}
