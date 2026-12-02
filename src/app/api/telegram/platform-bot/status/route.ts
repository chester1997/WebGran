import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl, findRequestByCode, telegramUserFromInitData } from "@/lib/telegram/platform-bot";

// Mini App /criar-bot: situação do pedido (o bot já chegou?) e o link de volta ao painel.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { initData?: string; code?: string };
  const tgUser = telegramUserFromInitData(String(body.initData || ""));
  if (!tgUser) return NextResponse.json({ ok: false, error: "Abra esta tela pelo Telegram." }, { status: 401 });

  const request = await findRequestByCode(String(body.code || ""));
  if (!request || (request.telegramUserId && request.telegramUserId !== tgUser.id)) {
    return NextResponse.json({ ok: false, error: "Link inválido." }, { status: 404 });
  }
  const done = request.status === "created" || request.status === "connected";
  return NextResponse.json({
    ok: true,
    status: request.status,
    bot: done ? { name: request.botName, username: request.botUsername } : null,
    returnUrl: done ? `${appBaseUrl()}/seller/bots/new?managed=${request.id}` : null,
  });
}
