"use client";

import { useEffect, useState } from "react";

/**
 * Bot do Mini App aberto agora. Cada bot da loja tem o seu carrinho e os seus favoritos.
 * Vem do `?b=` da URL (o bot abre o Mini App com ele) ou da autenticação do Telegram.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const key = (slug: string) => `wg_bot_${slug}`;
const EVENT = "wg-miniapp-bot";

export function readMiniAppBot(storeSlug: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("b");
    if (fromUrl && UUID.test(fromUrl)) {
      sessionStorage.setItem(key(storeSlug), fromUrl);
      return fromUrl;
    }
    const saved = sessionStorage.getItem(key(storeSlug));
    return saved && UUID.test(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** Guarda o bot confirmado pela autenticação do Telegram */
export function rememberMiniAppBot(storeSlug: string, botId: string | null | undefined) {
  if (typeof window === "undefined" || !botId || !UUID.test(botId)) return;
  try {
    if (sessionStorage.getItem(key(storeSlug)) === botId) return;
    sessionStorage.setItem(key(storeSlug), botId);
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { storeSlug, botId } }));
}

/** Chave de armazenamento do aparelho separada por bot (sem bot = chave antiga da loja) */
export function botScopedKey(base: string, storeSlug: string): string {
  const bot = readMiniAppBot(storeSlug);
  return bot ? `${base}_${bot}` : base;
}

export function useMiniAppBot(storeSlug: string): string | null {
  const [bot, setBot] = useState<string | null>(() => readMiniAppBot(storeSlug));
  useEffect(() => {
    setBot(readMiniAppBot(storeSlug));
    const onChange = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.storeSlug === storeSlug) setBot(d.botId);
    };
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [storeSlug]);
  return bot;
}
