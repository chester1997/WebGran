"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type TgWebApp = {
  initData: string;
  initDataUnsafe?: { start_param?: string; user?: { first_name?: string } };
  version?: string;
  ready: () => void;
  expand: () => void;
  close: () => void;
  isVersionAtLeast?: (v: string) => boolean;
  openLink: (url: string, options?: { try_instant_view?: boolean; try_browser?: string }) => void;
  requestChat?: (reqId: string, cb?: (sent: boolean) => void) => void;
  setHeaderColor?: (c: string) => void;
  setBackgroundColor?: (c: string) => void;
};

type Phase = "intro" | "preparing" | "waiting" | "done" | "error" | "outside";

function getWebApp(): TgWebApp | null {
  if (typeof window === "undefined") return null;
  const wa = (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp;
  return wa && wa.initData ? wa : null;
}

export default function CreateBotMiniApp() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [error, setError] = useState("");
  const [bot, setBot] = useState<{ name: string | null; username: string | null } | null>(null);
  const [returnUrl, setReturnUrl] = useState<string | null>(null);
  const codeRef = useRef("");
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const returnedRef = useRef(false);

  useEffect(() => {
    const wa = getWebApp();
    const fromQuery = new URLSearchParams(window.location.search).get("code") || "";
    codeRef.current = wa?.initDataUnsafe?.start_param || fromQuery;
    if (!wa) {
      setPhase("outside");
      return;
    }
    try {
      wa.ready();
      wa.expand();
      wa.setHeaderColor?.("#0b0b0d");
      wa.setBackgroundColor?.("#0b0b0d");
    } catch {}
    if (!codeRef.current) {
      setError("Abra esta tela pelo botão \"Abrir no Telegram\" do painel do WebGran.");
      setPhase("error");
    }
    return () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, []);

  const goBackToPanel = useCallback((url: string) => {
    const wa = getWebApp();
    if (!wa) return;
    try {
      wa.openLink(url);
    } catch {}
    setTimeout(() => {
      try {
        wa.close();
      } catch {}
    }, 400);
  }, []);

  const poll = useCallback(
    (attempt = 0) => {
      const wa = getWebApp();
      if (!wa) return;
      fetch("/api/telegram/platform-bot/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: wa.initData, code: codeRef.current }),
      })
        .then((r) => r.json())
        .then((res) => {
          if (res?.ok && (res.status === "created" || res.status === "connected") && res.returnUrl) {
            setBot(res.bot || null);
            setReturnUrl(res.returnUrl);
            setPhase("done");
            // Volta sozinho para o painel para concluir o cadastro
            if (!returnedRef.current) {
              returnedRef.current = true;
              setTimeout(() => goBackToPanel(res.returnUrl), 1800);
            }
            return;
          }
          if (attempt < 90) pollRef.current = setTimeout(() => poll(attempt + 1), 2000);
        })
        .catch(() => {
          if (attempt < 90) pollRef.current = setTimeout(() => poll(attempt + 1), 3000);
        });
    },
    [goBackToPanel],
  );

  const handleCreate = async () => {
    const wa = getWebApp();
    if (!wa) return;
    if (!wa.requestChat || (wa.isVersionAtLeast && !wa.isVersionAtLeast("9.6"))) {
      setError("Seu Telegram está desatualizado para criar bots por aqui. Atualize o app e tente de novo, ou cole o token no painel.");
      setPhase("error");
      return;
    }
    setError("");
    setPhase("preparing");
    try {
      const r = await fetch("/api/telegram/platform-bot/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: wa.initData, code: codeRef.current }),
      });
      const res = await r.json();
      if (!res?.ok || !res.preparedId) {
        setError(res?.error || "Não foi possível abrir a criação. Tente de novo.");
        setPhase("error");
        return;
      }
      setPhase("waiting");
      wa.requestChat(res.preparedId, (sent) => {
        if (!sent) {
          // Cancelou a tela do Telegram: volta para o início
          if (pollRef.current) clearTimeout(pollRef.current);
          setPhase("intro");
        }
      });
      if (pollRef.current) clearTimeout(pollRef.current);
      poll();
    } catch {
      setError("Sem conexão com o WebGran. Tente de novo.");
      setPhase("error");
    }
  };

  return (
    <main className="min-h-dvh bg-[#0b0b0d] text-[#f4f4f5] px-5 pt-8 pb-28 flex flex-col">
      {phase === "done" ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-5 animate-in fade-in duration-300">
          <div className="w-full max-w-sm rounded-lg border border-[#26262a] bg-[#16161a] p-4 flex items-center gap-3 text-left">
            <div className="relative w-12 h-12 rounded-full bg-[#3b82f6] flex items-center justify-center font-bold text-white">
              {(bot?.name || "B").slice(0, 2).toUpperCase()}
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#3b82f6] border-2 border-[#16161a] flex items-center justify-center text-[10px]">
                ✓
              </span>
            </div>
            <div className="min-w-0">
              <p className="font-semibold truncate">{bot?.name || "Seu bot"}</p>
              {bot?.username && <p className="text-sm text-[#a1a1aa] truncate">@{bot.username}</p>}
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-bold">Bot criado e conectado!</h1>
            <p className="text-sm text-[#a1a1aa] mt-2">Voltando para o painel do WebGran para concluir o cadastro…</p>
          </div>
        </div>
      ) : (
        <>
          <div className="mx-auto w-20 h-20 rounded-lg bg-[#3b82f6]/15 border border-[#3b82f6]/30 flex items-center justify-center text-4xl">
            🤖
          </div>
          <h1 className="text-2xl font-bold mt-6">Crie o seu bot de vendas</h1>
          <p className="text-sm text-[#a1a1aa] mt-2">
            O Telegram abre a tela de criar bot. Você escolhe o nome e o @, e o bot já entra conectado ao seu painel do WebGran.
          </p>

          <p className="text-[11px] font-semibold tracking-wider text-[#3b82f6] mt-7 mb-2">COMO FUNCIONA</p>
          <ol className="rounded-lg border border-[#26262a] bg-[#16161a] divide-y divide-[#26262a]">
            {[
              <>Toque em <b>Criar meu bot</b>, aqui embaixo.</>,
              <>Escolha o nome e o @ do bot. O @ precisa terminar em <b>bot</b>.</>,
              <>Confirme no Telegram. Você volta sozinho para o painel para finalizar.</>,
            ].map((t, i) => (
              <li key={i} className="flex items-start gap-3 p-3 text-sm">
                <span className="shrink-0 w-6 h-6 rounded-md bg-[#3b82f6] text-white text-xs font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="text-[#e4e4e7]">{t}</span>
              </li>
            ))}
          </ol>

          <p className="text-[11px] font-semibold tracking-wider text-[#3b82f6] mt-6 mb-2">BOM SABER</p>
          <ul className="rounded-lg border border-[#26262a] bg-[#16161a] divide-y divide-[#26262a] text-sm text-[#e4e4e7]">
            <li className="p-3">🛡️ O bot fica no seu nome: você é o dono dele no Telegram.</li>
            <li className="p-3">🔑 Sem token para copiar: o bot entra conectado sozinho.</li>
          </ul>

          {phase === "waiting" && (
            <div className="mt-6 rounded-lg border border-[#3b82f6]/30 bg-[#3b82f6]/10 p-3 text-sm flex items-center gap-3">
              <span className="w-4 h-4 border-2 border-[#3b82f6] border-t-transparent rounded-full animate-spin shrink-0" />
              <span>Esperando você confirmar a criação no Telegram…</span>
            </div>
          )}
          {(phase === "error" || phase === "outside") && (
            <div className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
              {phase === "outside" ? "Esta tela funciona só dentro do Telegram. Volte ao painel e toque em \"Abrir no Telegram\"." : error}
            </div>
          )}
        </>
      )}

      <div className="fixed inset-x-0 bottom-0 p-4 bg-[#0b0b0d]/95 border-t border-[#26262a]">
        {phase === "done" ? (
          <button
            type="button"
            onClick={() => returnUrl && goBackToPanel(returnUrl)}
            className="w-full h-12 rounded-md bg-[#3b82f6] hover:bg-[#2563eb] text-white font-semibold"
          >
            Finalizar no painel do WebGran
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCreate}
            disabled={phase === "preparing" || phase === "outside" || (phase === "error" && !codeRef.current)}
            className="w-full h-12 rounded-md bg-[#3b82f6] hover:bg-[#2563eb] text-white font-semibold disabled:opacity-50"
          >
            {phase === "preparing" ? "Abrindo…" : phase === "waiting" ? "Abrir de novo" : "Criar meu bot"}
          </button>
        )}
      </div>
    </main>
  );
}
