"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Pause, Play, Radio, SearchCheck } from "lucide-react";
import { Button } from "@/components/seller-v2/Button";
import { destKey } from "@/lib/repost/rules";
import { estimateMinutes, needsCheck, type CheckPair } from "@/lib/repost/run";
import type { RepostRuleView } from "@/lib/repost/service";
import { recheckRuleAction, startAfterCheckAction } from "./actions";
import { destLabel } from "./TopicRoutes";

type Toast = { type: "success" | "error"; message: string } | null;

const n = (v: number) => v.toLocaleString("pt-BR");
const posts = (v: number) => `${n(v)} ${v === 1 ? "post" : "posts"}`;
const sum = (list: CheckPair[], key: "have" | "after" | "afterMsgs" | "gaps" | "gapMsgs") => list.reduce((t, p) => t + p[key], 0);
const time = (min: number) => (min < 60 ? `${Math.max(1, min)} min` : min < 2880 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} dias`);

/** Verificação, liberação e pausa de um repost */
export function RunStatus({ rule, active, canRun, onToast }: { rule: RepostRuleView; active: boolean; canRun: boolean; onToast: (t: Toast) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const { run, options: o } = rule;
  const checked = needsCheck(o);

  const act = async (name: string, fn: () => Promise<{ ok: boolean; error?: string }>, message: string) => {
    if (!canRun) return onToast({ type: "error", message: "Conecte a conta do Telegram primeiro." });
    setBusy(name);
    const res = await fn().catch(() => ({ ok: false, error: "Sem conexão." }));
    setBusy(null);
    onToast(res.ok ? { type: "success", message } : { type: "error", message: res.error || "Não foi possível concluir." });
    if (res.ok) router.refresh();
  };
  const recheck = () => act("recheck", () => recheckRuleAction(rule.id), "Verificando de novo. Nada sai até você liberar.");
  const start = (from: "continue" | "gaps") => act(from, () => startAfterCheckAction(rule.id, run.epoch, from), "Liberado. O envio começa em até 1 minuto.");

  if (checked && run.phase === "check")
    return (
      <p role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-[#3b82f6]/25 bg-[#3b82f6]/[0.07] px-3 py-2.5 text-[12.5px] text-[#bfdbfe]">
        {active ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <SearchCheck className="h-4 w-4 shrink-0" />}
        {active ? run.progress || "A verificação começa em até 1 minuto." : "Ligue o repost para verificar o que já foi enviado."}
        {active && <span className="text-zinc-400">Quando terminar, o botão Iniciar aparece aqui.</span>}
      </p>
    );

  if (checked && run.phase === "ready") {
    const after = sum(run.report, "after");
    const gaps = sum(run.report, "gaps");
    const resume = o.historyMode === "resume";
    const unknown = run.report.filter((p) => p.have === 0 && p.after > 0).length;
    const all = estimateMinutes(o, sum(run.report, "afterMsgs") + sum(run.report, "gapMsgs"));
    return (
      <div className="mt-3 rounded-md border border-[#3b82f6]/30 bg-black/20">
        <p className="border-b border-white/[0.06] px-3.5 py-2.5 text-[13px] font-semibold text-white">Verificação pronta. Confira e toque em Iniciar</p>
        <ul className="max-h-[360px] divide-y divide-white/[0.05] overflow-y-auto">
          {run.report.map((p) => {
            const from = o.topics.find((t) => t.id === p.topic)?.title ?? rule.source.title;
            const d = rule.dests.find((x) => destKey(x) === p.dest);
            return (
              <li key={`${p.topic}>${p.dest}`} className="px-3.5 py-2.5 text-[12.5px]">
                <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-white">
                  <span className="min-w-0 truncate">{from}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
                  <span className="min-w-0 truncate">{d ? destLabel(d) : "Destino"}</span>
                </p>
                <p className="mt-0.5 text-zinc-400">
                  {p.have === 0 ? (
                    <span className="text-amber-200">{p.after > 0 ? `Nenhum post igual lá. Vai enviar ${p.after === 1 ? "1 post" : `todos os ${n(p.after)} posts`}.` : "Nenhum post igual lá e nada para enviar."}</span>
                  ) : (
                    <>
                      {posts(p.have)} já {p.have === 1 ? "está" : "estão"} lá · <span className="text-zinc-200">{p.after > 0 ? `${p.after === 1 ? "falta" : "faltam"} ${n(p.after)} depois do último` : "em dia"}</span>
                      {p.gaps > 0 && ` · ${n(p.gaps)} mais ${p.gaps === 1 ? "antigo não está" : "antigos não estão"} lá`}
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
        <div className="space-y-3 border-t border-white/[0.06] px-3.5 py-3">
          {unknown > 0 && (
            <p className="text-[12.5px] text-amber-200">Onde está em amarelo, não achei nada da origem e vai tudo desde o começo. Se você já encaminhou para lá, não comece: confira se ligou {unknown === 1 ? "o tópico certo" : "os tópicos certos"}.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {resume ? (
              <>
                <Button size="sm" leftIcon={<Play className="h-3.5 w-3.5" />} onClick={() => start("continue")} disabled={!!busy} isLoading={busy === "continue"}>
                  {after > 0 ? `Iniciar de onde parou (${n(after)})` : "Iniciar só com os posts novos"}
                </Button>
                {gaps > 0 && (
                  <Button size="sm" variant="secondary" onClick={() => start("gaps")} disabled={!!busy} isLoading={busy === "gaps"}>
                    Iniciar com tudo que falta ({n(after + gaps)})
                  </Button>
                )}
              </>
            ) : (
              <Button size="sm" leftIcon={<Play className="h-3.5 w-3.5" />} onClick={() => start("gaps")} disabled={!!busy} isLoading={busy === "gaps"}>
                {after + gaps > 0 ? `Iniciar (${n(after + gaps)})` : "Iniciar só com os posts novos"}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={recheck} disabled={!!busy} isLoading={busy === "recheck"}>
              Verificar de novo
            </Button>
          </div>
          {after + gaps > 0 && (
            <p className="text-[12px] text-zinc-400">
              Tempo aproximado, com as pausas: {resume && after > 0 ? `${time(estimateMinutes(o, sum(run.report, "afterMsgs")))} para continuar` : time(all)}
              {resume && after > 0 && gaps > 0 && `, ${time(all)} para enviar tudo`}.
            </p>
          )}
        </div>
      </div>
    );
  }

  if (o.historyMode === "new")
    return (
      <div className="mt-3 rounded-md border border-white/10 bg-black/20 px-3.5 py-3">
        <p role="status" className="flex items-center gap-2 text-[12.5px] text-zinc-300">
          <Radio className="h-4 w-4 shrink-0 text-[#60a5fa]" />
          {active ? "Ligado e esperando o próximo post novo da origem. Os posts antigos não vão." : "Desligado. Ao ligar, só vão os posts novos da origem."}
        </p>
        <Button size="sm" className="mt-3" leftIcon={<Play className="h-3.5 w-3.5" />} onClick={() => act("resume", () => recheckRuleAction(rule.id, true), "Verificando o que já foi enviado. Nada sai até você iniciar.")} disabled={!!busy} isLoading={busy === "resume"}>
          Trazer os antigos também
        </Button>
        <p className="mt-2 text-[12px] text-zinc-400">Primeiro ele compara com o destino e mostra o que falta. Você confere e só então inicia.</p>
      </div>
    );

  return (
    <>
      {active && !run.pauseUntil && (
        <p role="status" className="mt-3 flex items-center gap-2 text-[12.5px] text-zinc-300">
          <Radio className="h-4 w-4 shrink-0 text-[#60a5fa]" /> Iniciado. Envia o que falta e depois segue com os posts novos.
        </p>
      )}
      {active && run.pauseUntil && (
        <p role="status" className="mt-3 flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12.5px] text-zinc-300">
          <Pause className="h-4 w-4 shrink-0 text-[#60a5fa]" />
          <span suppressHydrationWarning>
            {run.pauseReason === "telegram" ? "O Telegram pediu uma pausa" : `Pausa depois de ${n(run.count)} mensagens`}. Volta sozinho às{" "}
            {new Date(run.pauseUntil).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}.
          </span>
        </p>
      )}
      {checked && (
        <button type="button" onClick={recheck} disabled={!!busy} className="mt-2 inline-flex min-h-8 items-center gap-1.5 text-[12.5px] font-medium text-[#60a5fa] hover:underline disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <SearchCheck className="h-3.5 w-3.5" />} Verificar de novo
        </button>
      )}
    </>
  );
}
