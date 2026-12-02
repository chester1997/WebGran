import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { platformBotConfig, setupPlatformBot } from "@/lib/telegram/platform-bot";

// Configura o bot da plataforma (webhook + gerenciar bots). Chamar uma vez depois de
// cadastrar as variáveis na Vercel: abrindo no navegador logado como dono da plataforma,
// ou com "Authorization: Bearer <CRON_SECRET>".
function cronAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = Buffer.from(req.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return header.length === expected.length && timingSafeEqual(header, expected);
}

export async function GET(req: NextRequest) {
  let authorized = cronAuthorized(req);
  if (!authorized) {
    try {
      const { checkIsOwnerServer } = await import("@/lib/auth/owner-access");
      authorized = await checkIsOwnerServer();
    } catch {
      authorized = false;
    }
  }
  if (!authorized) {
    return NextResponse.json({ error: "Não autorizado. Abra este link logado na conta dona da plataforma." }, { status: 401 });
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
