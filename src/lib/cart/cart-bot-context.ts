import { AsyncLocalStorage } from "node:async_hooks";

/** Bot do carrinho na requisição atual (webhook do bot ou Mini App). Sem bot = carrinho antigo da loja. */
const cartBotStorage = new AsyncLocalStorage<{ botId: string | null }>();

export function currentCartBotId(): string | null {
  return cartBotStorage.getStore()?.botId || null;
}

/** Marca o bot do carrinho para o resto desta requisição */
export function enterCartBot(botId: string | null | undefined) {
  cartBotStorage.enterWith({ botId: botId || null });
}

/** Roda `fn` usando o carrinho do bot informado */
export function runWithCartBot<T>(botId: string | null | undefined, fn: () => T): T {
  return cartBotStorage.run({ botId: botId || null }, fn);
}
