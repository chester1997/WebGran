import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { repostAccounts, repostLogs, repostRules, repostWorkerHeartbeat } from "@/db/schema";
import { destKey, normalizeOptions, topicsError, type RepostChat, type RepostOptions } from "./rules";
import { checkChanged, needsCheck, normalizeRun, restartRun, type RepostRun } from "./run";
import { envCreds } from "./telegram-account";
import { repostKeyConfigured } from "./crypto";

export type RepostAccountView = {
  phone: string | null;
  status: string;
  name: string | null;
  username: string | null;
} | null;

export type RepostRuleView = {
  id: string;
  name: string;
  source: RepostChat;
  dests: RepostChat[];
  options: RepostOptions;
  run: RepostRun;
  active: boolean;
  sentCount: number;
  skippedCount: number;
  errorCount: number;
  lastError: string | null;
  lastRunAt: string | null;
};

export type RepostLogView = {
  id: string;
  ruleId: string;
  status: string;
  detail: string | null;
  preview: string | null;
  destsOk: number;
  destsTotal: number;
  createdAt: string;
};

export type RepostState = {
  ready: boolean; // migração rodada
  /** REPOST_ENCRYPTION_KEY configurada (sem ela nada é salvo) */
  encKey: boolean;
  /** Chave do app salva (api_id + api_hash), ou a reserva da plataforma */
  keys: { saved: boolean; apiId: number | null; own: boolean };
  worker: { online: boolean; seenAt: string | null };
  account: RepostAccountView;
  rules: RepostRuleView[];
  logs: RepostLogView[];
};

const maskPhone = (p: string | null) => !p ? null : (p.length > 6 ? `${p.slice(0, 5)} •••• ${p.slice(-4)}` : p);

export async function getRepostState(storeId: string): Promise<RepostState> {
  const base: RepostState = { ready: true, encKey: repostKeyConfigured(), keys: { saved: !!envCreds(), apiId: null, own: false }, worker: { online: false, seenAt: null }, account: null, rules: [], logs: [] };
  try {
    const [acc, rules, logs, hb] = await Promise.all([
      db.query.repostAccounts.findFirst({ where: eq(repostAccounts.storeId, storeId) }),
      db.select().from(repostRules).where(eq(repostRules.storeId, storeId)).orderBy(repostRules.createdAt),
      db.select().from(repostLogs).where(eq(repostLogs.storeId, storeId)).orderBy(desc(repostLogs.createdAt)).limit(40),
      db.query.repostWorkerHeartbeat.findFirst({ where: eq(repostWorkerHeartbeat.id, "main") }),
    ]);
    return {
      ...base,
      keys: { saved: !!(acc?.apiId && acc.apiHashEnc) || !!envCreds(), apiId: acc?.apiId ?? null, own: !!(acc?.apiId && acc.apiHashEnc) },
      worker: { online: !!hb && Date.now() - hb.seenAt.getTime() < 120_000, seenAt: hb?.seenAt.toISOString() ?? null },
      account: acc ? { phone: maskPhone(acc.phone), status: acc.status, name: acc.tgName, username: acc.tgUsername } : null,
      rules: rules.map((r) => ({
        id: r.id,
        name: r.name,
        source: r.source as RepostChat,
        dests: (Array.isArray(r.dests) ? r.dests : []) as RepostChat[],
        options: normalizeOptions(r.options),
        run: normalizeRun(r.options),
        active: r.active,
        sentCount: r.sentCount,
        skippedCount: r.skippedCount,
        errorCount: r.errorCount,
        lastError: r.lastError,
        lastRunAt: r.lastRunAt?.toISOString() ?? null,
      })),
      logs: logs.map((l) => ({
        id: l.id,
        ruleId: l.ruleId,
        status: l.status,
        detail: l.detail,
        preview: l.preview,
        destsOk: l.destsOk,
        destsTotal: l.destsTotal,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  } catch (e) {
    if (/does not exist/i.test(String((e as Error)?.message))) return { ...base, ready: false };
    throw e;
  }
}

export const cleanChat = (c: RepostChat): RepostChat => ({
  id: String(c.id).replace(/\D/g, ""),
  accessHash: c.accessHash ? String(c.accessHash).replace(/[^\d-]/g, "") : null,
  kind: c.kind === "chat" ? "chat" : "channel",
  title: String(c.title || "").slice(0, 200),
  username: c.username ? String(c.username).slice(0, 64) : null,
  ...(c.forum ? { forum: true } : {}),
  ...(c.forum && Number(c.topic?.id) > 0 ? { topic: { id: Math.floor(Number(c.topic!.id)), title: String(c.topic!.title || "").slice(0, 200) } } : {}),
});

export type RuleInput = { id?: string; name: string; source: RepostChat; dests: RepostChat[]; options: unknown; active: boolean };

export async function saveRule(storeId: string, input: RuleInput): Promise<{ ok: boolean; error?: string; id?: string }> {
  const acc = await db.query.repostAccounts.findFirst({ where: eq(repostAccounts.storeId, storeId) });
  if (!acc || acc.status !== "active") return { ok: false, error: "Conecte a conta do Telegram primeiro." };
  if (!input.source?.id) return { ok: false, error: "Escolha o canal de origem." };
  const source = cleanChat(input.source);
  const dests = (input.dests || []).map(cleanChat).filter((d) => d.id && d.id !== source.id);
  const unique = [...new Map(dests.map((d) => [destKey(d), d])).values()].slice(0, 100);
  if (!unique.length) return { ok: false, error: "Escolha pelo menos um destino." };
  const options = normalizeOptions(input.options);
  if (!source.forum) options.topics = [];
  const topicProblem = topicsError(options, unique);
  if (topicProblem) return { ok: false, error: topicProblem };
  const values = {
    name: (input.name || "").trim().slice(0, 80) || source.title,
    source,
    dests: unique,
    options,
    active: Boolean(input.active),
    updatedAt: new Date(),
  };
  if (input.id) {
    const cur = await db.query.repostRules.findFirst({ where: and(eq(repostRules.id, input.id), eq(repostRules.storeId, storeId)) });
    if (!cur) return { ok: false, error: "Regra não encontrada." };
    // trocou a origem: recomeça dos posts novos dela
    const sourceChanged = (cur.source as RepostChat)?.id !== source.id;
    // mudou o ponto de partida (novos / histórico / últimas N / pular N): recomeça por ele
    const was = normalizeOptions(cur.options);
    const now = values.options;
    const historyChanged = was.historyMode !== now.historyMode || (now.historyMode === "last" && was.historyCount !== now.historyCount) || (now.historyMode === "all" && was.skipFirst !== now.skipFirst);
    // mudou quem recebe ou o que pegar: compara tudo de novo antes de enviar
    const restart = sourceChanged || historyChanged || (needsCheck(now) && checkChanged({ options: was, dests: cur.dests as RepostChat[] }, { options: now, dests: unique }));
    // o estado (verificação, lote) é do motor: junta com o que está no banco em vez de sobrescrever
    const run = restart ? restartRun(now, randomUUID()) : {};
    await db
      .update(repostRules)
      .set({
        ...values,
        options: sql`${JSON.stringify(now)}::jsonb || jsonb_build_object('run', COALESCE(${repostRules.options}->'run', '{}'::jsonb) || ${JSON.stringify(run)}::jsonb)`,
        accountId: acc.id,
        ...(restart ? { lastMessageId: 0 } : {}),
        lastError: null,
      })
      .where(eq(repostRules.id, cur.id));
    return { ok: true, id: cur.id };
  }
  const [row] = await db.insert(repostRules).values({ storeId, accountId: acc.id, ...values, options: { ...options, run: restartRun(options, randomUUID()) } }).returning({ id: repostRules.id });
  return { ok: true, id: row.id };
}

const patchRun = (patch: object) => sql`jsonb_set(${repostRules.options}, '{run}', COALESCE(${repostRules.options}->'run', '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb)`;

/** Volta ao começo da origem para mandar também os posts que ficaram para trás (sem repetir os que já estão lá) */
export async function sendGaps(storeId: string, id: string, epoch: string): Promise<{ ok: boolean; error?: string }> {
  const done = await db
    .update(repostRules)
    .set({ options: patchRun({ epoch: randomUUID(), from: "gaps" }), lastMessageId: 0, active: true, lastError: null })
    .where(and(eq(repostRules.id, id), eq(repostRules.storeId, storeId), sql`${repostRules.options}->'run'->>'epoch' = ${epoch}`, sql`${repostRules.options}->'run'->>'phase' = 'go'`))
    .returning({ id: repostRules.id });
  return done.length ? { ok: true } : { ok: false, error: "O repost mudou. Atualize a página e tente de novo." };
}

/** Libera o envio quando a verificação ficou em dúvida (só vale para a verificação que está na tela) */
export async function startAfterCheck(storeId: string, id: string, epoch: string, from: "continue" | "gaps"): Promise<{ ok: boolean; error?: string }> {
  const done = await db
    .update(repostRules)
    .set({ options: patchRun({ phase: "go", from }), active: true, lastError: null })
    .where(and(eq(repostRules.id, id), eq(repostRules.storeId, storeId), sql`${repostRules.options}->'run'->>'epoch' = ${epoch}`, sql`${repostRules.options}->'run'->>'phase' = 'ready'`))
    .returning({ id: repostRules.id });
  return done.length ? { ok: true } : { ok: false, error: "A verificação mudou. Atualize a página e confira de novo." };
}

/**
 * Compara a origem com os destinos (de novo), sem enviar nada até o vendedor liberar.
 * `resume`: o repost só mandava posts novos e passa a continuar de onde o destino parou.
 */
export async function recheckRule(storeId: string, id: string, resume = false): Promise<{ ok: boolean; error?: string }> {
  const cur = await db.query.repostRules.findFirst({ where: and(eq(repostRules.id, id), eq(repostRules.storeId, storeId)) });
  if (!cur) return { ok: false, error: "Regra não encontrada." };
  const o = normalizeOptions({ ...(cur.options as object), ...(resume ? { historyMode: "resume" } : {}) });
  if (!needsCheck(o)) return { ok: false, error: "Este repost só manda posts novos, não há o que verificar." };
  await db.update(repostRules).set({
    options: sql`${JSON.stringify(o)}::jsonb || jsonb_build_object('run', COALESCE(${repostRules.options}->'run', '{}'::jsonb) || ${JSON.stringify(restartRun(o, randomUUID()))}::jsonb)`,
    lastMessageId: 0, lastError: null, active: true }).where(eq(repostRules.id, cur.id));
  return { ok: true };
}

export async function setRuleActive(storeId: string, id: string, active: boolean) {
  await db.update(repostRules).set({ active, updatedAt: new Date(), ...(active ? { lastError: null } : {}) }).where(and(eq(repostRules.id, id), eq(repostRules.storeId, storeId)));
}

export async function deleteRule(storeId: string, id: string) {
  await db.delete(repostRules).where(and(eq(repostRules.id, id), eq(repostRules.storeId, storeId)));
}
