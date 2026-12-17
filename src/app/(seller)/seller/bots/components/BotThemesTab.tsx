"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, Loader2, Palette, Send } from "lucide-react";
import { saveBotThemeAction, setNatalAction } from "../actions";
import { NATAL_ON } from "@/lib/miniapp/theme-ids";

const SURFACE =
  "relative rounded-[14px] border border-white/[0.08] bg-[#171717] shadow-[inset_0_1px_0_rgba(255,255,255,0.055),0_1px_2px_rgba(0,0,0,0.45),0_14px_30px_-16px_rgba(0,0,0,0.9)]";

type ThemeId = "xds" | "v2" | null;

/** Selo "Em uso" */
function InUse() {
  return (
    <span className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 h-6 px-2 rounded-[6px] bg-[#3b82f6] text-white text-[11px] font-bold">
      <Check className="w-3.5 h-3.5" /> Em uso
    </span>
  );
}

/**
 * Bot → Temas do Mini App. Padrão (o visual atual) e Tema XDs.
 * Tema Star (id "v2"): em desenvolvimento, só a conta proprietária pode usar (para as outras contas aparece como "Em breve").
 */
export default function BotThemesTab({ botId, botUsername, currentTheme, ready, canUseV2 = false, natal = null }: { botId: string; botUsername: string; currentTheme: ThemeId; ready: boolean; /** Tema V2 em desenvolvimento: só a conta proprietária */ canUseV2?: boolean; /** Natal ligado nesta loja; null = esta conta não pode desligar */ natal?: boolean | null }) {
  const router = useRouter();
  const [theme, setTheme] = useState<ThemeId>(currentTheme);
  const [saving, setSaving] = useState<ThemeId | "padrao" | "">("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [, start] = useTransition();

  const [natalOn, setNatalOn] = useState(natal ?? NATAL_ON);
  const [savingNatal, setSavingNatal] = useState(false);
  const toggleNatal = () => {
    const next = !natalOn;
    setSavingNatal(true);
    setMessage(null);
    start(async () => {
      const r = await setNatalAction(next).catch(() => ({ success: false as const, error: "Sem conexão. Tente de novo.", message: undefined }));
      setSavingNatal(false);
      if (r.success) setNatalOn(next);
      setMessage({ ok: r.success, text: r.success ? r.message || "Pronto." : r.error || "Não foi possível mudar o Natal." });
    });
  };

  const apply = (next: ThemeId) => {
    setSaving(next || "padrao");
    setMessage(null);
    start(async () => {
      const r = await saveBotThemeAction(botId, next);
      setSaving("");
      if (r.success) {
        setTheme(next);
        setMessage({ ok: true, text: r.message || "Tema aplicado." });
        router.refresh();
      } else {
        setMessage({ ok: false, text: r.error || "Não foi possível trocar o tema." });
      }
    });
  };

  const ApplyButton = ({ id }: { id: ThemeId }) => {
    const active = theme === id;
    const busy = saving === (id || "padrao");
    if (active) {
      return <span className="h-8 px-3 inline-flex items-center rounded-[8px] text-[12px] font-semibold text-[#3b82f6]">Em uso</span>;
    }
    return (
      <button
        type="button"
        disabled={!ready || saving !== ""}
        onClick={() => apply(id)}
        className="h-8 px-3 inline-flex items-center gap-1.5 rounded-[8px] bg-[#3b82f6] hover:bg-[#2563eb] disabled:opacity-60 text-white text-[12px] font-semibold"
      >
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Usar este tema
      </button>
    );
  };

  return (
    <section className={`${SURFACE} p-5`}>
      <div className="flex flex-wrap items-start gap-3 mb-5">
        <div className="mr-auto max-w-[640px]">
          <h3 className="text-[15px] font-semibold flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#3b82f6]" /> Temas do Mini App
          </h3>
          <p className="text-[12.5px] text-zinc-500 mt-0.5">O tema define o visual da tela inicial do Mini App deste bot. As seções do Tema XDs (Destaque, cards grandes e Coleção) são montadas em Carrosséis.</p>
        </div>
        {botUsername && (
          <a
            href={`https://t.me/${botUsername}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[9px] border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] text-[13px] font-medium text-zinc-200"
          >
            <Send className="w-4 h-4" /> Abrir o bot
          </a>
        )}
      </div>

      {!ready && (
        <p className="mb-4 text-[12.5px] text-amber-400/90">Falta rodar a migration da Personalização no Neon para trocar de tema.</p>
      )}
      {message && <p className={`mb-4 text-[12.5px] ${message.ok ? "text-emerald-400" : "text-red-400"}`}>{message.text}</p>}

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 max-w-[860px]">
        {/* Padrão */}
        <article className={`rounded-[12px] border overflow-hidden ${theme === null ? "border-[#3b82f6]/60 bg-[#3b82f6]/[0.06]" : "border-white/[0.08] bg-[#171717]"}`}>
          <div className="relative aspect-[9/14] bg-[#0b0d12] border-b border-white/[0.06]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={natalOn ? "/miniapp-themes/natal.webp" : "/miniapp-themes/padrao.webp"} alt="Prévia do tema Padrão do Mini App" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover object-top" />
            {theme === null && <InUse />}
          </div>
          <div className="p-3.5 flex flex-wrap items-center gap-2">
            <div className="mr-auto min-w-0">
              <p className="text-[14px] font-semibold">Padrão</p>
              <p className="text-[12px] text-zinc-500 mt-0.5">Banner no topo, Top 15 da semana e fileiras de títulos.</p>
            </div>
            <ApplyButton id={null} />
          </div>
          {natal !== null && (
            <div className="flex items-center gap-3 border-t border-white/[0.06] px-3.5 py-3">
              <div className="mr-auto min-w-0">
                <p className="text-[13px] font-medium">Tema de Natal</p>
                <p className="text-[12px] text-zinc-500 mt-0.5">Só na sua loja</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={natalOn}
                aria-label="Tema de Natal"
                disabled={savingNatal}
                onClick={toggleNatal}
                className={`relative h-6 w-11 shrink-0 rounded-[7px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#93c5fd] disabled:opacity-60 ${natalOn ? "bg-[#3b82f6]" : "bg-white/[0.14]"}`}
              >
                <span className={`absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-[5px] bg-white transition-transform duration-150 ${natalOn ? "translate-x-5" : ""}`} />
              </button>
            </div>
          )}
        </article>

        {/* Tema XDs */}
        <article className={`rounded-[12px] border overflow-hidden ${theme === "xds" ? "border-[#3b82f6]/60 bg-[#3b82f6]/[0.06]" : "border-white/[0.08] bg-[#171717]"}`}>
          <div className="relative aspect-[9/14] bg-[#0b0d12] border-b border-white/[0.06] overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/miniapp-themes/xds.webp" alt="Prévia do Tema XDs do Mini App" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover object-top" />
            {theme === "xds" && <InUse />}
          </div>
          <div className="p-3.5 flex flex-wrap items-center gap-2">
            <div className="mr-auto min-w-0">
              <p className="text-[14px] font-semibold">Tema XDs</p>
              <p className="text-[12px] text-zinc-500 mt-0.5">Destaques grandes passando sozinhos, categorias no topo, coleções e Top 15 com emblema.</p>
            </div>
            <ApplyButton id="xds" />
          </div>
        </article>

        {/* Tema Star (id "v2") */}
        <article className={`rounded-[12px] border overflow-hidden ${theme === "v2" ? "border-[#3b82f6]/60 bg-[#3b82f6]/[0.06]" : "border-white/[0.08] bg-[#171717]"}`}>
          <div className="relative aspect-[9/14] bg-[#0b0d12] border-b border-white/[0.06] flex items-center justify-center overflow-hidden">
            <span aria-hidden="true" className="absolute inset-0 p-3 flex flex-col gap-2 opacity-40">
              <span className="h-6 rounded-[6px] bg-white/[0.08]" />
              <span className="h-[22%] rounded-[8px] bg-[linear-gradient(135deg,rgba(59,130,246,0.18),rgba(255,255,255,0.03))]" />
              <span className="h-2.5 w-20 rounded bg-white/[0.08] mt-1" />
              <span className="grid grid-cols-3 gap-1.5">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="aspect-[2/3] rounded-[4px] bg-white/[0.06]" />
                ))}
              </span>
              <span className="mt-auto h-7 rounded-[8px] bg-white/[0.07]" />
            </span>
            {canUseV2 ? (
              <span className="relative inline-flex items-center gap-1.5 h-7 px-3 rounded-[6px] border border-[#3b82f6]/40 bg-black/70 backdrop-blur-sm text-[12px] font-semibold text-zinc-200">
                <Clock className="w-3.5 h-3.5 text-[#3b82f6]" /> Em desenvolvimento
              </span>
            ) : (
              <span className="relative inline-flex items-center gap-1.5 h-7 px-3 rounded-full border border-white/[0.12] bg-black/70 backdrop-blur-sm text-[12px] font-semibold text-zinc-200">
                <Clock className="w-3.5 h-3.5 text-[#3b82f6]" /> Em breve
              </span>
            )}
            {theme === "v2" && <InUse />}
          </div>
          <div className="p-3.5 flex flex-wrap items-center gap-2">
            <div className="mr-auto min-w-0">
              <p className="text-[14px] font-semibold text-zinc-300">Tema Star</p>
              <p className="text-[12px] text-zinc-500 mt-0.5">{canUseV2 ? "Em desenvolvimento: só na sua conta. Telas do XDs com o novo menu flutuante." : "Novo visual para o seu Mini App."}</p>
            </div>
            {canUseV2 ? (
              <ApplyButton id="v2" />
            ) : (
              <button type="button" disabled className="h-8 px-3 rounded-[8px] border border-white/[0.08] text-[12px] text-zinc-500 cursor-not-allowed">
                Em breve
              </button>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
