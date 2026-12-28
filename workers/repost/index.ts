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
 * - Com mensagens antigas para trazer, primeiro compara a origem com cada destino e começa sozinho
 *   de onde cada um parou (só espera o vendedor se o destino tiver conteúdo e nada bater).
 *   Antes de cada envio confere de novo, para não repetir.
 * - Com tópicos escolhidos, lê só esses tópicos (nos dois lados), não o supergrupo inteiro.
 * - A cada lote de mensagens (até 600) a conta descansa no mínimo 35 minutos.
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
import { decidePost, destKey, GENERAL_TOPIC, linkKey, normalizeOptions, plainText, topicRoute, CAPTION_LIMIT, MESSAGE_LIMIT, type RepostChat, type RepostOptions } from "@/lib/repost/rules";
import { addItems, afterResume, CheckPlan, isDoubtful, missingItems, needsCheck, normalizeRun, readFrom, takeSlot, type PostItem, type RepostRun, type SendWindow } from "@/lib/repost/run";

const API_ID = Number(process.env.TELEGRAM_API_ID || 0);
const API_HASH = process.env.TELEGRAM_API_HASH || "";
const SYNC_MS = 30_000;
const POLL_MS = 20_000;
const REFRESH_MS = 60_000; // de quanto em quanto tempo olha o que chegou no destino por fora
const LIVE_DEPTH = 300; // repost só de posts novos: basta comparar com o fim do destino
const PAGE = 100; // máximo que o Telegram entrega por vez
const MAX_DOWNLOAD = 1_500 * 1024 * 1024; // conteúdo protegido: baixa até 1,5 GB

type Rule = {
  id: string;
  storeId: string;
  accountId: string;
  source: RepostChat;
  dests: RepostChat[];
  options: RepostOptions;
  run: RepostRun;
  lastMessageId: number;
};

/** O que já existe num destino (scopeOf: um tópico, ou o grupo inteiro separado por destKey) */
type DestIndex = { sets: Map<string, Set<string>>; lastId: number; at: number; full: boolean };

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
  /** regras já na fila (não empilha a mesma) */
  queued: Set<string>;
  index: Map<string, DestIndex>;
  /** lote atual da conta: vale para todos os reposts dela */
  window: SendWindow;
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
/** done = tratado; present = já estava em todos os destinos; stop = parou aqui e volta neste mesmo post depois */
type Outcome = "done" | "present" | "stop";
/** Destinos que já receberam o post em andamento (se parar no meio, não manda duas vezes) */
const partial = new Map<string, { post: number; dests: Set<string> }>();
const retries = new Map<string, { post: number; n: number }>();
/** Repost parado esperando algo ser resolvido (sem permissão, tópico fechado…) */
const holdUntil = new Map<string, number>();

async function processGroup(conn: Conn, rule: Rule, msgs: Api.Message[]): Promise<Outcome> {
  const o = rule.options;
  const lastId = Math.max(...msgs.map((m) => m.id));
  const firstCaption = msgs.find((m) => m.message)?.message ? htmlOf(msgs.find((m) => m.message)!) : "";
  const preview = plainText(firstCaption).slice(0, 140) || null;
  // Supergrupo com tópicos escolhidos: cada tópico tem suas mídias e seus destinos (quem não foi escolhido nem chega aqui)
  const route = topicRoute(o, topicOf(msgs[0]), rule.dests);
  const items = route ? msgs.filter((m) => wanted(route.types, m)) : [];
  const topicId = topicOf(msgs[0]);
  // quem continua de onde parou não recebe o que veio antes do ponto
  const dests = (route?.dests || []).filter((d) => afterResume(rule.run, o, topicId, destKey(d), lastId));
  if (route?.dests.length && !dests.length) return "present";

  const finish = async (...args: Parameters<typeof record>): Promise<Outcome> => {
    partial.delete(rule.id);
    retries.delete(rule.id);
    await record(...args);
    return "done";
  };
  const record = async (status: "sent" | "skipped" | "error", detail: string | null, ok = 0) => {
    await db
      .update(repostRules)
      .set({
        lastMessageId: sql`GREATEST(${repostRules.lastMessageId}, ${lastId})`,
        lastRunAt: new Date(),
        ...(status === "sent" ? { sentCount: sql`${repostRules.sentCount} + 1`, lastError: ok < dests.length ? detail : null } : {}),
        ...(status === "skipped" ? { skippedCount: sql`${repostRules.skippedCount} + 1` } : {}),
        ...(status === "error" ? { errorCount: sql`${repostRules.errorCount} + 1`, lastError: detail } : {}),
        ...(status === "sent" ? { options: patchRun({ count: conn.window.count, lastSendAt: new Date(conn.window.lastAt).toISOString() }) } : {}),
      })
      .where(mine(rule));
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

  // O que falta em cada destino (o texto também é comparado depois das trocas)
  const described = items.map((m) => ({ ...describe(m), ...(isText ? { sent: plainText(caption) } : {}) }));
  const already = partial.get(rule.id)?.post === lastId ? partial.get(rule.id)!.dests : new Set<string>();
  partial.set(rule.id, { post: lastId, dests: already });
  const todo: { dest: RepostChat; items: Api.Message[] }[] = [];
  for (const dest of dests) {
    if (already.has(destKey(dest))) continue;
    const has = await knownIn(conn, rule, dest);
    const missing = has ? missingItems(described, has) : items.map((_, n) => n);
    if (!missing.length) continue;
    todo.push({ dest, items: missing.map((n) => items[n]) });
  }
  if (!todo.length && !already.size) return "present";

  let ok = already.size;
  const errors: string[] = [];
  let blocked = false;
  for (const { dest, items } of todo) {
    const peer = inputPeer(dest);
    const into = replyTopic(dest);
    if (!stillOn(conn, rule)) return "stop";
    const slot = takeSlot(conn.window, o, Math.min(10, items.length), Date.now());
    if (slot !== "ok") {
      if (slot === "pause") await announcePause(conn, "batch");
      return "stop";
    }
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
      already.add(destKey(dest));
      const set = conn.index.get(scopeOf(dest))?.sets.get(destKey(dest));
      if (set) addItems(set, described);
    } catch (e) {
      const m = errText(e);
      // Limite do Telegram: a conta descansa e volta neste mesmo post
      if (/FLOOD/.test(m) || /A wait of/.test(m)) {
        const seconds = Number((e as { seconds?: number })?.seconds) || o.pauseMin * 60;
        conn.window.until = Date.now() + (seconds + 30) * 1000;
        log(`[conta ${conn.accountId}] limite do Telegram, volta em ${seconds}s`);
        await announcePause(conn, "telegram");
        return "stop";
      }
      // Conexão caiu no meio: pode ter chegado ou não. Confere o destino antes de tentar de novo.
      if (/TIMEOUT|TIMED ?OUT|CONNECTION|NOT CONNECTED|DISCONNECT|CALL_FAIL|INTERNAL/i.test(m)) {
        const r = retries.get(rule.id);
        const n = r?.post === lastId ? r.n + 1 : 1;
        retries.set(rule.id, { post: lastId, n });
        const idx = conn.index.get(scopeOf(dest));
        if (idx) idx.at = 0;
        if (n <= 5) {
          log(`[regra ${rule.id}] conexão falhou no post ${lastId}, tentativa ${n}`);
          return "stop";
        }
      }
      if (BLOCKED_RE.test(m)) blocked = true;
      errors.push(`${dest.title}${into ? ` (${dest.topic!.title})` : ""}: ${friendlySendError(m)}`);
      log(`[regra ${rule.id}] erro em ${dest.title}:`, m);
    }
    await sleep(o.delaySec * 1000);
  }
  // Trazendo o histórico, não passa por cima de um destino bloqueado: espera resolver e continua daqui
  if (ok === 0 && blocked && needsCheck(o)) {
    holdUntil.set(`${rule.id}:${rule.run.epoch}`, Date.now() + 5 * 60_000);
    await db.update(repostRules).set({ lastError: `Parado: ${errors.join(" · ")}. Resolva no Telegram e ele continua sozinho.` }).where(mine(rule));
    return "stop";
  }
  if (ok === 0) return finish("error", errors.join(" · ") || "Falhou em todos os destinos.");
  return finish("sent", errors.length ? errors.join(" · ") : null, ok);
}

const BLOCKED_RE = /FORBIDDEN|ADMIN_REQUIRED|CHANNEL_PRIVATE|CHANNEL_INVALID|PEER_ID_INVALID|TOPIC_CLOSED|TOPIC_DELETED|REPLY_MESSAGE_ID_INVALID/;

function friendlySendError(m: string) {
  if (/CHAT_WRITE_FORBIDDEN|CHAT_ADMIN_REQUIRED|CHAT_SEND_.*FORBIDDEN/.test(m)) return "a conta não pode postar aqui";
  if (/CHANNEL_PRIVATE|CHANNEL_INVALID|PEER_ID_INVALID/.test(m)) return "a conta não está mais neste canal";
  if (/TOPIC_CLOSED/.test(m)) return "o tópico está fechado";
  if (/TOPIC_DELETED|REPLY_MESSAGE_ID_INVALID|MSG_ID_INVALID/.test(m)) return "o tópico não existe mais";
  if (/SLOWMODE_WAIT/.test(m)) return "modo lento do grupo";
  if (/FLOOD/.test(m)) return "limite do Telegram, tentando de novo depois";
  return m;
}

// ── Estado do repost no banco ──────────────────────────────────────────────
const patchRun = (patch: Partial<RepostRun>) => sql`jsonb_set(${repostRules.options}, '{run}', COALESCE(${repostRules.options}->'run', '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb)`;

/** Só grava se o repost não recomeçou no painel nesse meio-tempo */
const mine = (rule: Rule) => and(eq(repostRules.id, rule.id), sql`COALESCE(${repostRules.options}->'run'->>'epoch', '') = ${rule.run.epoch}`);

async function setRun(rule: Rule, patch: Partial<RepostRun>, extra: { lastError?: string | null; lastMessageId?: number } = {}) {
  await db.update(repostRules).set({ options: patchRun(patch), ...extra }).where(mine(rule));
  Object.assign(rule.run, patch);
}

/** O repost continua ligado e é o mesmo (não foi editado nem recomeçado)? */
function stillOn(conn: Conn, rule: Rule) {
  const now = conns.get(conn.accountId);
  return now === conn && now.rules.get(rule.id)?.run.epoch === rule.run.epoch;
}

/** A pausa é da conta: aparece em todos os reposts ligados dela */
async function announcePause(conn: Conn, pauseReason: "batch" | "telegram") {
  const pauseUntil = new Date(conn.window.until).toISOString();
  log(`[conta ${conn.accountId}] pausa até ${pauseUntil} (${pauseReason}, ${conn.window.count} enviadas)`);
  for (const r of conn.rules.values()) await setRun(r, { pauseUntil, pauseReason, count: conn.window.count, lastSendAt: new Date(conn.window.lastAt || Date.now()).toISOString() });
}

// ── O que já existe no destino ─────────────────────────────────────────────
function describe(m: Api.Message): PostItem {
  const kind = kindOf(m) || "text";
  const media = m.media;
  if (media instanceof Api.MessageMediaPhoto && media.photo) return { kind, mediaId: String(media.photo.id) };
  if (media instanceof Api.MessageMediaDocument && media.document instanceof Api.Document) {
    const d = media.document;
    return {
      kind,
      mediaId: String(d.id),
      size: Number(d.size),
      duration: d.attributes.find((a): a is Api.DocumentAttributeVideo => a instanceof Api.DocumentAttributeVideo)?.duration,
      name: d.attributes.find((a): a is Api.DocumentAttributeFilename => a instanceof Api.DocumentAttributeFilename)?.fileName,
    };
  }
  return { kind, text: m.message || "" };
}

/** Tópico que dá para ler sozinho. O Geral não: as mensagens dele ficam soltas no grupo. */
const ownTopic = (d: RepostChat) => (d.forum && d.topic && d.topic.id !== GENERAL_TOPIC ? d.topic.id : 0);
/** O que ler para conhecer um destino: só o tópico, ou o grupo inteiro */
const scopeOf = (d: RepostChat) => (ownTopic(d) ? destKey(d) : d.id);
/** Tópicos escolhidos na origem, quando dá para ler só eles */
const sourceTopics = (o: RepostOptions) => (o.topics.length && o.topics.every((t) => t.id !== GENERAL_TOPIC) ? o.topics.map((t) => t.id) : null);

/** Mensagens de um tópico só, página por página, até a página vir vazia */
async function* topicMessages(client: TelegramClient, peer: Api.TypeInputPeer, topicId: number, o: { minId?: number; limit?: number; reverse?: boolean; onTotal?: (n: number) => void } = {}) {
  const minId = o.minId ?? 0;
  let at = o.reverse ? minId : 0;
  let left = o.limit ?? Infinity;
  while (left > 0) {
    const limit = Math.min(PAGE, left);
    const page = await client.getMessages(peer, { replyTo: topicId, limit, ...(o.reverse ? { reverse: true, minId: at } : { minId, ...(at ? { offsetId: at } : {}) }) });
    o.onTotal?.(page.total ?? 0);
    const news = [...page].filter((m) => (o.reverse ? m.id > at : m.id > minId && (!at || m.id < at))).sort((a, b) => (o.reverse ? a.id - b.id : b.id - a.id));
    if (!news.length) return;
    yield* news;
    at = news[news.length - 1].id;
    left -= news.length;
    // encostou no limite de baixo: não há mais nada (e pedir outra página daria erro na biblioteca)
    if (!o.reverse && at - minId <= 1) return;
    if (left > 0) await sleep(1_000); // ritmo que o Telegram aceita sem reclamar
  }
}

/** Lê o destino (inteiro, ou só o fim dele) e depois só o que chegou de novo */
async function loadIndex(conn: Conn, dest: RepostChat, full: boolean, onRead?: (n: number, total: number) => Promise<void>): Promise<DestIndex> {
  const scope = scopeOf(dest);
  const topicId = ownTopic(dest);
  let idx = conn.index.get(scope);
  if (idx && (idx.full || !full) && Date.now() - idx.at < REFRESH_MS) return idx;
  const fresh = !idx || (full && !idx.full);
  if (fresh) idx = { sets: new Map(), lastId: 0, at: 0, full };
  const minId = idx!.lastId;
  let n = 0;
  let lastId = minId;
  let total = 0;
  const range = fresh ? (full ? {} : { limit: LIVE_DEPTH }) : { minId };
  const list = topicId ? topicMessages(conn.client, inputPeer(dest), topicId, { ...range, onTotal: (t) => (total ||= t) }) : conn.client.iterMessages(inputPeer(dest), range);
  for await (const m of list) {
    lastId = Math.max(lastId, m.id);
    if (m instanceof Api.Message && kindOf(m)) {
      const key = topicId ? scope : dest.forum ? linkKey(dest.id, topicOf(m)) : dest.id;
      let set = idx!.sets.get(key);
      if (!set) idx!.sets.set(key, (set = new Set()));
      addItems(set, [describe(m)]);
    }
    if (++n % (topicId ? 200 : 1000) === 0) await onRead?.(n, total);
  }
  // tópico entregue pela metade faria repetir: confere no grupo inteiro
  if (topicId && fresh && full && n < total * 0.9 - 5) {
    log(`[conta ${conn.accountId}] tópico ${scope}: vieram ${n} de ${total}, lendo o grupo inteiro`);
    const set = idx!.sets.get(scope) ?? new Set<string>();
    idx!.sets.set(scope, set);
    let seen = 0;
    for await (const m of conn.client.iterMessages(inputPeer(dest), {})) {
      if (m instanceof Api.Message && kindOf(m) && topicOf(m) === topicId) {
        lastId = Math.max(lastId, m.id);
        addItems(set, [describe(m)]);
      }
      if (++seen % 1000 === 0) await onRead?.(seen, 0);
    }
  }
  idx!.lastId = lastId;
  idx!.at = Date.now();
  conn.index.set(scope, idx!);
  return idx!;
}

/** O que este destino já tem; null = este repost não confere */
async function knownIn(conn: Conn, rule: Rule, dest: RepostChat): Promise<Set<string> | null> {
  if (!rule.options.checkDest) return null;
  try {
    const idx = await loadIndex(conn, dest, needsCheck(rule.options));
    const key = destKey(dest);
    let set = idx.sets.get(key);
    if (!set) idx.sets.set(key, (set = new Set()));
    return set;
  } catch (e) {
    // sem conseguir ler o destino, o histórico não sai (poderia repetir); post novo segue
    if (needsCheck(rule.options)) throw new Error(`não foi possível ler "${dest.title}" para conferir o que já está lá (${errText(e)})`);
    log(`[regra ${rule.id}] não leu o destino ${dest.title}:`, errText(e));
    return null;
  }
}

class Stopped extends Error {}

/** Compara a origem inteira com cada destino e libera o envio (ou espera o vendedor, se ficar em dúvida) */
async function runCheck(conn: Conn, rule: Rule, peer: Api.TypeInputPeer) {
  const o = rule.options;
  const tell = async (progress: string) => {
    if (!stillOn(conn, rule)) throw new Stopped();
    await setRun(rule, { progress });
  };
  const of = (n: number, total: number) => `${n.toLocaleString("pt-BR")}${total > n ? ` de ${total.toLocaleString("pt-BR")}` : ""} mensagens`;
  // só os destinos que recebem algum tópico, e só o tópico que recebe
  const chats = [...new Map(rule.dests.map((d) => [scopeOf(d), d])).values()];
  for (const [i, d] of chats.entries()) {
    const label = `Lendo ${d.title}${ownTopic(d) ? ` › ${d.topic!.title}` : ""}${chats.length > 1 ? ` (${i + 1} de ${chats.length})` : ""}`;
    await tell(`${label}…`);
    try {
      await loadIndex(conn, d, true, (n, total) => tell(`${label}: ${of(n, total)}`));
    } catch (e) {
      if (e instanceof Stopped) throw e;
      throw new Error(`não foi possível ler "${d.title}" (${errText(e)})`);
    }
  }
  await tell("Lendo a origem…");
  const start = await startPoint(conn, rule, peer);
  const plan = new CheckPlan(o);
  if (o.topics.length) for (const t of o.topics) plan.touch(t.id, topicRoute(o, t.id, rule.dests)!.dests);
  else plan.touch(0, rule.dests);
  const empty = new Set<string>();
  const has = (key: string) => (conn.index.get(key) ?? conn.index.get(key.split(":")[0]))?.sets.get(key) ?? empty;
  const flush = (g: Api.Message[]) => {
    const topicId = topicOf(g[0]);
    const route = topicRoute(o, topicId, rule.dests);
    const items = route ? g.filter((m) => wanted(route.types, m)) : [];
    if (!route || !items.length) return;
    const withText = g.find((m) => m.message);
    const isText = items.every((m) => kindOf(m) === "text");
    const decision = decidePost(o, withText ? htmlOf(withText) : "", isText);
    plan.add({ id: Math.max(...g.map((m) => m.id)), topicId, items: items.map((m) => ({ ...describe(m), ...(isText && !decision.skip ? { sent: plainText(decision.caption) } : {}) })), blocked: !!decision.skip }, route.dests, has);
  };
  const minId = Math.max(0, start);
  const only = sourceTopics(o);
  for (const [i, topicId] of (only ?? [0]).entries()) {
    const name = o.topics.find((t) => t.id === topicId)?.title;
    const label = `Comparando com a origem${topicId ? ` › ${name}${only!.length > 1 ? ` (${i + 1} de ${only!.length})` : ""}` : ""}`;
    let group: Api.Message[] = [];
    let n = 0;
    let total = 0;
    for await (const m of topicId ? topicMessages(conn.client, peer, topicId, { reverse: true, minId, onTotal: (t) => (total ||= t) }) : conn.client.iterMessages(peer, { reverse: true, minId })) {
      if (++n % (topicId ? 200 : 1000) === 0) await tell(`${label}: ${of(n, minId ? 0 : total)}`);
      if (!(m instanceof Api.Message)) continue;
      if (group.length && !(m.groupedId && String(group[0].groupedId) === String(m.groupedId))) {
        flush(group);
        group = [];
      }
      group.push(m);
    }
    if (group.length) flush(group);
    if (topicId && !minId && n < total * 0.9 - 5) log(`[regra ${rule.id}] origem ${name}: vieram ${n} de ${total}`);
  }
  if (!stillOn(conn, rule)) return;
  const report = plan.result((key) => has(key).size);
  await setRun(rule, { phase: report.some(isDoubtful) ? "ready" : "go", progress: null, report, start }, { lastError: null });
  log(`[regra ${rule.id}] verificação pronta:`, JSON.stringify(report.slice(0, 20)));
}

// ── Leitura da origem ──────────────────────────────────────────────────────
const running = new Set<string>();

async function checkRule(conn: Conn, rule: Rule) {
  if (running.has(rule.id)) return;
  if (!stillOn(conn, rule)) return;
  if ((holdUntil.get(`${rule.id}:${rule.run.epoch}`) || 0) > Date.now()) return;
  running.add(rule.id);
  try {
    const peer = inputPeer(rule.source);
    if (needsCheck(rule.options) && rule.run.phase !== "go") {
      if (rule.run.phase === "check") await runCheck(conn, rule, peer);
      return; // "ready": espera o vendedor
    }
    // conta descansando
    if (conn.window.until > Date.now()) return;
    if (conn.window.until) {
      conn.window.until = 0;
      conn.window.count = 0;
      for (const r of conn.rules.values()) await setRun(r, { pauseUntil: null, pauseReason: null, count: 0 });
    }
    // 1ª vez (ou recomeço): escolhe de onde começar
    if (!rule.lastMessageId) {
      const id = needsCheck(rule.options) ? readFrom(rule.run) : await startPoint(conn, rule, peer);
      await db.update(repostRules).set({ lastMessageId: id, lastError: null }).where(mine(rule));
      rule.lastMessageId = id;
      log(`[regra ${rule.id}] começando depois do post ${id} (${rule.options.historyMode})`);
      if (id >= 0 && rule.options.historyMode === "new") return;
    }
    const { msgs, full, upTo } = await nextPosts(conn, rule, peer);
    if (!msgs.length) {
      if (upTo > rule.lastMessageId) await skipTo(rule, upTo);
      return;
    }

    // agrupa álbuns; o último álbum, se ainda estiver chegando, fica para a próxima volta
    const groups: Api.Message[][] = [];
    for (const m of msgs) {
      const prev = groups[groups.length - 1];
      if (m.groupedId && prev && prev[0].groupedId && String(prev[0].groupedId) === String(m.groupedId)) prev.push(m);
      else groups.push([m]);
    }
    const now = Date.now() / 1000;
    const tail = groups[groups.length - 1];
    const before = groups.length;
    // álbum no fim: pode estar chegando, ou cortado pelo tamanho do lote
    if (tail[0].groupedId && groups.length > 1 && (full || now - Math.max(...tail.map((m) => m.date)) < 4)) groups.pop();
    else if (tail[0].groupedId && !full && now - Math.max(...tail.map((m) => m.date)) < 4) groups.pop();

    let ignored = false;
    let stopped = false;
    for (const g of groups) {
      if (!stillOn(conn, rule)) return; // desligada ou editada no meio
      if (!topicRoute(rule.options, topicOf(g[0]), rule.dests)) {
        // tópico não escolhido: só anda para a frente, sem contar como pulado
        rule.lastMessageId = Math.max(rule.lastMessageId, ...g.map((m) => m.id));
        ignored = true;
        continue;
      }
      const outcome = await processGroup(conn, rule, g);
      if (outcome === "stop") {
        stopped = true;
        break;
      }
      if (outcome === "present") {
        rule.lastMessageId = Math.max(rule.lastMessageId, ...g.map((m) => m.id));
        ignored = true;
      }
    }
    if (ignored) await skipTo(rule, rule.lastMessageId);
    if (stopped) return;
    // tudo tratado até aqui: o que veio nos outros tópicos fica para trás
    if (groups.length === before && upTo > rule.lastMessageId) await skipTo(rule, upTo);
    // histórico: ainda tem mais, segue sem esperar a próxima volta
    if (full && groups.length) setTimeout(() => enqueue(conn, rule), 500);
  } catch (e) {
    if (e instanceof Stopped) return;
    const m = errText(e);
    log(`[regra ${rule.id}] erro lendo a origem:`, m);
    // não fica insistindo a cada 20 s numa leitura que falhou
    holdUntil.set(`${rule.id}:${rule.run.epoch}`, Date.now() + Math.max(60, Number((e as { seconds?: number })?.seconds) || 0) * 1000);
    if (/AUTH_KEY_UNREGISTERED|SESSION_REVOKED|USER_DEACTIVATED/.test(m)) await expireAccount(conn.accountId);
    else
      await db
        .update(repostRules)
        .set({ lastError: /CHANNEL_PRIVATE|CHANNEL_INVALID/.test(m) ? "A conta não tem mais acesso ao canal de origem." : m.startsWith("não foi possível ler") ? `Nada foi enviado: ${m}. Tentando de novo.` : `Erro lendo a origem: ${m}` })
        .where(mine(rule));
  } finally {
    running.delete(rule.id);
  }
}

/** Anda para a frente sem contar como enviado nem pulado */
async function skipTo(rule: Rule, id: number) {
  rule.lastMessageId = Math.max(rule.lastMessageId, id);
  await db.update(repostRules).set({ lastMessageId: sql`GREATEST(${repostRules.lastMessageId}, ${rule.lastMessageId})` }).where(mine(rule));
}

/**
 * Próximos posts da origem, do mais antigo para o mais novo. `full` = ainda tem mais depois.
 * Em dia, basta o fim do grupo. Atrasado e com tópicos escolhidos, busca só nesses tópicos;
 * `upTo` = até onde dá para andar quando acabar de tratar estes posts.
 */
async function nextPosts(conn: Conn, rule: Rule, peer: Api.TypeInputPeer): Promise<{ msgs: Api.Message[]; full: boolean; upTo: number }> {
  const minId = Math.max(0, rule.lastMessageId);
  const real = (list: Iterable<unknown>) => [...list].filter((m): m is Api.Message => m instanceof Api.Message);
  const only = sourceTopics(rule.options);
  const all = await conn.client.getMessages(peer, { minId, limit: PAGE, reverse: true });
  if (!only || all.length < PAGE) return { msgs: real(all), full: all.length >= PAGE, upTo: all.length ? Math.max(...all.map((m) => m.id)) : 0 };
  // o último post do grupo é visto antes dos tópicos: o que chegar durante a leitura fica para a próxima volta
  const [latest] = await conn.client.getMessages(peer, { limit: 1 });
  let upTo = latest?.id ?? 0;
  let full = false;
  const found: Api.Message[] = [];
  for (const topicId of only) {
    const page = [...(await conn.client.getMessages(peer, { replyTo: topicId, minId, limit: PAGE, reverse: true }))].filter((m) => m.id > minId);
    if (page.length >= PAGE) {
      // este tópico tem mais: os outros não podem passar na frente dele
      full = true;
      upTo = Math.min(upTo, Math.max(...page.map((m) => m.id)));
    }
    found.push(...real(page));
  }
  return { msgs: found.filter((m) => m.id <= upTo).sort((a, b) => a.id - b.id), full, upTo };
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
  const only = sourceTopics(o);
  const read = (reverse: boolean) => (only?.length === 1 ? topicMessages(conn.client, peer, only[0], { reverse }) : conn.client.iterMessages(peer, { reverse }));
  const counts = (m: Api.Message) => isMedia(m) && !!topicRoute(o, topicOf(m), rule.dests);
  if (o.historyMode === "new") {
    const [latest] = await conn.client.getMessages(peer, { limit: 1 });
    return latest?.id || 0;
  }
  if (o.historyMode === "last") {
    let count = 0;
    let group: string | null = null;
    for await (const m of read(false)) {
      if (!(m instanceof Api.Message)) continue;
      const g = m.groupedId ? String(m.groupedId) : null;
      if (count >= o.historyCount && (!group || g !== group)) return m.id;
      if (counts(m)) count++;
      group = g;
    }
    return -1;
  }
  if (o.historyMode === "resume" || !o.skipFirst) return -1;
  let count = 0;
  let group: string | null = null;
  let lastId = -1;
  for await (const m of read(true)) {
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
  if (conn.queued.has(rule.id)) return;
  conn.queued.add(rule.id);
  conn.chain = conn.chain
    .then(() => {
      conn.queued.delete(rule.id);
      // a regra pode ter mudado enquanto esperava na fila
      return checkRule(conn, conn.rules.get(rule.id) ?? rule);
    })
    .catch(() => undefined);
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
  const conn: Conn = { accountId, sessionEnc, client, rules: new Map(), chain: Promise.resolve(), pending: new Map(), queued: new Set(), index: new Map(), window: { count: 0, lastAt: 0, until: 0 } };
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
      run: normalizeRun(rule.options),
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
      // motor reiniciou: retoma o lote e a pausa de onde estavam
      for (const { run } of want.rules) {
        const at = run.lastSendAt ? Date.parse(run.lastSendAt) : 0;
        if (at > conn.window.lastAt) Object.assign(conn.window, { lastAt: at, count: run.count });
        conn.window.until = Math.max(conn.window.until, run.pauseUntil ? Date.parse(run.pauseUntil) : 0);
      }
      conns.set(id, conn);
    }
    const next = new Map(want.rules.map((r) => [r.id, r]));
    for (const [rid, r] of next) {
      const cur = conn.rules.get(rid);
      // mantém o último post já tratado em memória (o banco pode estar um passo atrás)
      // (0 no banco = recomeço pedido no painel; origem trocada também recomeça)
      if (cur && r.lastMessageId !== 0 && cur.source.id === r.source.id && cur.run.epoch === r.run.epoch) r.lastMessageId = Math.max(r.lastMessageId, cur.lastMessageId);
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

/** Só para os testes */
export const forTests = { conns, checkRule };

if (!process.env.VITEST) void main();
