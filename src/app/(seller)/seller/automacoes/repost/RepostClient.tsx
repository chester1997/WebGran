"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  Info,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Pencil,
  Phone,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  SkipForward,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button, Card, ConfirmDialog, Switch, Toast } from "@/components/seller-v2";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { DEFAULT_OPTIONS, MAX_BATCH, MIN_PAUSE, normalizeOptions, DEFAULT_SALES_TERMS, destKey, linkedDests, previewRules, setTopicLink, topicsError, type RepostChat, type RepostOptions } from "@/lib/repost/rules";
import type { RepostRuleView, RepostState } from "@/lib/repost/service";
import type { ChatOption } from "@/lib/repost/telegram-account";
import {
  confirmCodeAction,
  confirmPasswordAction,
  deleteRuleAction,
  disconnectAction,
  listChatsAction,
  listTopicsAction,
  saveRuleAction,
  saveKeysAction,
  sendCodeAction,
  toggleRuleAction,
} from "./actions";
import { destLabel, DestTopics, type TopicsState } from "./TopicRoutes";
import { TopicLinks } from "./TopicLinks";
import { RunStatus } from "./RunStatus";
import { needsCheck } from "@/lib/repost/run";

type ToastState = { type: "success" | "error"; message: string } | null;

const field =
  "h-10 w-full rounded-md border border-white/10 bg-white/[0.04] px-3 text-[13.5px] text-white placeholder:text-zinc-500 outline-none transition-colors focus:border-[#3b82f6]/60";
const area =
  "w-full rounded-md border border-white/10 bg-white/[0.04] px-3 py-2.5 text-[13.5px] leading-[1.5] text-white placeholder:text-zinc-500 outline-none transition-colors focus:border-[#3b82f6]/60";
const label = "mb-1.5 block text-[12.5px] font-medium text-zinc-300";
const hint = "mt-1.5 text-[12px] leading-[1.45] text-zinc-500";

/** "há 3 min" só depois de montar (evita diferença entre servidor e navegador) */
function Ago({ iso }: { iso: string | null }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const tick = () => setText(ago(iso));
    tick();
    const t = setInterval(tick, 5_000);
    return () => clearInterval(t);
  }, [iso]);
  return <span suppressHydrationWarning>{text}</span>;
}

function ago(iso: string | null) {
  if (!iso) return "nunca";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 10) return "agora";
  if (s < 60) return `há ${Math.floor(s / 5) * 5} s`;
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Campos de chave/senha: texto mascarado (não é type=password), para o navegador e os gerenciadores
 *  de senha não oferecerem o login do WebGran nem salvarem o valor. */
const noFill = { autoComplete: "off", "data-1p-ignore": "true", "data-lpignore": "true", "data-bwignore": "true", "data-form-type": "other" } as const;

function SecretInput({ id, value, onChange, placeholder, mono }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        name={`${id}-x`}
        type="text"
        {...noFill}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className={`${field} pr-10 ${mono ? "font-mono" : ""}`}
        style={show ? undefined : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Esconder" : "Mostrar"}
        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-zinc-500 hover:text-zinc-300"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

const chip = (on: boolean) =>
  `h-9 rounded-md border px-3.5 text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${
    on ? "border-[#3b82f6]/50 bg-[#3b82f6]/15 text-[#bfdbfe]" : "border-white/10 text-zinc-400 hover:text-white"
  }`;

const linesToList = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

function SectionTitle({ icon, title, desc, right }: { icon: React.ReactNode; title: string; desc?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#3b82f6]/25 bg-[#3b82f6]/10 text-[#60a5fa]">{icon}</span>
        <div>
          <h2 className="text-[15px] font-semibold text-white">{title}</h2>
          {desc && <p className="mt-0.5 text-[12.5px] leading-[1.45] text-zinc-400">{desc}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Chave do app (api_id + api_hash do my.telegram.org)
// ─────────────────────────────────────────────────────────────────────────────
function KeysForm({ onSaved, onCancel, onToast, locked }: { onSaved: () => void; onCancel?: () => void; onToast: (t: ToastState) => void; locked?: boolean }) {
  const [apiId, setApiId] = useState("");
  const [apiHash, setApiHash] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = /^\d{3,10}$/.test(apiId.trim()) && /^[0-9a-fA-F]{32}$/.test(apiHash.trim());

  const save = async () => {
    setBusy(true);
    const res = await saveKeysAction(apiId, apiHash);
    setBusy(false);
    if (!res.ok) return onToast({ type: "error", message: res.error || "Não foi possível salvar a chave." });
    setApiHash("");
    onToast({ type: "success", message: "Chave salva com segurança." });
    onSaved();
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
          <div>
            <label className={label} htmlFor="rp-apiid">api_id</label>
            <input id="rp-apiid" name="rp-apiid-x" type="text" {...noFill} className={field} inputMode="numeric" placeholder="12345678" value={apiId} onChange={(e) => setApiId(e.target.value.replace(/\D/g, ""))} />
          </div>
          <div>
            <label className={label} htmlFor="rp-apihash">api_hash</label>
            <SecretInput id="rp-apihash" mono placeholder="32 letras e números" value={apiHash} onChange={(v) => setApiHash(v.trim())} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} isLoading={busy} disabled={busy || !valid || locked} leftIcon={<KeyRound className="h-4 w-4" />}>
            Salvar chave
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel} disabled={busy}>
              Cancelar
            </Button>
          )}
        </div>
        <p className="flex gap-2 text-[12px] leading-[1.5] text-zinc-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />O api_hash fica guardado criptografado e nunca mais aparece na tela. Não compartilhe com ninguém.
        </p>
      </div>
      <div className="rounded-md border border-white/[0.08] bg-white/[0.02] p-4 text-[12.5px] leading-[1.55] text-zinc-300">
        <p className="mb-2 font-semibold text-white">Como pegar a sua chave</p>
        <ol className="list-decimal space-y-1 pl-4 marker:text-[#60a5fa]">
          <li>
            Abra{" "}
            <a href="https://my.telegram.org" target="_blank" rel="noreferrer" className="text-[#60a5fa] underline-offset-2 hover:underline">
              my.telegram.org
            </a>{" "}
            e entre com o número da conta (o código chega no Telegram).
          </li>
          <li>Clique em <b>API development tools</b>.</li>
          <li>Preencha App title (ex.: Repost) e Short name (ex.: repost123), plataforma Desktop.</li>
          <li>Clique em <b>Create application</b> e copie o <b>App api_id</b> e o <b>App api_hash</b> para cá.</li>
        </ol>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Conta do Telegram
// ─────────────────────────────────────────────────────────────────────────────
function AccountCard({ state, onToast }: { state: RepostState; onToast: (t: ToastState) => void }) {
  const router = useRouter();
  const acc = state.account;
  const hasKeys = state.keys.saved;
  const initialStep = !hasKeys ? "keys" : acc?.status === "code_sent" ? "code" : acc?.status === "password" ? "password" : "phone";
  const [step, setStep] = useState<"keys" | "phone" | "code" | "password">(initialStep);
  const [changingKeys, setChangingKeys] = useState(false);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const connected = acc?.status === "active";

  const go = async (fn: () => Promise<{ ok: boolean; error?: string; needPassword?: boolean }>) => {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    return res;
  };

  const sendCode = async () => {
    const res = await go(() => sendCodeAction(phone));
    if (!res.ok) return onToast({ type: "error", message: res.error || "Não foi possível enviar o código." });
    setStep("code");
    onToast({ type: "success", message: "Código enviado no seu Telegram." });
  };
  const sendConfirm = async () => {
    const res = await go(() => confirmCodeAction(code));
    if (res.needPassword) return setStep("password");
    if (!res.ok) return onToast({ type: "error", message: res.error || "Código errado." });
    onToast({ type: "success", message: "Conta conectada." });
    router.refresh();
  };
  const sendPassword = async () => {
    const res = await go(() => confirmPasswordAction(password));
    if (!res.ok) return onToast({ type: "error", message: res.error || "Senha errada." });
    setPassword("");
    onToast({ type: "success", message: "Conta conectada." });
    router.refresh();
  };

  return (
    <Card padding="lg">
      <SectionTitle
        icon={<Phone className="h-[18px] w-[18px]" />}
        title="Conta do Telegram"
        desc="O repost usa a sua conta pessoal: ela lê o canal de origem (mesmo que não seja seu) e posta nos destinos."
      />

      {hasKeys && step !== "keys" && (
        <div className="mb-4">
          {changingKeys ? (
            <KeysForm
              locked={!state.encKey}
              onToast={onToast}
              onCancel={() => setChangingKeys(false)}
              onSaved={() => {
                setChangingKeys(false);
                router.refresh();
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-zinc-400">
              <KeyRound className="h-3.5 w-3.5 text-[#60a5fa]" />
              {state.keys.own ? (
                <>
                  Chave do app salva <span className="text-zinc-500">· api_id {state.keys.apiId}</span>
                </>
              ) : (
                "Usando a chave da plataforma"
              )}
              <button type="button" onClick={() => setChangingKeys(true)} className="text-[#60a5fa] underline-offset-2 hover:underline">
                {state.keys.own ? "Trocar" : "Usar a minha"}
              </button>
            </div>
          )}
        </div>
      )}

      {connected ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-white/[0.08] bg-white/[0.02] p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-[#3b82f6]/15 text-[15px] font-bold text-[#60a5fa]">
              {(acc?.name || "?").slice(0, 1).toUpperCase()}
            </span>
            <div>
              <p className="text-[14px] font-semibold text-white">{acc?.name || "Conta conectada"}</p>
              <p className="text-[12.5px] text-zinc-400">
                {acc?.username ? `@${acc.username} · ` : ""}
                {acc?.phone}
              </p>
            </div>
            <span className="ml-1 inline-flex items-center gap-1.5 rounded-md border border-[#3b82f6]/30 bg-[#3b82f6]/10 px-2 py-0.5 text-[11.5px] font-semibold text-[#60a5fa]">
              <CheckCircle2 className="h-3.5 w-3.5" /> Conectada
            </span>
          </div>
          <Button variant="ghost" size="sm" leftIcon={<LogOut className="h-4 w-4" />} onClick={() => setConfirmOut(true)}>
            Desconectar
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {(acc?.status === "expired" || acc?.status === "disconnected") && (
            <div className="flex gap-2.5 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-[12.5px] text-amber-200">
              <TriangleAlert className="h-4 w-4 shrink-0" />
              {acc.status === "expired"
                ? "A sessão foi encerrada no Telegram. Conecte de novo para os reposts voltarem a funcionar."
                : "Conta desconectada. Seus reposts continuam salvos, desligados."}
            </div>
          )}

          <ol className="flex flex-wrap gap-2 text-[12px]">
            {(["keys", "phone", "code", "password"] as const).map((s, i) => (
              <li
                key={s}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 ${
                  step === s ? "border-[#3b82f6]/40 bg-[#3b82f6]/10 text-[#93c5fd]" : "border-white/[0.08] text-zinc-500"
                }`}
              >
                <b>{i + 1}</b> {s === "keys" ? "Chave do app" : s === "phone" ? "Número" : s === "code" ? "Código" : "Senha (se tiver)"}
              </li>
            ))}
          </ol>

          {step === "keys" && (
            <KeysForm
              locked={!state.encKey}
              onToast={onToast}
              onSaved={() => {
                setStep("phone");
                router.refresh();
              }}
            />
          )}

          {step === "phone" && (
            <div className="grid gap-3 sm:grid-cols-[minmax(0,320px)_auto] sm:items-end">
              <div>
                <label className={label} htmlFor="rp-phone">Número do Telegram</label>
                <input id="rp-phone" className={field} inputMode="tel" placeholder="+55 11 99999-9999" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <Button onClick={sendCode} isLoading={busy} disabled={busy || phone.replace(/\D/g, "").length < 10} leftIcon={<Send className="h-4 w-4" />}>
                Enviar código
              </Button>
            </div>
          )}

          {step === "code" && (
            <div className="grid gap-3 sm:grid-cols-[minmax(0,320px)_auto_auto] sm:items-end">
              <div>
                <label className={label} htmlFor="rp-code">Código que chegou no Telegram</label>
                <input id="rp-code" className={field} inputMode="numeric" autoComplete="one-time-code" placeholder="12345" value={code} onChange={(e) => setCode(e.target.value)} />
              </div>
              <Button onClick={sendConfirm} isLoading={busy} disabled={busy || code.replace(/\D/g, "").length < 5}>
                Confirmar
              </Button>
              <Button variant="ghost" onClick={() => setStep("phone")} disabled={busy}>
                Trocar número
              </Button>
            </div>
          )}

          {step === "password" && (
            <div className="grid gap-3 sm:grid-cols-[minmax(0,320px)_auto] sm:items-end">
              <div>
                <label className={label} htmlFor="rp-pass">Senha de duas etapas</label>
                <SecretInput id="rp-pass" value={password} onChange={setPassword} />
              </div>
              <Button onClick={sendPassword} isLoading={busy} disabled={busy || !password} leftIcon={<KeyRound className="h-4 w-4" />}>
                Entrar
              </Button>
            </div>
          )}

          <p className="flex gap-2 text-[12px] leading-[1.5] text-zinc-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            O acesso fica guardado criptografado e você pode desconectar quando quiser (também em Telegram → Configurações → Dispositivos). Prefira uma conta
            secundária: o Telegram pode limitar contas que repostam muito.
          </p>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmOut}
        onClose={() => setConfirmOut(false)}
        onConfirm={async () => {
          const res = await disconnectAction();
          setConfirmOut(false);
          if (!res.ok) return onToast({ type: "error", message: res.error || "Não foi possível desconectar." });
          setStep("phone");
          onToast({ type: "success", message: "Conta desconectada. Os reposts ficaram salvos, desligados." });
          router.refresh();
        }}
        title="Desconectar a conta?"
        description="O repost para na hora e todos os reposts são desligados (ficam salvos). A sessão também é encerrada no Telegram."
        confirmLabel="Desconectar"
        variant="danger"
      />
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Escolha de canais
// ─────────────────────────────────────────────────────────────────────────────
function ChatPicker({
  chats,
  mode,
  selected,
  onChange,
  exclude,
}: {
  chats: ChatOption[];
  mode: "one" | "many";
  selected: RepostChat[];
  onChange: (v: RepostChat[]) => void;
  exclude?: string;
}) {
  const [q, setQ] = useState("");
  const ids = new Set(selected.map((s) => s.id));
  const list = chats
    .filter((c) => (mode === "many" ? c.canPost : true) && c.id !== exclude)
    .filter((c) => !q || c.title.toLowerCase().includes(q.toLowerCase()) || (c.username || "").toLowerCase().includes(q.toLowerCase().replace(/^@/, "")));
  const hidden = mode === "many" ? chats.filter((c) => !c.canPost).length : 0;

  const toggle = (c: ChatOption) => {
    const plain: RepostChat = { id: c.id, accessHash: c.accessHash, kind: c.kind, title: c.title, username: c.username, ...(c.forum ? { forum: true } : {}) };
    if (mode === "one") return onChange([plain]);
    onChange(ids.has(c.id) ? selected.filter((s) => s.id !== c.id) : [...selected, plain]);
  };

  return (
    <div className="rounded-md border border-white/10 bg-black/20">
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-3">
        <Search className="h-4 w-4 text-zinc-500" />
        <input className="h-10 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 outline-none" placeholder="Buscar canal ou grupo" value={q} onChange={(e) => setQ(e.target.value)} />
        {mode === "many" && <span className="text-[12px] text-zinc-400">{ids.size} escolhido{ids.size === 1 ? "" : "s"}</span>}
      </div>
      <ul className="max-h-[260px] overflow-y-auto p-1.5">
        {list.length === 0 && <li className="px-3 py-6 text-center text-[12.5px] text-zinc-500">Nada encontrado.</li>}
        {list.map((c) => {
          const on = ids.has(c.id);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => toggle(c)}
                className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors ${on ? "bg-[#3b82f6]/12" : "hover:bg-white/[0.04]"}`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center border ${mode === "one" ? "rounded-full" : "rounded-[4px]"} ${
                    on ? "border-[#3b82f6] bg-[#3b82f6]" : "border-white/25"
                  }`}
                >
                  {on && <span className={`${mode === "one" ? "h-1.5 w-1.5 rounded-full" : "h-2 w-2 rounded-[2px]"} bg-white`} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] text-white">{c.title}</span>
                  <span className="block truncate text-[11.5px] text-zinc-500">
                    {c.type}
                    {c.forum ? " com tópicos" : ""}
                    {c.username ? ` · @${c.username}` : ""}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && <p className="border-t border-white/[0.06] px-3 py-2 text-[11.5px] text-zinc-500">{hidden} canais escondidos: a conta não pode postar neles.</p>}
    </div>
  );
}

/** Número com limite: deixa digitar à vontade e ajusta ao sair do campo */
function NumberField({ id, min, max, value, onChange }: { id: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const n = Math.min(max, Math.max(min, Math.round(Number(text)) || min));
    setText(String(n));
    onChange(n);
  };
  return <input id={id} type="number" inputMode="numeric" min={min} max={max} className={`${field} max-w-[96px]`} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} />;
}

// ─────────────────────────────────────────────────────────────────────────────
// Editor de regra
// ─────────────────────────────────────────────────────────────────────────────
type Draft = { id?: string; name: string; source: RepostChat[]; dests: RepostChat[]; options: RepostOptions; active: boolean };

function RuleEditor({
  initial,
  chats,
  loadingChats,
  onReloadChats,
  onClose,
  onToast,
}: {
  initial: Draft;
  chats: ChatOption[] | null;
  loadingChats: boolean;
  onReloadChats: () => void;
  onClose: () => void;
  onToast: (t: ToastState) => void;
}) {
  const router = useRouter();
  // Escolhendo tópicos, os destinos são os grupos; o tópico que recebe fica em cada linha
  const groupsOf = (dests: RepostChat[]) => [...new Map(dests.map((x) => [x.id, { ...x, topic: null }])).values()];
  const [d, setD] = useState<Draft>(() => (initial.options.topics.length ? { ...initial, dests: groupsOf(initial.dests) } : initial));
  const [excl, setExcl] = useState(initial.options.excludeTerms.join("\n"));
  const [rmLines, setRmLines] = useState(initial.options.removeLines.join("\n"));
  const [salesTerms, setSalesTerms] = useState(initial.options.salesTerms.join("\n"));
  const [sample, setSample] = useState("");
  const [saving, setSaving] = useState(false);
  const o = d.options;
  const setO = (patch: Partial<RepostOptions>) => setD((p) => ({ ...p, options: { ...p.options, ...patch } }));
  const fullOptions = useMemo<RepostOptions>(() => ({ ...o, excludeTerms: linesToList(excl), removeLines: linesToList(rmLines), salesTerms: linesToList(salesTerms) }), [o, excl, rmLines, salesTerms]);

  // Supergrupos com tópicos (a origem e os destinos): busca a lista de cada um uma vez
  const [topicsOf, setTopicsOf] = useState<Record<string, TopicsState>>({});
  const asked = useRef(new Set<string>());
  // A lista atual do Telegram manda; antes de ela chegar, vale o que está salvo no repost
  const withForum = (c: RepostChat): RepostChat => {
    const now = chats?.find((x) => x.id === c.id);
    return now ? { ...c, accessHash: now.accessHash, forum: !!now.forum } : c;
  };
  const source = d.source[0] ? withForum(d.source[0]) : null;
  const forumDests = [...new Map(d.dests.map((x) => [x.id, withForum(x)])).values()].filter((x) => x.forum);
  const [byTopic, setByTopic] = useState(initial.options.topics.length > 0);
  const useTopics = byTopic && !!source?.forum;
  const chooseTopics = (on: boolean) => {
    setByTopic(on);
    if (on) setD((p) => ({ ...p, dests: groupsOf(p.dests) }));
  };
  const loadTopics = useCallback(async (chat: RepostChat) => {
    const res = await listTopicsAction(chat).catch(() => ({ ok: false, error: "Sem conexão.", topics: undefined }));
    setTopicsOf((all) => ({ ...all, [chat.id]: res.ok && res.topics ? res.topics : { error: res.error || "Não foi possível buscar os tópicos." } }));
  }, []);
  const needed = [...(useTopics && source ? [source] : []), ...forumDests];
  useEffect(() => {
    for (const c of needed) {
      if (asked.current.has(c.id)) continue;
      asked.current.add(c.id);
      void loadTopics(c);
    }
  });
  const retryTopics = (c: RepostChat) => {
    setTopicsOf((all) => ({ ...all, [c.id]: undefined }));
    void loadTopics(c);
  };

  // Nome do tópico de destino: o atual no Telegram ou, se ele sumiu, o que estava salvo
  const savedTitle = (key: string) => initial.dests.find((x) => destKey(x) === key)?.topic?.title;
  const destTitle = (chatId: string, topicId: number) => {
    const list = topicsOf[chatId];
    return (Array.isArray(list) ? list.find((t) => t.id === topicId)?.title : undefined) ?? savedTitle(`${chatId}:${topicId}`);
  };

  const test = useMemo(() => (sample.trim() ? previewRules(fullOptions, sample) : null), [fullOptions, sample]);

  const save = async () => {
    if (!d.source[0]) return onToast({ type: "error", message: "Escolha o canal de origem." });
    if (!d.dests.length) return onToast({ type: "error", message: "Escolha pelo menos um destino." });
    const topics = useTopics ? o.topics : [];
    let dests = d.dests.map(withForum);
    if (useTopics) {
      if (!topics.length) return onToast({ type: "error", message: "Escolha para onde vai pelo menos um tópico, ou volte para o grupo todo." });
      const idle = dests.find((g) => !topics.some((t) => t.dests?.some((k) => k === g.id || k.startsWith(`${g.id}:`))));
      if (idle) return onToast({ type: "error", message: `Nenhum tópico vai para "${idle.title}". Escolha um ou tire dos destinos.` });
      dests = linkedDests(topics, dests, destTitle);
      if (dests.length > 100) return onToast({ type: "error", message: "São no máximo 100 destinos por repost." });
      const problem = topicsError({ ...fullOptions, topics }, dests);
      if (problem) return onToast({ type: "error", message: problem });
    } else if (!o.photos && !o.videos && !o.documents && !o.text) return onToast({ type: "error", message: "Marque pelo menos um tipo de post." });
    setSaving(true);
    const res = await saveRuleAction({ id: d.id, name: d.name, source: source!, dests, options: { ...fullOptions, topics, linked: useTopics }, active: d.active });
    setSaving(false);
    if (!res.ok) return onToast({ type: "error", message: res.error || "Não foi possível salvar." });
    onToast({ type: "success", message: d.active ? (needsCheck(normalizeOptions(fullOptions)) ? "Repost iniciado. Verificando o que já foi enviado." : "Repost salvo e ligado.") : "Repost salvo." });
    onClose();
    router.refresh();
  };

  const types: { key: keyof RepostOptions; label: string }[] = [
    { key: "photos", label: "Fotos" },
    { key: "videos", label: "Vídeos" },
    { key: "documents", label: "Arquivos" },
    { key: "text", label: "Só texto" },
  ];

  return (
    <Card padding="lg" className="space-y-7 ring-1 ring-[#3b82f6]/30">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold text-white">{d.id ? "Editar repost" : "Novo repost"}</h2>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="max-w-[420px]">
        <label className={label} htmlFor="rp-name">Nome do repost</label>
        <input id="rp-name" className={field} placeholder="Ex.: Canal da mentora → meus canais" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
      </div>

      {/* Rota */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14px] font-semibold text-white">Rota</h3>
          <Button variant="ghost" size="sm" onClick={onReloadChats} disabled={loadingChats} leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loadingChats ? "animate-spin" : ""}`} />}>
            Atualizar lista
          </Button>
        </div>
        {!chats ? (
          <div className="flex items-center gap-2 rounded-md border border-white/[0.08] p-5 text-[13px] text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Buscando os canais e grupos da sua conta…
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-start">
            <div>
              <p className={label}>De onde pegar (origem)</p>
              <ChatPicker chats={chats} mode="one" selected={d.source} onChange={(v) => {
                // outro grupo tem outros tópicos: a escolha recomeça
                const same = v[0]?.id === d.source[0]?.id;
                if (!same) setByTopic(!!v[0]?.forum);
                setD({ ...d, source: v, dests: (same ? d.dests : groupsOf(d.dests)).filter((x) => x.id !== v[0]?.id), options: same ? o : { ...o, topics: [] } });
              }} />
              <p className={hint}>Qualquer canal ou grupo que a conta segue.</p>
            </div>
            <ArrowRight className="mx-auto hidden h-5 w-5 text-[#60a5fa] lg:mt-24 lg:block" />
            <div>
              <p className={label}>Para onde enviar (destinos)</p>
              <ChatPicker chats={chats} mode="many" selected={d.dests} onChange={(v) => {
                // tirou um grupo: as ligações dele saem junto
                const gone = useTopics ? d.dests.filter((x) => !v.some((y) => y.id === x.id)) : [];
                const topics = gone.reduce((acc, g) => acc.reduce((all, t) => setTopicLink(all, t, g.id, null), acc), o.topics);
                setD({ ...d, dests: v, options: gone.length ? { ...o, topics } : o });
              }} exclude={d.source[0]?.id} />
              <p className={hint}>Quantos quiser. A conta precisa poder postar neles.</p>
            </div>
          </div>
        )}
        {!useTopics && forumDests.length > 0 && (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {forumDests.map((c) => (
              <DestTopics
                key={c.id}
                chat={c}
                topics={topicsOf[c.id]}
                selected={d.dests.filter((x) => x.id === c.id)}
                onChange={(v) => setD({ ...d, dests: [...d.dests.filter((x) => x.id !== c.id), ...v] })}
                onRetry={() => retryTopics(c)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Supergrupo com tópicos: cada um vai para onde o vendedor escolher */}
      {source?.forum && (
        <section>
          <h3 className="mb-3 text-[14px] font-semibold text-white">Tópicos de {source.title}</h3>
          <div className="mb-3 flex flex-wrap gap-2">
            <button type="button" aria-pressed={byTopic} onClick={() => chooseTopics(true)} className={chip(byTopic)}>Escolher tópicos</button>
            <button type="button" aria-pressed={!byTopic} onClick={() => chooseTopics(false)} className={chip(!byTopic)}>Grupo todo</button>
          </div>
          {byTopic &&
            (d.dests.length > 0 ? (
              <>
                <p className="mb-3 text-[12.5px] text-zinc-400">Em cada tópico, escolha para onde ele vai. O que ficar sem destino não é enviado.</p>
                <TopicLinks source={source} groups={d.dests.map(withForum)} topicsOf={topicsOf} value={o.topics} onChange={(topics) => setO({ topics })} savedTitle={savedTitle} onRetry={retryTopics} />
                {d.id && <p className={hint}>{needsCheck(o) ? "Se mudar as escolhas, ele verifica tudo de novo antes de enviar." : "Tópico escolhido depois só pega os posts novos dele."}</p>}
              </>
            ) : (
              <p className="rounded-md border border-dashed border-white/10 p-5 text-[13px] text-zinc-400">Escolha o grupo de destino acima para ver os tópicos dele aqui.</p>
            ))}
        </section>
      )}

      {/* Tipos: com tópicos escolhidos, cada tópico tem os seus */}
      <section hidden={useTopics}>
        <h3 className="mb-3 text-[14px] font-semibold text-white">O que repostar</h3>
        <div className="flex flex-wrap gap-2">
          {types.map((t) => {
            const on = Boolean(o[t.key]);
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setO({ [t.key]: !on } as Partial<RepostOptions>)}
                className={`h-9 rounded-md border px-3.5 text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${
                  on ? "border-[#3b82f6]/50 bg-[#3b82f6]/15 text-[#bfdbfe]" : "border-white/10 text-zinc-400 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <p className={hint}>Álbuns (várias fotos ou vídeos juntos) saem agrupados. Nunca aparece &quot;encaminhado de&quot;.</p>
      </section>

      {/* Por onde começar */}
      <section>
        <h3 className="mb-3 text-[14px] font-semibold text-white">Por onde começar</h3>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["resume", "Continuar de onde parou"],
              ["new", "Só os posts novos"],
              ["last", "Últimas mídias"],
              ["all", "Todo o histórico"],
            ] as const
          ).map(([m, l]) => (
            <button key={m} type="button" onClick={() => setO({ historyMode: m })} className={chip(o.historyMode === m)}>
              {l}
            </button>
          ))}
        </div>
        {o.historyMode === "resume" && <p className={hint}>Ao iniciar, ele compara {useTopics ? "cada tópico" : "a origem"} com o destino, acha o último post que já está lá, envia o que vem depois e segue com os posts novos. Vale também para o que você encaminhou por fora do WebGran.</p>}
        {o.historyMode === "new" && <p className={hint}>Os posts que já existem na origem não são enviados. Para trazer os antigos sem repetir, use Continuar de onde parou.</p>}
        {o.historyMode === "last" && (
          <div className="mt-4 max-w-[420px]">
            <label className={label} htmlFor="rp-hcount">Quantas mídias antigas trazer</label>
            <input
              id="rp-hcount"
              type="number"
              min={1}
              className={`${field} max-w-[140px]`}
              value={o.historyCount}
              onChange={(e) => setO({ historyCount: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
            />
            <p className={hint}>Pega as últimas {o.historyCount} mídias da origem, da mais antiga para a mais nova, e depois segue ao vivo.</p>
          </div>
        )}
        {o.historyMode === "all" && (
          <div className="mt-4 max-w-[420px]">
            <label className={label} htmlFor="rp-skip">Pular as primeiras mídias</label>
            <input
              id="rp-skip"
              type="number"
              min={0}
              className={`${field} max-w-[140px]`}
              value={o.skipFirst}
              onChange={(e) => setO({ skipFirst: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
            />
            <p className={hint}>
              Envia o histórico desde o primeiro post, pulando as {o.skipFirst || 0} mídias mais antigas. Só vale para o começo; depois segue ao vivo.
            </p>
          </div>
        )}
        {o.historyMode === "new" && <p className={hint}>Não traz nada antigo: começa pelo próximo post da origem.</p>}
        {d.id && <p className={`${hint} text-amber-300/80`}>Mudar isso num repost que já está rodando faz ele recomeçar pela nova escolha.</p>}
      </section>

      {/* Posts de venda */}
      <section className="grid gap-4 xl:grid-cols-2">
        <div>
          <h3 className="mb-1 text-[14px] font-semibold text-white">Posts de venda da origem</h3>
          <p className="mb-3 text-[12.5px] text-zinc-400">Posts com Pix, preço, &quot;compre&quot;… (os anúncios do dono do canal).</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["block", "Bloquear"],
                ["strip", "Só a mídia, sem a legenda"],
                ["forward", "Encaminhar normal"],
              ] as const
            ).map(([m, l]) => (
              <button key={m} type="button" onClick={() => setO({ salesMode: m })} className={chip(o.salesMode === m)}>
                {l}
              </button>
            ))}
          </div>
          <p className={hint}>
            {o.salesMode === "block"
              ? "O post inteiro é ignorado."
              : o.salesMode === "strip"
                ? "Fotos e vídeos saem sem o texto de venda (posts só de texto são ignorados)."
                : "Saem como estão, com as trocas abaixo aplicadas."}
          </p>
        </div>
        {o.salesMode !== "forward" && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className={label.replace("mb-1.5 ", "")} htmlFor="rp-sales">
                É post de venda se tiver
              </label>
              <button type="button" onClick={() => setSalesTerms(DEFAULT_SALES_TERMS.join("\n"))} className="text-[12px] text-[#60a5fa] hover:underline">
                Restaurar padrão
              </button>
            </div>
            <textarea id="rp-sales" rows={4} className={area} value={salesTerms} onChange={(e) => setSalesTerms(e.target.value)} />
            <p className={hint}>Um por linha. Basta 1 para contar como venda (maiúscula ou minúscula tanto faz).</p>
          </div>
        )}
      </section>

      {/* Filtro e trocas */}
      <section className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-5">
          <h3 className="text-[14px] font-semibold text-white">Filtro e trocas na legenda</h3>
          <div>
            <label className={label} htmlFor="rp-excl">Pular posts que contenham</label>
            <textarea id="rp-excl" rows={3} className={area} placeholder={"PIX\nCOMPRE NO"} value={excl} onChange={(e) => setExcl(e.target.value)} />
            <div className="mt-2 flex items-center gap-2 text-[12.5px] text-zinc-400">
              {(["any", "all"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setO({ excludeMode: m })}
                  className={`h-7 rounded-md border px-2.5 transition-colors ${o.excludeMode === m ? "border-[#3b82f6]/50 bg-[#3b82f6]/15 text-[#bfdbfe]" : "border-white/10 hover:text-white"}`}
                >
                  {m === "any" ? "Basta 1 termo" : "Precisa ter todos"}
                </button>
              ))}
              <span>· um por linha</span>
            </div>
          </div>

          <div>
            <p className={label}>Trocar textos</p>
            <div className="space-y-2">
              {o.replacements.map((r, i) => (
                <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-2">
                  <input
                    className={field}
                    placeholder="De (ex.: chave Pix dela)"
                    value={r.from}
                    onChange={(e) => setO({ replacements: o.replacements.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)) })}
                  />
                  <ArrowRight className="h-4 w-4 text-zinc-500" />
                  <input
                    className={field}
                    placeholder="Para (a sua)"
                    value={r.to}
                    onChange={(e) => setO({ replacements: o.replacements.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)) })}
                  />
                  <button
                    type="button"
                    aria-label="Remover troca"
                    onClick={() => setO({ replacements: o.replacements.filter((_, j) => j !== i) })}
                    className="rounded-md p-2 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <Button variant="outline" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setO({ replacements: [...o.replacements, { from: "", to: "" }] })}>
                Adicionar troca
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="rp-links">Todo link vira</label>
              <input id="rp-links" className={field} placeholder="https://t.me/seucanal" value={o.allLinksTo} onChange={(e) => setO({ allLinksTo: e.target.value })} />
            </div>
            <div>
              <label className={label} htmlFor="rp-at">Todo @ vira</label>
              <input id="rp-at" className={field} placeholder="@seucanal" value={o.allMentionsTo} onChange={(e) => setO({ allMentionsTo: e.target.value })} />
            </div>
          </div>
          <p className={`${hint} -mt-3`}>Vazio = não mexe. Vale também para links escondidos no texto.</p>

          <div>
            <label className={label} htmlFor="rp-rm">Apagar linhas que tenham</label>
            <textarea id="rp-rm" rows={2} className={area} placeholder={"suporte\nwhatsapp"} value={rmLines} onChange={(e) => setRmLines(e.target.value)} />
          </div>

          <div>
            <p className={label}>Mensagem padrão</p>
            <div className="mb-2 flex flex-wrap gap-2">
              {(
                [
                  ["off", "Desligada"],
                  ["append", "No fim"],
                  ["prepend", "No início"],
                  ["replace", "Trocar a legenda toda"],
                ] as const
              ).map(([m, l]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setO({ footerMode: m })}
                  className={`h-8 rounded-md border px-3 text-[12.5px] transition-colors ${o.footerMode === m ? "border-[#3b82f6]/50 bg-[#3b82f6]/15 text-[#bfdbfe]" : "border-white/10 text-zinc-400 hover:text-white"}`}
                >
                  {l}
                </button>
              ))}
            </div>
            {o.footerMode !== "off" && (
              <textarea rows={3} className={area} placeholder="🔥 Entre no meu VIP: t.me/seubot" value={o.footerText} onChange={(e) => setO({ footerText: e.target.value })} />
            )}
          </div>
        </div>

        {/* Testar */}
        <div className="flex flex-col rounded-md border border-white/[0.08] bg-white/[0.02] p-4">
          <div className="mb-3 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-[#60a5fa]" />
            <h3 className="text-[14px] font-semibold text-white">Testar legenda</h3>
          </div>
          <label className={label} htmlFor="rp-sample">Cole uma legenda da origem</label>
          <textarea id="rp-sample" rows={6} className={area} placeholder="Cole aqui um texto de post do canal de origem…" value={sample} onChange={(e) => setSample(e.target.value)} />
          <p className={`${label} mt-4`}>Como sai nos destinos</p>
          <div className="min-h-[120px] flex-1 rounded-md border border-white/[0.06] bg-black/30 p-3 text-[13.5px] leading-[1.5]">
            {!test ? (
              <span className="text-zinc-500">A prévia aparece aqui.</span>
            ) : test.skipped ? (
              <span className="flex items-center gap-2 text-amber-300">
                <SkipForward className="h-4 w-4" /> Este post seria ignorado: {test.skipped}.
              </span>
            ) : (
              <p className="whitespace-pre-wrap break-words text-white">{test.result || <span className="text-zinc-500">(sem legenda)</span>}</p>
            )}
          </div>
        </div>
      </section>

      {/* Repetidos */}
      <section>
        {o.historyMode === "resume" ? (
          <p className="text-[13px] text-zinc-300">Nada sai repetido: ele confere o destino antes de cada envio.</p>
        ) : (
          <Switch
            checked={o.checkDest}
            onChange={(v) => setO({ checkDest: v })}
            label="Não repetir o que já está no destino"
            description={o.historyMode === "new" ? "Confere os últimos posts do destino antes de cada envio." : "Compara tudo antes de começar a enviar."}
          />
        )}
      </section>

      {/* Lote e pausa */}
      <section>
        <h3 className="mb-3 text-[14px] font-semibold text-white">Pausa automática</h3>
        <div className="grid max-w-[520px] gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="rp-batch">Pausar a cada</label>
            <div className="flex items-center gap-2 text-[13px] text-zinc-300">
              <NumberField id="rp-batch" min={10} max={MAX_BATCH} value={o.batchSize} onChange={(batchSize) => setO({ batchSize })} />
              mensagens
            </div>
            <p className={hint}>No máximo {MAX_BATCH}.</p>
          </div>
          <div>
            <label className={label} htmlFor="rp-pause">Tempo de pausa</label>
            <div className="flex items-center gap-2 text-[13px] text-zinc-300">
              <NumberField id="rp-pause" min={MIN_PAUSE} max={1440} value={o.pauseMin} onChange={(pauseMin) => setO({ pauseMin })} />
              minutos
            </div>
            <p className={hint}>No mínimo {MIN_PAUSE}.</p>
          </div>
        </div>
        <p className={hint}>Depois da pausa ele volta sozinho. Cada foto ou vídeo conta uma vez por destino, e a conta soma todos os reposts.</p>
      </section>

      {/* Ritmo */}
      <section className="max-w-[420px]">
        <label className={label} htmlFor="rp-delay">Intervalo entre um destino e outro</label>
        <div className="flex items-center gap-2 text-[13px] text-zinc-300">
          <input
            id="rp-delay"
            type="number"
            min={1}
            max={30}
            className={`${field} max-w-[96px]`}
            value={o.delaySec}
            onChange={(e) => setO({ delaySec: Math.min(30, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
          />
          segundos
        </div>
        <p className={hint}>Um respiro entre os envios evita o limite do Telegram. Com muitos destinos, use 2 a 5 s.</p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-5">
        <Switch checked={d.active} onChange={(v) => setD({ ...d, active: v })} label="Iniciar ao salvar" description={o.historyMode === "new" ? "Começa pelos próximos posts da origem." : needsCheck(fullOptions) ? "Verifica o que já está no destino, envia o que falta e segue com os posts novos." : "Começa trazendo as mídias antigas escolhidas."} />
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} isLoading={saving} disabled={saving} leftIcon={<CheckCircle2 className="h-4 w-4" />}>
            {d.active ? "Salvar e iniciar" : "Salvar repost"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Regra salva
// ─────────────────────────────────────────────────────────────────────────────
function RuleRow({ rule, canRun, onEdit, onToast }: { rule: RepostRuleView; canRun: boolean; onEdit: () => void; onToast: (t: ToastState) => void }) {
  const router = useRouter();
  const [active, setActive] = useState(rule.active);
  const [confirmDel, setConfirmDel] = useState(false);

  const toggle = async (v: boolean) => {
    if (v && !canRun) return onToast({ type: "error", message: "Conecte a conta do Telegram primeiro." });
    setActive(v);
    const res = await toggleRuleAction(rule.id, v);
    if (!res.ok) {
      setActive(!v);
      return onToast({ type: "error", message: res.error || "Não foi possível mudar." });
    }
    router.refresh();
  };

  return (
    <div className={`rounded-md border p-4 transition-colors ${active ? "border-[#3b82f6]/25 bg-[#3b82f6]/[0.04]" : "border-white/[0.08] bg-white/[0.02]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {active && (
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#3b82f6] opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#3b82f6]" />
              </span>
            )}
            <p className="truncate text-[14.5px] font-semibold text-white">{rule.name}</p>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-zinc-400">
            <span className="text-zinc-200">{rule.source.title}{rule.options.topics.length > 0 && ` (${rule.options.topics.length === 1 ? rule.options.topics[0].title : `${rule.options.topics.length} tópicos`})`}</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#60a5fa]" />
            {rule.dests.length === 1 ? destLabel(rule.dests[0]) : `${rule.dests.length} destinos`}
          </p>
          {rule.options.linked && (
            <ul className="mt-2 space-y-1 text-[12.5px] text-zinc-400">
              {rule.options.topics.slice(0, 5).map((t) => {
                const to = rule.dests.filter((x) => t.dests?.includes(destKey(x)));
                return (
                  <li key={t.id} className="truncate">
                    {t.title} <span className="text-[#60a5fa]">→</span> {to.length > 2 ? `${to.length} destinos` : to.map(destLabel).join(", ")}
                  </li>
                );
              })}
              {rule.options.topics.length > 5 && <li>e mais {rule.options.topics.length - 5}</li>}
            </ul>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Switch checked={active} onChange={toggle} />
          <button type="button" aria-label="Editar repost" onClick={onEdit} className="rounded-md p-2 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white">
            <Pencil className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Apagar repost" onClick={() => setConfirmDel(true)} className="rounded-md p-2 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-red-300">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <RunStatus rule={rule} active={active} canRun={canRun} onToast={onToast} />

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-zinc-400">
        <span>
          <b className="text-white">{rule.sentCount}</b> repostados
        </span>
        <span>
          <b className="text-white">{rule.skippedCount}</b> pulados
        </span>
        {rule.errorCount > 0 && (
          <span>
            <b className="text-red-300">{rule.errorCount}</b> com erro
          </span>
        )}
        <span>Último: <Ago iso={rule.lastRunAt} /></span>
      </div>
      {rule.lastError && (
        <p className="mt-2 flex gap-2 rounded-md border border-amber-500/25 bg-amber-500/[0.07] px-2.5 py-1.5 text-[12px] text-amber-200">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {rule.lastError}
        </p>
      )}

      <ConfirmDialog
        isOpen={confirmDel}
        onClose={() => setConfirmDel(false)}
        onConfirm={async () => {
          const res = await deleteRuleAction(rule.id);
          setConfirmDel(false);
          if (!res.ok) return onToast({ type: "error", message: res.error || "Não foi possível apagar." });
          router.refresh();
        }}
        title="Apagar este repost?"
        description={`"${rule.name}" para de repostar e o histórico dela é apagado. Os posts que já saíram continuam nos destinos.`}
        confirmLabel="Apagar"
        variant="danger"
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Página
// ─────────────────────────────────────────────────────────────────────────────
const LIVE_MS = 3_000;
/** Sem nada saindo há mais de 1 minuto, consulta menos: cada consulta é uma requisição paga na Vercel */
const LIVE_IDLE_MS = 15_000;

/** O que muda na tela enquanto o motor trabalha (andamento, enviados, erros) */
const activityOf = (s: RepostState) =>
  JSON.stringify([s.logs[0]?.id, s.rules.map((r) => [r.id, r.sentCount, r.skippedCount, r.errorCount, r.run])]);

/** Estado da página, atualizado ao vivo enquanto a aba está aberta e há repost ligado */
function useLive(page: RepostState): { state: RepostState; live: boolean } {
  const [last, setLast] = useState<{ page: RepostState; state: RepostState } | null>(null);
  const [failed, setFailed] = useState(false);
  // depois de salvar ou ligar, a página traz um estado novo: o que foi lido antes dele não vale mais
  const state = last?.page === page ? last.state : page;
  const on = state.rules.some((r) => r.active);
  useEffect(() => {
    if (!on) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let seen = activityOf(page);
    let changedAt = Date.now();
    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/seller/repost/live", { cache: "no-store", signal: ctrl.signal });
          if (!res.ok) throw new Error(String(res.status));
          const next = (await res.json()) as RepostState;
          if (ctrl.signal.aborted) return;
          // leitura do banco falhou: fica com o que já está na tela
          if (next.ready) setLast({ page, state: next });
          const now = activityOf(next);
          if (now !== seen) {
            seen = now;
            changedAt = Date.now();
          }
          setFailed(false);
        } catch {
          if (ctrl.signal.aborted) return;
          setFailed(true);
        }
      }
      timer = setTimeout(tick, Date.now() - changedAt < 60_000 ? LIVE_MS : LIVE_IDLE_MS);
    };
    // voltou para a aba: atualiza na hora
    const onShow = () => {
      if (document.visibilityState !== "visible" || !timer) return;
      clearTimeout(timer);
      timer = setTimeout(tick, 0);
    };
    timer = setTimeout(tick, LIVE_MS);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [on, page]);
  return { state, live: on && !failed };
}

export default function RepostClient({ state: page, initialChats = null }: { state: RepostState; initialChats?: ChatOption[] | null }) {
  const { state, live } = useLive(page);
  const [toast, setToast] = useState<ToastState>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [chats, setChats] = useState<ChatOption[] | null>(initialChats);
  const [loadingChats, setLoadingChats] = useState(false);
  const connected = state.account?.status === "active";
  const ruleNames = new Map(state.rules.map((r) => [r.id, r.name]));
  const activeCount = state.rules.filter((r) => r.active).length;

  const loadChats = async () => {
    setLoadingChats(true);
    const res = await listChatsAction();
    setLoadingChats(false);
    if (!res.ok) return setToast({ type: "error", message: res.error || "Não foi possível buscar seus canais." });
    setChats(res.chats || []);
  };

  const open = (rule?: RepostRuleView) => {
    if (!connected) return setToast({ type: "error", message: "Conecte a conta do Telegram primeiro." });
    setEditing(
      rule
        ? { id: rule.id, name: rule.name, source: [rule.source], dests: rule.dests, options: rule.options, active: rule.active }
        : { name: "", source: [], dests: [], options: { ...DEFAULT_OPTIONS, historyMode: "resume" }, active: true },
    );
    if (!chats && !loadingChats) void loadChats();
    requestAnimationFrame(() => document.getElementById("rp-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="w-full space-y-6 pb-28">
      <SellerPageHeader
        title="Repost"
        subtitle="Pega cada post novo de um canal e reposta na hora nos seus canais e grupos, 24 horas por dia, sem aparecer “encaminhado de”."
        badge={
          <span className="inline-flex items-center rounded-md border border-[#3b82f6]/30 bg-[#3b82f6]/10 px-2 py-0.5 text-[11px] font-semibold text-[#60a5fa]">
            Automações · em teste
          </span>
        }
        actions={
          <Button onClick={() => open()} disabled={!state.ready} leftIcon={<Plus className="h-4 w-4" />}>
            Novo repost
          </Button>
        }
      />

      {!state.ready && (
        <div className="flex gap-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-4 text-[13px] text-amber-200">
          <Info className="h-5 w-5 shrink-0" />
          <span>
            Falta rodar as migrações <b>0053_repost.sql</b> e <b>0054_repost_api_keys.sql</b> no banco para usar o Repost.
          </span>
        </div>
      )}

      {state.ready && !state.encKey && (
        <div className="flex gap-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-4 text-[13px] text-amber-200">
          <TriangleAlert className="h-5 w-5 shrink-0" />
          <span>
            Falta a variável <b>REPOST_ENCRYPTION_KEY</b> na Vercel (e o Redeploy). Sem ela a chave e a conta não são salvas. Use o mesmo valor no Railway.
          </span>
        </div>
      )}

      {/* Status do motor */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-md border border-white/[0.08] bg-white/[0.02] p-4">
          <span className={`flex h-9 w-9 items-center justify-center rounded-md ${state.worker.online ? "bg-[#3b82f6]/15 text-[#60a5fa]" : "bg-white/[0.05] text-zinc-500"}`}>
            <Radio className="h-[18px] w-[18px]" />
          </span>
          <div>
            <p className="text-[13.5px] font-semibold text-white">{state.worker.online ? "Motor ligado" : "Motor desligado"}</p>
            <p className="text-[12px] text-zinc-400">{state.worker.online ? "Escutando as origens ao vivo" : state.worker.seenAt ? <>Visto <Ago iso={state.worker.seenAt} /></> : "Ainda não foi iniciado"}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-md border border-white/[0.08] bg-white/[0.02] p-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#3b82f6]/15 text-[#60a5fa]">
            <Link2 className="h-[18px] w-[18px]" />
          </span>
          <div>
            <p className="text-[13.5px] font-semibold text-white">
              {activeCount} {activeCount === 1 ? "repost ligado" : "reposts ligados"}
            </p>
            <p className="text-[12px] text-zinc-400">de {state.rules.length} criadas</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-md border border-white/[0.08] bg-white/[0.02] p-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#3b82f6]/15 text-[#60a5fa]">
            <Send className="h-[18px] w-[18px]" />
          </span>
          <div>
            <p className="text-[13.5px] font-semibold text-white">{state.rules.reduce((n, r) => n + r.sentCount, 0)} posts repostados</p>
            <p className="text-[12px] text-zinc-400">somando todos os reposts</p>
          </div>
        </div>
      </div>

      {state.ready && <AccountCard state={state} onToast={setToast} />}

      {editing && (
        <div id="rp-editor" className="scroll-mt-24">
          <RuleEditor
            key={editing.id || "new"}
            initial={editing}
            chats={chats}
            loadingChats={loadingChats}
            onReloadChats={loadChats}
            onClose={() => setEditing(null)}
            onToast={setToast}
          />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card padding="lg">
          <SectionTitle
            icon={<RefreshCw className="h-[18px] w-[18px]" />}
            title="Seus reposts"
            desc="Cada repost liga um canal de origem a quantos destinos você quiser."
          />
          {state.rules.length === 0 ? (
            <div className="rounded-md border border-dashed border-white/10 p-8 text-center">
              <p className="text-[14px] font-medium text-white">Nenhum repost ainda</p>
              <p className="mx-auto mt-1 max-w-[360px] text-[12.5px] text-zinc-400">
                Conecte a conta, escolha o canal de origem e os destinos. Cada post novo sai na hora em todos eles.
              </p>
              <Button className="mt-4" size="sm" onClick={() => open()} disabled={!state.ready} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                Criar o primeiro repost
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {state.rules.map((r) => (
                <RuleRow key={`${r.id}-${r.active}`} rule={r} canRun={connected} onEdit={() => open(r)} onToast={setToast} />
              ))}
            </div>
          )}
        </Card>

        <Card padding="lg">
          <SectionTitle icon={<Send className="h-[18px] w-[18px]" />} title="Últimos envios" right={live && state.worker.online ? (
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#60a5fa]">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#3b82f6] opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#3b82f6]" />
              </span>
              Ao vivo
            </span>
          ) : undefined} />
          {state.logs.length === 0 ? (
            <p className="text-[12.5px] text-zinc-500">Os posts repostados aparecem aqui.</p>
          ) : (
            <ul className="-mx-1 max-h-[520px] space-y-1 overflow-y-auto">
              {state.logs.map((l) => (
                <li key={l.id} className="rounded-md px-1 py-2 opacity-100 transition-opacity duration-300 starting:opacity-0">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        l.status === "sent" ? "text-[#60a5fa]" : l.status === "skipped" ? "text-zinc-400" : "text-red-300"
                      }`}
                    >
                      {l.status === "sent" ? <CheckCircle2 className="h-3.5 w-3.5" /> : l.status === "skipped" ? <SkipForward className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
                      {l.status === "sent" ? `Repostado em ${l.destsOk}/${l.destsTotal}` : l.status === "skipped" ? "Pulado" : "Erro"}
                    </span>
                    <span className="text-zinc-500"><Ago iso={l.createdAt} /></span>
                  </div>
                  <p className="mt-0.5 truncate text-[12.5px] text-zinc-300">{l.preview || "(sem legenda)"}</p>
                  <p className="truncate text-[11.5px] text-zinc-500">
                    {ruleNames.get(l.ruleId) || "Regra"}
                    {l.detail ? ` · ${l.detail}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50">
          <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />
        </div>
      )}
    </div>
  );
}
