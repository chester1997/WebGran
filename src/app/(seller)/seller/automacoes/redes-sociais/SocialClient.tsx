"use client";

import React, { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarClock, Check, Clock, ExternalLink, ImagePlus, Loader2, LogOut, Plus, Send, TriangleAlert, X } from "lucide-react";
import { Button, Card, ConfirmDialog, Toast } from "@/components/seller-v2";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import type { Network } from "@/lib/social/networks";
import type { SocialPostView, SocialState } from "@/lib/social/service";
import { cancelPostAction, createPostAction, disconnectAction, saveSlotsAction, uploadImageAction } from "./actions";

/* Sem "server-only" aqui: os limites são repetidos para a tela */
const NAME: Record<Network, string> = { x: "X (Twitter)", instagram: "Instagram", tiktok: "TikTok" };
const SHORT: Record<Network, string> = { x: "X", instagram: "Instagram", tiktok: "TikTok" };
const MAX_IMAGES: Record<Network, number> = { x: 4, instagram: 10, tiktok: 35 };
const MAX_TEXT: Record<Network, number> = { x: 280, instagram: 2200, tiktok: 4000 };
const ORDER: Network[] = ["instagram", "tiktok", "x"];

const field = "w-full rounded-[6px] border border-white/10 bg-white/[0.04] px-3 text-[14px] text-white placeholder:text-zinc-500 outline-none transition-colors focus:border-[#3b82f6]/60";

/** Marca simples de cada rede (sem logotipo) */
function Mark({ n, size = 36 }: { n: Network; size?: number }) {
  const text = { x: "X", instagram: "IG", tiktok: "TT" }[n];
  return (
    <span style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-[8px] border border-white/10 bg-white/[0.06] text-[12px] font-bold tracking-tight text-zinc-100">
      {text}
    </span>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

const ERRORS: Record<string, string> = {
  app: "O app desta rede ainda não foi configurado na Vercel.",
  cancelado: "O login foi cancelado.",
  expirou: "O login demorou demais ou foi aberto em outra aba. Tente de novo.",
  loja: "Crie sua loja antes de conectar as redes.",
  rede: "Rede inválida.",
};

export default function SocialClient({ state }: { state: SocialState }) {
  const router = useRouter();
  const search = useSearchParams();
  // Volta do login da rede: o aviso vem no endereço
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(() => {
    const ok = search.get("conectado");
    const err = search.get("erro");
    if (!ok && !err) return null;
    const rede = search.get("rede") as Network | null;
    return ok ? { type: "success", message: `${NAME[ok as Network] ?? "Rede"} conectado.` } : { type: "error", message: search.get("msg") || ERRORS[err!] || `Não foi possível conectar${rede && NAME[rede] ? ` o ${NAME[rede]}` : ""}.` };
  });
  const [out, setOut] = useState<Network | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    if (search.get("conectado") || search.get("erro")) router.replace("/seller/automacoes/redes-sociais", { scroll: false });
  }, [search, router]);

  const connected = state.accounts.filter((a) => a.status === "active").map((a) => a.network);
  const upcoming = state.posts.filter((p) => p.status === "pending" || p.status === "sending");
  const history = state.posts.filter((p) => p.status !== "pending" && p.status !== "sending");

  const act = <T,>(fn: () => Promise<({ ok: true } & T) | { ok: false; error: string }>, done?: string, then?: (r: T) => void) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false as const, error: "Sem conexão. Tente de novo." }));
      if (!r.ok) return setToast({ type: "error", message: r.error });
      if (done) setToast({ type: "success", message: done });
      then?.(r);
      router.refresh();
    });

  return (
    <div className="w-full space-y-6 pb-28">
      <SellerPageHeader title="Redes sociais" subtitle="Poste imagens no Instagram, TikTok e X, agora ou na fila de horários." />
      {!state.ready && (
        <p role="alert" className="rounded-[8px] border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-[13.5px] text-amber-200">Falta rodar a migração 0056 no banco para usar as Redes sociais.</p>
      )}

      <section aria-labelledby="perfis" className="space-y-3">
        <h2 id="perfis" className="text-[15px] font-semibold text-white">Perfis</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {ORDER.map((n) => {
            const a = state.accounts.find((x) => x.network === n);
            const ready = state.available.includes(n);
            return (
              <Card key={n} padding="md" className="flex flex-col gap-4">
                <div className="flex items-center gap-3">
                  {a?.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.avatarUrl} alt="" className="h-9 w-9 shrink-0 rounded-[8px] object-cover" />
                  ) : (
                    <Mark n={n} />
                  )}
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-semibold text-white">{NAME[n]}</p>
                    <p className={`truncate text-[13px] ${a?.status === "expired" ? "text-amber-300" : "text-zinc-500"}`}>
                      {a ? (a.status === "active" ? a.name : "Acesso vencido: conecte de novo") : ready ? "Não conectado" : "App ainda não configurado"}
                    </p>
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  {ready && (
                    <a href={`/api/social/connect/${n}`} className="inline-flex h-9 items-center rounded-[6px] bg-[#3b82f6] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#2563eb]">
                      {a ? "Conectar de novo" : "Conectar"}
                    </a>
                  )}
                  {a && (
                    <Button variant="ghost" size="sm" leftIcon={<LogOut className="h-3.5 w-3.5" />} onClick={() => setOut(n)}>
                      Desconectar
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      <Composer connected={connected} x={state.x} slots={state.slots} upcoming={upcoming} onError={(m) => setToast({ type: "error", message: m })} onDone={(m) => { setToast({ type: "success", message: m }); router.refresh(); }} />

      <Slots key={state.slots.join()} saved={state.slots} busy={busy} onSave={(slots) => act(() => saveSlotsAction(slots), "Horários da fila salvos.")} />

      <section aria-labelledby="proximos" className="space-y-3">
        <h2 id="proximos" className="text-[15px] font-semibold text-white">Próximos posts <span className="font-normal tabular-nums text-zinc-500">{upcoming.length}</span></h2>
        {upcoming.length === 0 ? (
          <p className="rounded-[8px] border border-dashed border-white/10 px-4 py-6 text-center text-[13.5px] text-zinc-500">Nenhum post na fila.</p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((p) => (
              <PostRow key={p.id} post={p}>
                {p.status === "pending" ? (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => act(() => cancelPostAction(p.id), "Post cancelado.")}>Cancelar</Button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[13px] text-[#93c5fd]"><Loader2 className="h-3.5 w-3.5 animate-spin" />Enviando</span>
                )}
              </PostRow>
            ))}
          </ul>
        )}
      </section>

      {history.length > 0 && (
        <section aria-labelledby="enviados" className="space-y-3">
          <h2 id="enviados" className="text-[15px] font-semibold text-white">Enviados</h2>
          <ul className="space-y-2">
            {history.map((p) => (
              <PostRow key={p.id} post={p} />
            ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        isOpen={!!out}
        onClose={() => setOut(null)}
        onConfirm={() => {
          const n = out!;
          setOut(null);
          act(() => disconnectAction(n), `${NAME[n]} desconectado.`);
        }}
        title={out ? `Desconectar o ${NAME[out]}?` : ""}
        description="Os posts marcados para esta rede deixam de sair nela. Dá para conectar de novo quando quiser."
        confirmLabel="Desconectar"
      />
      {toast && <div className="fixed bottom-6 right-6 z-[90]"><Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} /></div>}
    </div>
  );
}

function PostRow({ post, children }: { post: SocialPostView; children?: React.ReactNode }) {
  const label = { pending: "Agendado", sending: "Enviando", done: "Publicado", partial: "Publicado em parte", failed: "Falhou", canceled: "Cancelado" }[post.status];
  return (
    <li className="flex flex-col gap-3 rounded-[8px] border border-white/[0.08] bg-[#121316] p-3.5 sm:flex-row sm:items-center">
      <div className="flex shrink-0 gap-1.5">
        {post.images.slice(0, 3).map((src) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} src={src} alt="" className="h-14 w-14 rounded-[6px] object-cover" />
        ))}
        {post.images.length > 3 && <span className="grid h-14 w-10 place-items-center rounded-[6px] bg-white/[0.05] text-[12.5px] text-zinc-400">+{post.images.length - 3}</span>}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5 tabular-nums text-zinc-200"><Clock className="h-3.5 w-3.5 text-zinc-500" />{when(post.runAt)}</span>
          <span aria-hidden>·</span>
          <span className={post.status === "failed" ? "text-red-300" : post.status === "partial" ? "text-amber-200" : post.status === "done" ? "text-[#93c5fd]" : ""}>{label}</span>
        </p>
        {post.caption && <p className="mt-1 line-clamp-2 text-pretty text-[13.5px] text-zinc-300">{post.caption}</p>}
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {post.networks.map((n) => {
            const r = post.results[n];
            return (
              <li key={n} title={r?.error || r?.note || undefined} className={`inline-flex items-center gap-1 rounded-[5px] border px-2 py-0.5 text-[12.5px] ${r?.status === "failed" ? "border-red-400/30 text-red-300" : r?.status === "done" ? "border-[#3b82f6]/35 text-[#93c5fd]" : "border-white/10 text-zinc-400"}`}>
                {r?.status === "done" && <Check className="h-3 w-3" />}
                {r?.status === "failed" && <TriangleAlert className="h-3 w-3" />}
                {r?.url ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">{SHORT[n]}<ExternalLink className="h-3 w-3" /></a> : SHORT[n]}
              </li>
            );
          })}
        </ul>
        {Object.entries(post.results).map(([n, r]) => (r?.error || r?.note) && (
          <p key={n} className={`mt-1.5 text-[12.5px] ${r.error ? "text-red-300/90" : "text-zinc-500"}`}>{n in SHORT && `${SHORT[n as Network]}: `}{r.error || r.note}</p>
        ))}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </li>
  );
}

function Composer({ connected, x, slots, upcoming, onError, onDone }: { connected: Network[]; x: SocialState["x"]; slots: string[]; upcoming: SocialPostView[]; onError: (m: string) => void; onDone: (m: string) => void }) {
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [caption, setCaption] = useState("");
  // Toda rede conectada vem marcada; aqui ficam só as que o lojista desmarcou
  const [off, setOff] = useState<Network[]>([]);
  // X sem posts sobrando no mês (o limite vem do plano) não pode ser marcado
  const xFull = x.limit !== null && x.used >= x.limit;
  const nets = connected.filter((n) => !off.includes(n) && !(n === "x" && xFull));
  const [mode, setMode] = useState<"queue" | "now" | "date">("queue");
  const [date, setDate] = useState("");
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);


  const maxImages = nets.length ? Math.min(...nets.map((n) => MAX_IMAGES[n])) : 4;
  const maxText = nets.length ? Math.min(...nets.map((n) => MAX_TEXT[n])) : 2200;
  const tight = nets.find((n) => MAX_TEXT[n] === maxText);

  const add = async (files: FileList | null) => {
    const list = Array.from(files || []).slice(0, Math.max(0, maxImages - images.length));
    if (!list.length) return onError(`Cabem até ${maxImages} imagens por post com essas redes.`);
    setUploading((u) => u + list.length);
    await Promise.all(
      list.map(async (f) => {
        const form = new FormData();
        form.append("file", f);
        const r = await uploadImageAction(form).catch(() => ({ ok: false as const, error: "Sem conexão. Tente de novo." }));
        setUploading((u) => u - 1);
        if (r.ok) setImages((all) => [...all, r.url]);
        else onError(r.error);
      }),
    );
  };

  const submit = () => {
    const whenValue = mode === "date" ? (date ? new Date(date).toISOString() : "") : mode;
    if (mode === "date" && !whenValue) return onError("Escolha a data e a hora.");
    start(async () => {
      const r = await createPostAction({ images, caption, networks: nets, when: whenValue }).catch(() => ({ ok: false as const, error: "Sem conexão. Tente de novo." }));
      if (!r.ok) return onError(r.error);
      setImages([]);
      setCaption("");
      onDone(mode === "now" ? "Post enviado para a fila: sai em até 1 minuto." : `Post agendado para ${when(r.post.runAt)}.`);
    });
  };

  const disabled = !connected.length;

  return (
    <Card padding="lg" className="space-y-5">
      <h2 className="text-[15px] font-semibold text-white">Novo post</h2>
      {disabled && <p className="text-[13.5px] text-zinc-400">Conecte pelo menos um perfil para postar.</p>}

      <fieldset disabled={disabled} className="space-y-5 disabled:opacity-50">
        <div>
          <p className="mb-2 text-[13px] font-medium text-zinc-300">Imagens <span className="tabular-nums text-zinc-500">{images.length} de {maxImages}</span></p>
          <div className="flex flex-wrap gap-2">
            {images.map((src) => (
              <div key={src} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="h-24 w-24 rounded-[6px] object-cover" />
                <button type="button" aria-label="Tirar imagem" onClick={() => setImages((all) => all.filter((x) => x !== src))} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-[6px] bg-black/70 text-white hover:bg-black">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <div key={i} className="grid h-24 w-24 place-items-center rounded-[6px] bg-white/[0.05]"><Loader2 className="h-5 w-5 animate-spin text-zinc-400" /></div>
            ))}
            {images.length + uploading < maxImages && (
              <button type="button" onClick={() => input.current?.click()} className="grid h-24 w-24 place-items-center rounded-[6px] border border-dashed border-white/15 text-zinc-400 transition-colors hover:border-[#3b82f6]/60 hover:text-white">
                <span className="flex flex-col items-center gap-1 text-[12.5px]"><ImagePlus className="h-5 w-5" />Adicionar</span>
              </button>
            )}
          </div>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
          <p className="mt-2 text-[12.5px] text-zinc-500">JPG, PNG ou WebP. A imagem vira JPEG no formato que as três redes aceitam, sem cortar.</p>
        </div>

        <div>
          <label htmlFor="sc-caption" className="mb-2 flex items-baseline justify-between text-[13px] font-medium text-zinc-300">
            Legenda
            <span className={`tabular-nums text-[12.5px] font-normal ${caption.length > maxText ? "text-red-300" : "text-zinc-500"}`}>{caption.length} de {maxText}{tight && nets.length > 1 ? ` (limite do ${SHORT[tight]})` : ""}</span>
          </label>
          <textarea id="sc-caption" rows={4} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Texto do post. No TikTok, a primeira linha vira o título." className={`${field} py-2.5 leading-[1.5]`} />
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-zinc-300">Postar em</p>
          <div className="flex flex-wrap gap-2">
            {ORDER.filter((n) => connected.includes(n)).map((n) => {
              const on = nets.includes(n);
              const blocked = n === "x" && xFull;
              return (
                <button key={n} type="button" aria-pressed={on} disabled={blocked} onClick={() => setOff(on ? [...off, n] : off.filter((x) => x !== n))}
                  className={`inline-flex h-10 items-center gap-2 rounded-[6px] border px-3.5 text-[13.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${on ? "border-[#3b82f6]/60 bg-[#3b82f6]/12 text-white" : "border-white/10 text-zinc-400 hover:border-white/20"}`}>
                  {on ? <Check className="h-4 w-4 text-[#60a5fa]" /> : <Plus className="h-4 w-4" />}{NAME[n]}
                </button>
              );
            })}
          </div>
          {connected.includes("x") && x.limit !== null && (
            <p className={`mt-2 text-[12.5px] ${xFull ? "text-amber-200" : "text-zinc-500"}`}>
              {x.limit === 0 ? "Seu plano não inclui posts no X." : `X: ${x.used} de ${x.limit} posts neste mês${xFull ? ". O limite do mês acabou." : "."}`}
            </p>
          )}
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-zinc-300">Quando</p>
          <div className="flex flex-wrap gap-2">
            {([["queue", "Na fila"], ["now", "Agora"], ["date", "Escolher data e hora"]] as const).map(([id, text]) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}
                className={`h-10 rounded-[6px] border px-3.5 text-[13.5px] transition-colors ${mode === id ? "border-[#3b82f6]/60 bg-[#3b82f6]/12 text-white" : "border-white/10 text-zinc-400 hover:border-white/20"}`}>
                {text}
              </button>
            ))}
          </div>
          {mode === "queue" && <p className="mt-2 text-[12.5px] text-zinc-500">Sai no próximo horário livre ({slots.join(", ")}). {upcoming.length ? `${upcoming.length} na fila agora.` : ""}</p>}
          {mode === "date" && <input type="datetime-local" aria-label="Data e hora do post" value={date} onChange={(e) => setDate(e.target.value)} className={`${field} mt-3 h-10 max-w-[260px] [color-scheme:dark]`} />}
        </div>

        <Button onClick={submit} isLoading={busy} disabled={busy || uploading > 0 || !images.length || !nets.length || caption.length > maxText} leftIcon={mode === "now" ? <Send className="h-4 w-4" /> : <CalendarClock className="h-4 w-4" />}>
          {mode === "now" ? "Postar agora" : "Agendar post"}
        </Button>
      </fieldset>
    </Card>
  );
}

function Slots({ saved, busy, onSave }: { saved: string[]; busy: boolean; onSave: (slots: string[]) => void }) {
  const [slots, setSlots] = useState(saved);
  const [next, setNext] = useState("");
  const changed = slots.join() !== saved.join();
  const add = () => {
    if (!/^\d{2}:\d{2}$/.test(next) || slots.includes(next)) return;
    setSlots([...slots, next].sort());
    setNext("");
  };
  return (
    <Card padding="lg" className="space-y-4">
      <div>
        <h2 className="text-[15px] font-semibold text-white">Horários da fila</h2>
        <p className="mt-1 text-pretty text-[13.5px] text-zinc-400">Cada post agendado &ldquo;na fila&rdquo; ocupa o próximo horário livre. {slots.length} {slots.length === 1 ? "post" : "posts"} por dia, no horário de Brasília.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {slots.map((s) => (
          <span key={s} className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-white/10 bg-white/[0.04] pl-3 pr-1 text-[14px] tabular-nums text-white">
            {s}
            <button type="button" aria-label={`Tirar ${s}`} onClick={() => setSlots(slots.filter((x) => x !== s))} className="grid h-7 w-7 place-items-center rounded-[5px] text-zinc-400 hover:bg-white/[0.08] hover:text-white"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <input type="time" aria-label="Novo horário" value={next} onChange={(e) => setNext(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} className={`${field} h-9 w-[120px] [color-scheme:dark]`} />
          <Button variant="outline" size="sm" onClick={add} disabled={!next} leftIcon={<Plus className="h-3.5 w-3.5" />}>Adicionar</Button>
        </span>
      </div>
      {changed && (
        <div className="flex gap-2">
          <Button size="sm" isLoading={busy} disabled={busy || !slots.length} onClick={() => onSave(slots)}>Salvar horários</Button>
          <Button variant="ghost" size="sm" onClick={() => setSlots(saved)}>Desfazer</Button>
        </div>
      )}
    </Card>
  );
}
