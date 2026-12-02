import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { platformBotConfig, handleManagedBotCreated, replyWithCreateButton } from "@/lib/telegram/platform-bot";

// Webhook do bot da plataforma: recebe a criação dos bots gerenciados e o /start.
export const maxDuration = 30;

function secretOk(received: string, expected: string) {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const { webhookSecret, ready } = platformBotConfig();
  if (!ready) return NextResponse.json({ ok: false }, { status: 503 });
  if (!secretOk(req.headers.get("x-telegram-bot-api-secret-token") || "", webhookSecret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let update: any;
  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    // Bot gerenciado criado (update próprio ou a mensagem de serviço)
    if (update?.managed_bot?.bot) {
      await handleManagedBotCreated(update.managed_bot.user, update.managed_bot.bot);
      return NextResponse.json({ ok: true });
    }
    const msg = update?.message;
    if (msg?.managed_bot_created?.bot) {
      await handleManagedBotCreated(msg.from, msg.managed_bot_created.bot);
      return NextResponse.json({ ok: true });
    }
    // /start <código>: responde com o botão do Mini App
    const text: string = typeof msg?.text === "string" ? msg.text : "";
    if (msg?.chat?.type === "private" && text.startsWith("/start")) {
      const code = text.split(/\s+/)[1];
      await replyWithCreateButton(msg.chat.id, code && /^[A-Za-z0-9_-]{8,64}$/.test(code) ? code : undefined);
    }
  } catch (err) {
    console.error("[platform-bot/webhook] Falhou:", (err as Error)?.message);
    // 500 faz o Telegram reenviar (o token pode não ter vindo na primeira tentativa)
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
