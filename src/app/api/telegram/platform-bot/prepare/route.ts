import { NextRequest, NextResponse } from "next/server";
import {
  findRequestByCode,
  prepareManagedBotButton,
  telegramUserFromInitData,
  platformBotConfig,
} from "@/lib/telegram/platform-bot";

// Mini App /criar-bot: prepara o botão nativo "Criar bot" para o usuário do Telegram.
export async function POST(req: NextRequest) {
  if (!platformBotConfig().ready) {
    return NextResponse.json({ ok: false, error: "Criação pelo Telegram indisponível." }, { status: 503 });
  }
  const body = (await req.json().catch(() => ({}))) as { initData?: string; code?: string; name?: string };
  const tgUser = telegramUserFromInitData(String(body.initData || ""));
  if (!tgUser) return NextResponse.json({ ok: false, error: "Abra esta tela pelo Telegram." }, { status: 401 });

  const request = await findRequestByCode(String(body.code || ""));
  if (!request) {
    return NextResponse.json({ ok: false, error: "Link inválido. Gere outro no painel do WebGran." }, { status: 404 });
  }
  const res = await prepareManagedBotButton(request, tgUser.id, body.name);
  if (!res.ok) return NextResponse.json({ ok: false, error: res.error }, { status: 400 });
  return NextResponse.json({ ok: true, preparedId: res.preparedId });
}
