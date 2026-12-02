import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { platformBotConfig, setupPlatformBot } from "@/lib/telegram/platform-bot";

// Configura o bot da plataforma (webhook + gerenciar bots). Chamar uma vez com
// "Authorization: Bearer <CRON_SECRET>" depois de cadastrar as variáveis na Vercel.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  const header = Buffer.from(req.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (header.length !== expected.length || !timingSafeEqual(header, expected)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (!platformBotConfig().ready) {
    return NextResponse.json(
      { error: "Faltam PLATFORM_BOT_TOKEN, PLATFORM_BOT_USERNAME ou PLATFORM_BOT_WEBHOOK_SECRET." },
      { status: 503 },
    );
  }
  try {
    return NextResponse.json({ ok: true, ...(await setupPlatformBot()) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error)?.message }, { status: 500 });
  }
}
