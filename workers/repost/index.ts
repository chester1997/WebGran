/**
 * Motor do Repost automático (fica ligado 24 h, fora da Vercel).
 *
 * Rodar:  npm run repost-worker   (precisa de DATABASE_URL e NEXTAUTH_SECRET; o api_id/api_hash vem de cada conta,
 *         salvo no painel. TELEGRAM_API_ID/HASH no ambiente são opcionais, só de reserva)
 *
 * Como funciona:
 * - A cada 30 s lê do banco as regras ligadas e as contas conectadas; abre uma conexão por conta.
 * - Escuta posts novos ao vivo e, por garantia, confere cada origem a cada 20 s.
 * - Cada regra guarda o último post tratado (last_message_id): se o motor cair, ao voltar ele
 *   recupera o que saiu enquanto estava fora. Na 1ª vez começa só dos posts novos.
 * - Copia sem "encaminhado de" (reaproveita a mídia, sem baixar). Se a origem tiver conteúdo
 *   protegido, baixa e reenvia.
 */
import { TelegramClient, Api } from "telegram";
import { StringSession } from "telegram/sessions";
import { NewMessage, type NewMessageEvent } from "telegram/events";
import { HTMLParser } from "telegram/extensions/html";
import { CustomFile } from "telegram/client/uploads";
import { generateRandomBigInt } from "telegram/Helpers";
import bigInt from "big-integer";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { repostAccounts, repostLogs, repostRules, repostWorkerHeartbeat } from "@/db/schema";
import { repostDecrypt as decrypt } from "@/lib/repost/crypto";
import { storeLocked } from "@/lib/plans/plan-service";
import { decidePost, GENERAL_TOPIC, normalizeOptions, plainText, topicRoute, CAPTION_LIMIT, MESSAGE_LIMIT, type RepostChat, type RepostOptions } from "@/lib/repost/rules";

const API_ID = Number(process.env.TELEGRAM_API_ID || 0);
const API_HASH = process.env.TELEGRAM_API_HASH || "";
const SYNC_MS = 30_000;
const POLL_MS = 20_000;
const MAX_DOWNLOAD = 1_500 * 1024 * 1024; // conteúdo protegido: baixa até 1,5 GB

type Rule = {
  id: string;
  storeId: string;
  accountId: string;
  source: RepostChat;
  dests: RepostChat[];
  options: RepostOptions;
  lastMessageId: number;
};

type Creds = { apiId: number; apiHash: string };

/** Chave do app do vendedor (salva no painel); a da plataforma é a reserva */
function credsOf(a: { apiId: number | null; apiHashEnc: string | null }): Creds | null {
  if (a.apiId && a.apiHashEnc) return { apiId: a.apiId, apiHash: decrypt(a.apiHashEnc) };
  return API_ID && API_HASH ? { apiId: API_ID, apiHash: API_HASH } : null;
}

type Conn = {
  accountId: string;
  sessionEnc: string;
  client: TelegramClient;
  rules: Map<string, Rule>;
  /** fila por conta: um envio de cada vez (evita limite do Telegram) */
  chain: Promise<unknown>;
  pending: Map<string, NodeJS.Timeout>;
};

const conns = new Map<string, Conn>();
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errText = (e: unknown) => String((e as { errorMessage?: string })?.errorMessage || (e as Error)?.message || e).slice(0, 300);

function inputPeer(c: RepostChat): Api.TypeInputPeer {
  if (c.kind === "channel") return new Api.InputPeerChannel({ channelId: bigInt(c.id), accessHash: bigInt(c.accessHash || "0") });
  if (c.kind === "chat") return new Api.InputPeerChat({ chatId: bigInt(c.id) });
  return new Api.InputPeerUser({ userId: bigInt(c.id), accessHash: bigInt(c.accessHash || "0") });
}

function peerKey(peer: Api.TypePeer | undefined): string {
  if (peer instanceof Api.PeerChannel) return String(peer.channelId);
  if (peer instanceof Api.PeerChat) return String(peer.chatId);
  if (peer instanceof Api.PeerUser) return String(peer.userId);
  return "";
}

// ── Tipos de post ──────────────────────────────────────────────────────────
function kindOf(m: Api.Message): "photo" | "video" | "document" | "text" | null {
  const media = m.media;
  if (!media || media instanceof Api.MessageMediaWebPage) return m.message ? "text" : null;
  if (media instanceof Api.MessageMediaPhoto) return "photo";
  if (media instanceof Api.MessageMediaDocument && media.document instanceof Api.Document) {
    const isVideo = media.document.attributes.some((a) => a instanceof Api.DocumentAttributeVideo);
    const isSticker = media.document.attributes.some((a) => a instanceof Api.DocumentAttributeSticker);
    if (isSticker) return null;
    return isVideo ? "video" : "document";
  }
  return null;
}

/** Em qual tópico do supergrupo a mensagem está (grupo sem tópicos: sempre o Geral) */
function topicOf(m: Api.Message): number {
  const r = m.replyTo;
  if (!(r instanceof Api.MessageReplyHeader) || !r.forumTopic) return GENERAL_TOPIC;
  return r.replyToTopId || r.replyToMsgId || GENERAL_TOPIC;
}

/** Tópico do destino: no Telegram, postar num tópico é responder à mensagem que o criou (o Geral não precisa) */
const replyTopic = (d: RepostChat) => (d.topic && d.topic.id !== GENERAL_TOPIC ? new Api.InputReplyToMessage({ replyToMsgId: d.topic.id }) : undefined);

function wanted(o: Pick<RepostOptions, "photos" | "videos" | "documents" | "text">, m: Api.Message) {
  const k = kindOf(m);
  return (k === "photo" && o.photos) || (k === "video" && o.videos) || (k === "document" && o.documents) || (k === "text" && o.text);
}

const htmlOf = (m: Api.Message) => (m.message ? HTMLParser.unparse(m.message, m.entities || []) : "");

// ── Envio para um destino ──────────────────────────────────────────────────
async function sendText(client: TelegramClient, peer: Api.TypeInputPeer, html: string, noWebpage: boolean, replyTo?: Api.InputReplyToMessage) {
  const [text, entities] = HTMLParser.parse(html);
  if (!text.trim()) return;
  for (let i = 0; i < text.length; i += MESSAGE_LIMIT) {
    const part = i === 0 && text.length <= MESSAGE_LIMIT ? { text, entities } : { text: text.slice(i, i + MESSAGE_LIMIT), entities: [] };
    await client.invoke(new Api.messages.SendMessage({ peer, replyTo, message: part.text, entities: part.entities, noWebpage, randomId: generateRandomBigInt() }));
  }
}

/** Copia a mídia reaproveitando o arquivo (sem baixar) */
async function sendNative(client: TelegramClient, peer: Api.TypeInputPeer, msgs: Api.Message[], caption: string, replyTo?: Api.InputReplyToMessage) {
  const [text, entities] = HTMLParser.parse(caption);
  if (msgs.length === 1) {
    await client.invoke(
      new Api.messages.SendMedia({ peer, replyTo, media: toInputMedia(msgs[0]), message: text, entities, randomId: generateRandomBigInt() }),
    );
    return;
  }
  await client.invoke(
    new Api.messages.SendMultiMedia({
      peer,
      replyTo,
      multiMedia: msgs.map(
        (m, i) =>
          new Api.InputSingleMedia({ media: toInputMedia(m), randomId: generateRandomBigInt(), message: i === 0 ? text : "", entities: i === 0 ? entities : [] }),
      ),
    }),
  );
}

function toInputMedia(m: Api.Message): Api.TypeInputMedia {
  const media = m.media;
  if (media instanceof Api.MessageMediaPhoto && media.photo instanceof Api.Photo) {
    return new Api.InputMediaPhoto({ id: new Api.InputPhoto({ id: media.photo.id, accessHash: media.photo.accessHash, fileReference: media.photo.fileReference }) });
  }
  if (media instanceof Api.MessageMediaDocument && media.document instanceof Api.Document) {
    const d = media.document;
    return new Api.InputMediaDocument({ id: new Api.InputDocument({ id: d.id, accessHash: d.accessHash, fileReference: d.fileReference }) });
  }
  throw new Error("Tipo de mídia não suportado.");
}

/** Conteúdo protegido: baixa e reenvia */
async function sendDownloaded(client: TelegramClient, peer: Api.TypeInputPeer, msgs: Api.Message[], caption: string, replyTo?: Api.InputReplyToMessage) {
  const files: CustomFile[] = [];
  const attrs: Api.TypeDocumentAttribute[][] = [];
  for (const m of msgs) {
    const doc = m.media instanceof Api.MessageMediaDocument && m.media.document instanceof Api.Document ? m.media.document : null;
    const size = doc ? Number(doc.size) : 0;
    if (size > MAX_DOWNLOAD) throw new Error("Arquivo grande demais para baixar e reenviar.");
    const buf = (await client.downloadMedia(m, {})) as Buffer;
    if (!buf?.length) throw new Error("Não foi possível baixar a mídia.");
    const fileName = doc?.attributes.find((a): a is Api.DocumentAttributeFilename => a instanceof Api.DocumentAttributeFilename)?.fileName;
    const isVideo = kindOf(m) === "video";
    const name = fileName || (kindOf(m) === "photo" ? `foto_${m.id}.jpg` : isVideo ? `video_${m.id}.mp4` : `arquivo_${m.id}`);
    files.push(new CustomFile(name, buf.length, "", buf));
    attrs.push(doc ? doc.attributes.filter((a) => !(a instanceof Api.DocumentAttributeFilename)) : []);
  }
  await client.sendFile(peer, {
    file: files.length === 1 ? files[0] : files,
    caption: files.length === 1 ? caption : [caption],
    parseMode: "html",
    attributes: files.length === 1 ? attrs[0] : (attrs as never),
    supportsStreaming: true,
    workers: 4,
    ...(replyTo ? { replyTo: replyTo.replyToMsgId } : {}),
  });
}

// ── Um post (ou álbum) da origem para todos os destinos ────────────────────
async function processGroup(conn: Conn, rule: Rule, msgs: Api.Message[]) {
  const o = rule.options;
  const lastId = Math.max(...msgs.map((m) => m.id));
  const firstCaption = msgs.find((m) => m.message)?.message ? htmlOf(msgs.find((m) => m.message)!) : "";
  const preview = plainText(firstCaption).slice(0, 140) || null;
  // Supergrupo com tópicos escolhidos: cada tópico tem suas mídias e seus destinos (quem não foi escolhido nem chega aqui)
  const route = topicRoute(o, topicOf(msgs[0]), rule.dests);
  const dests = route?.dests || [];
  const items = route ? msgs.filter((m) => wanted(route.types, m)) : [];

  const finish = async (status: "sent" | "skipped" | "error", detail: string | null, ok = 0) => {
    await db
      .update(repostRules)
      .set({
        lastMessageId: sql`GREATEST(${repostRules.lastMessageId}, ${lastId})`,
        lastRunAt: new Date(),
        ...(status === "sent" ? { sentCount: sql`${repostRules.sentCount} + 1`, lastError: ok < dests.length ? detail : null } : {}),
        ...(status === "skipped" ? { skippedCount: sql`${repostRules.skippedCount} + 1` } : {}),
        ...(status === "error" ? { errorCount: sql`${repostRules.errorCount} + 1`, lastError: detail } : {}),
      })
      .where(eq(repostRules.id, rule.id));
    if (status !== "skipped" || detail) {
      await db.insert(repostLogs).values({
        ruleId: rule.id,
        storeId: rule.storeId,
        sourceMessageId: lastId,
        status,
        detail,
        preview,
        destsOk: ok,
        destsTotal: dests.length,
      });
    }
    rule.lastMessageId = Math.max(rule.lastMessageId, lastId);
  };

  if (!items.length) return finish("skipped", null);
  const isText = items.every((m) => kindOf(m) === "text");
  const decision = decidePost(o, firstCaption, isText);
  if (decision.skip) return finish("skipped", decision.skip);

  const caption = decision.caption;
  const longCaption = !isText && plainText(caption).length > CAPTION_LIMIT;
  const noWebpage = isText && !(items[0].media instanceof Api.MessageMediaWebPage);

  let ok = 0;
  const errors: string[] = [];
  for (const dest of dests) {
    const peer = inputPeer(dest);
    const into = replyTopic(dest);
    try {
      if (isText) await sendText(conn.client, peer, caption, noWebpage, into);
      else {
        const cap = longCaption ? "" : caption;
        try {
          await sendNative(conn.client, peer, items.slice(0, 10), cap, into);
        } catch (e) {
          if (!/FORWARDS_RESTRICTED|MEDIA_EMPTY|FILE_REFERENCE/.test(errText(e))) throw e;
          await sendDownloaded(conn.client, peer, items.slice(0, 10), cap, into);
        }
        if (longCaption) await sendText(conn.client, peer, caption, true, into);
      }
      ok++;
    } catch (e) {
      const m = errText(e);
      errors.push(`${dest.title}${into ? ` (${dest.topic!.title})` : ""}: ${friendlySendError(m)}`);
      log(`[regra ${rule.id}] erro em ${dest.title}:`, m);
    }
    await sleep(o.delaySec * 1000);
  }
  if (ok === 0) return finish("error", errors.join(" · ") || "Falhou em todos os destinos.");
  return finish("sent", errors.length ? errors.join(" · ") : null, ok);
}

function friendlySendError(m: string) {
  if (/CHAT_WRITE_FORBIDDEN|CHAT_ADMIN_REQUIRED|CHAT_SEND_.*FORBIDDEN/.test(m)) return "a conta não pode postar aqui";
  if (/CHANNEL_PRIVATE|CHANNEL_INVALID|PEER_ID_INVALID/.test(m)) return "a conta não está mais neste canal";
  if (/TOPIC_CLOSED/.test(m)) return "o tópico está fechado";
  if (/TOPIC_DELETED|REPLY_MESSAGE_ID_INVALID|MSG_ID_INVALID/.test(m)) return "o tópico não existe mais";
  if (/SLOWMODE_WAIT/.test(m)) return "modo lento do grupo";
  if (/FLOOD/.test(m)) return "limite do Telegram, tentando de novo depois";
  return m;
}

// ── Leitura da origem ──────────────────────────────────────────────────────
const running = new Set<string>();

async function checkRule(conn: Conn, rule: Rule) {
  if (running.has(rule.id)) return;
  running.add(rule.id);
  try {
    const peer = inputPeer(rule.source);
    // 1ª vez (ou recomeço): escolhe de onde começar
    if (!rule.lastMessageId) {
      const id = await startPoint(conn, rule, peer);
      await db.update(repostRules).set({ lastMessageId: id, lastError: null }).where(eq(repostRules.id, rule.id));
      rule.lastMessageId = id;
      log(`[regra ${rule.id}] começando depois do post ${id} (${rule.options.historyMode})`);
      if (id >= 0 && rule.options.historyMode === "new") return;
    }
    const BATCH = 50;
    const msgs = (await conn.client.getMessages(peer, { minId: Math.max(0, rule.lastMessageId), limit: BATCH, reverse: true })).filter(
      (m): m is Api.Message => m instanceof Api.Message,
    );
    if (!msgs.length) return;
    const full = msgs.length >= BATCH;

    // agrupa álbuns; o último álbum, se ainda estiver chegando, fica para a próxima volta
    const groups: Api.Message[][] = [];
    for (const m of msgs) {
      const prev = groups[groups.length - 1];
      if (m.groupedId && prev && prev[0].groupedId && String(prev[0].groupedId) === String(m.groupedId)) prev.push(m);
      else groups.push([m]);
    }
    const now = Date.now() / 1000;
    const tail = groups[groups.length - 1];
    // álbum no fim: pode estar chegando, ou cortado pelo tamanho do lote
    if (tail[0].groupedId && groups.length > 1 && (full || now - Math.max(...tail.map((m) => m.date)) < 4)) groups.pop();
    else if (tail[0].groupedId && !full && now - Math.max(...tail.map((m) => m.date)) < 4) groups.pop();

    let ignored = false;
    for (const g of groups) {
      if (!conns.get(conn.accountId)?.rules.has(rule.id)) return; // desligada no meio
      if (!topicRoute(rule.options, topicOf(g[0]), rule.dests)) {
        // tópico não escolhido: só anda para a frente, sem contar como pulado
        rule.lastMessageId = Math.max(rule.lastMessageId, ...g.map((m) => m.id));
        ignored = true;
        continue;
      }
      await processGroup(conn, rule, g);
    }
    if (ignored) await db.update(repostRules).set({ lastMessageId: sql`GREATEST(${repostRules.lastMessageId}, ${rule.lastMessageId})` }).where(eq(repostRules.id, rule.id));
    // histórico: ainda tem mais, segue sem esperar a próxima volta
    if (full && groups.length) setTimeout(() => enqueue(conn, rule), 500);
  } catch (e) {
    const m = errText(e);
    log(`[regra ${rule.id}] erro lendo a origem:`, m);
    if (/AUTH_KEY_UNREGISTERED|SESSION_REVOKED|USER_DEACTIVATED/.test(m)) await expireAccount(conn.accountId);
    else
      await db
        .update(repostRules)
        .set({ lastError: /CHANNEL_PRIVATE|CHANNEL_INVALID/.test(m) ? "A conta não tem mais acesso ao canal de origem." : `Erro lendo a origem: ${m}` })
        .where(eq(repostRules.id, rule.id));
  } finally {
    running.delete(rule.id);
  }
}

const isMedia = (m: Api.Message) => {
  const k = kindOf(m);
  return k === "photo" || k === "video" || k === "document";
};

/**
 * Onde a regra começa (id do último post "já visto"; -1 = desde o primeiro post).
 * - new: depois do post mais recente
 * - last: as últimas N mídias (sem cortar álbum)
 * - all: tudo, pulando as N primeiras mídias se pedido
 */
async function startPoint(conn: Conn, rule: Rule, peer: Api.TypeInputPeer): Promise<number> {
  const o = rule.options;
  // Com tópicos escolhidos, a contagem de mídias olha só para eles
  const counts = (m: Api.Message) => isMedia(m) && !!topicRoute(o, topicOf(m), rule.dests);
  if (o.historyMode === "new") {
    const [latest] = await conn.client.getMessages(peer, { limit: 1 });
    return latest?.id || 0;
  }
  if (o.historyMode === "last") {
    let count = 0;
    let group: string | null = null;
    for await (const m of conn.client.iterMessages(peer, {})) {
      if (!(m instanceof Api.Message)) continue;
      const g = m.groupedId ? String(m.groupedId) : null;
      if (count >= o.historyCount && (!group || g !== group)) return m.id;
      if (counts(m)) count++;
      group = g;
    }
    return -1;
  }
  if (!o.skipFirst) return -1;
  let count = 0;
  let group: string | null = null;
  let lastId = -1;
  for await (const m of conn.client.iterMessages(peer, { reverse: true })) {
    if (!(m instanceof Api.Message)) continue;
    const g = m.groupedId ? String(m.groupedId) : null;
    if (count >= o.skipFirst && (!group || g !== group)) return lastId;
    if (counts(m)) count++;
    group = g;
    lastId = m.id;
  }
  return lastId;
}

function enqueue(conn: Conn, rule: Rule) {
  conn.chain = conn.chain.then(() => checkRule(conn, rule)).catch(() => undefined);
}

/** Post novo ao vivo: espera 2 s (álbum chega item por item) e confere a origem */
function onLive(conn: Conn, ev: NewMessageEvent) {
  const key = peerKey(ev.message.peerId);
  for (const rule of conn.rules.values()) {
    if (rule.source.id !== key) continue;
    clearTimeout(conn.pending.get(rule.id));
    conn.pending.set(
      rule.id,
      setTimeout(() => {
        conn.pending.delete(rule.id);
        enqueue(conn, rule);
      }, 2_000),
    );
  }
}

// ── Contas e sincronização com o banco ─────────────────────────────────────
async function expireAccount(accountId: string) {
  log(`[conta ${accountId}] sessão encerrada no Telegram`);
  await db.update(repostAccounts).set({ status: "expired", updatedAt: new Date() }).where(eq(repostAccounts.id, accountId));
  await db.update(repostRules).set({ lastError: "A conta foi desconectada do Telegram. Conecte de novo." }).where(eq(repostRules.accountId, accountId));
  await closeConn(accountId);
}

async function closeConn(accountId: string) {
  const c = conns.get(accountId);
  if (!c) return;
  conns.delete(accountId);
  for (const t of c.pending.values()) clearTimeout(t);
  try {
    await c.client.disconnect();
    await c.client.destroy();
  } catch {}
}

async function openConn(accountId: string, sessionEnc: string, creds: Creds): Promise<Conn | null> {
  const client = new TelegramClient(new StringSession(decrypt(sessionEnc)), creds.apiId, creds.apiHash, {
    connectionRetries: 10,
    autoReconnect: true,
    floodSleepThreshold: 300,
    deviceModel: "WebGran Repost",
    appVersion: "1.0",
  });
  client.setLogLevel("error" as never);
  try {
    await client.connect();
    if (!(await client.checkAuthorization())) {
      await expireAccount(accountId);
      return null;
    }
    await client.getDialogs({ limit: 200 }); // carrega canais (access hash) e liga as atualizações
  } catch (e) {
    log(`[conta ${accountId}] falha ao conectar:`, errText(e));
    if (/AUTH_KEY_UNREGISTERED|SESSION_REVOKED|USER_DEACTIVATED/.test(errText(e))) await expireAccount(accountId);
    return null;
  }
  const conn: Conn = { accountId, sessionEnc, client, rules: new Map(), chain: Promise.resolve(), pending: new Map() };
  client.addEventHandler((ev: NewMessageEvent) => onLive(conn, ev), new NewMessage({}));
  log(`[conta ${accountId}] conectada`);
  return conn;
}

async function sync() {
  const rows = await db
    .select({ rule: repostRules, account: repostAccounts })
    .from(repostRules)
    .innerJoin(repostAccounts, eq(repostRules.accountId, repostAccounts.id))
    .where(and(eq(repostRules.active, true), eq(repostAccounts.status, "active")));

  const lockedByStore = new Map<string, boolean>();
  const byAccount = new Map<string, { sessionEnc: string; creds: Creds; rules: Rule[] }>();
  for (const { rule, account } of rows) {
    if (!account.sessionEnc) continue;
    const creds = credsOf(account);
    if (!creds) continue;
    const dests = (Array.isArray(rule.dests) ? rule.dests : []) as RepostChat[];
    if (!dests.length) continue;
    // Repost fora do plano da loja (ou plano vencido): a regra fica parada até voltar
    if (!lockedByStore.has(rule.storeId)) lockedByStore.set(rule.storeId, (await storeLocked(rule.storeId)).includes("repost"));
    if (lockedByStore.get(rule.storeId)) continue;
    const entry = byAccount.get(account.id) || { sessionEnc: account.sessionEnc, creds, rules: [] };
    entry.rules.push({
      id: rule.id,
      storeId: rule.storeId,
      accountId: account.id,
      source: rule.source as RepostChat,
      dests,
      options: normalizeOptions(rule.options),
      lastMessageId: Number(rule.lastMessageId) || 0,
    });
    byAccount.set(account.id, entry);
  }

  // fecha contas sem regra ligada (ou que trocaram de sessão)
  for (const [id, c] of conns) {
    const want = byAccount.get(id);
    if (!want || want.sessionEnc !== c.sessionEnc) await closeConn(id);
  }

  for (const [id, want] of byAccount) {
    let conn = conns.get(id) || null;
    if (!conn) {
      conn = await openConn(id, want.sessionEnc, want.creds);
      if (!conn) continue;
      conns.set(id, conn);
    }
    const next = new Map(want.rules.map((r) => [r.id, r]));
    for (const [rid, r] of next) {
      const cur = conn.rules.get(rid);
      // mantém o último post já tratado em memória (o banco pode estar um passo atrás)
      // (0 no banco = recomeço pedido no painel; origem trocada também recomeça)
      if (cur && r.lastMessageId !== 0 && cur.source.id === r.source.id) r.lastMessageId = Math.max(r.lastMessageId, cur.lastMessageId);
    }
    conn.rules = next;
  }

  const ruleCount = [...conns.values()].reduce((n, c) => n + c.rules.size, 0);
  await db
    .insert(repostWorkerHeartbeat)
    .values({ id: "main", seenAt: new Date(), info: { accounts: conns.size, rules: ruleCount } })
    .onConflictDoUpdate({ target: repostWorkerHeartbeat.id, set: { seenAt: new Date(), info: { accounts: conns.size, rules: ruleCount } } });
}

async function pollAll() {
  for (const c of conns.values()) for (const r of c.rules.values()) enqueue(c, r);
}

async function cleanupLogs() {
  await db.delete(repostLogs).where(lt(repostLogs.createdAt, new Date(Date.now() - 14 * 86400_000)));
}

async function main() {
  log("Motor do Repost iniciado");
  const loop = async (fn: () => Promise<unknown>, ms: number, name: string) => {
    for (;;) {
      try {
        await fn();
      } catch (e) {
        log(`[${name}]`, errText(e));
      }
      await sleep(ms);
    }
  };
  void loop(sync, SYNC_MS, "sync");
  await sleep(5_000);
  void loop(pollAll, POLL_MS, "poll");
  void loop(cleanupLogs, 6 * 3600_000, "limpeza");
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    log("Encerrando…");
    await Promise.all([...conns.keys()].map(closeConn));
    process.exit(0);
  });
}
process.on("unhandledRejection", (e) => log("[erro solto]", errText(e)));

void main();
