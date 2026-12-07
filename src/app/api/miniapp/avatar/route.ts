import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { telegramBots } from "@/db/schema";
import { getMiniAppSession } from "@/lib/telegram/session";
import { decrypt } from "@/lib/encryption";
import { telegramFetch } from "@/lib/telegram/client";

/**
 * Foto de perfil do Telegram do cliente logado no Mini App (menu de baixo do Tema Star).
 *
 * O Telegram quase nunca manda a foto para o Mini App, então buscamos pelo bot da sessão
 * (getUserProfilePhotos + getFile) e devolvemos a imagem daqui — o token do bot nunca vai para o navegador.
 */
export async function GET() {
  const session = await getMiniAppSession();
  if (!session?.telegramId || !session.storeId) return new NextResponse(null, { status: 404 });

  try {
    const bot =
      (session.originBotId
        ? await db.query.telegramBots.findFirst({
            where: and(eq(telegramBots.id, session.originBotId), eq(telegramBots.storeId, session.storeId)),
            columns: { tokenEncrypted: true },
          })
        : null) ||
      (await db.query.telegramBots.findFirst({ where: eq(telegramBots.storeId, session.storeId), columns: { tokenEncrypted: true } }));
    if (!bot?.tokenEncrypted) return new NextResponse(null, { status: 404 });
    const token = decrypt(bot.tokenEncrypted);
    if (!token) return new NextResponse(null, { status: 404 });

    const photos = await telegramFetch<{ photos?: { file_id: string; width: number }[][] }>(token, "getUserProfilePhotos", {
      user_id: Number(session.telegramId),
      limit: 1,
    });
    const sizes = photos?.photos?.[0];
    if (!sizes?.length) return new NextResponse(null, { status: 404 });
    // Menor tamanho com pelo menos 160px (o círculo é pequeno)
    const pick = sizes.find((s) => s.width >= 160) || sizes[sizes.length - 1];
    const file = await telegramFetch<{ file_path?: string }>(token, "getFile", { file_id: pick.file_id });
    if (!file?.file_path) return new NextResponse(null, { status: 404 });

    const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
    if (!res.ok) return new NextResponse(null, { status: 404 });
    const body = await res.arrayBuffer();
    return new NextResponse(body, {
      headers: {
        "Content-Type": (res.headers.get("content-type") || "").startsWith("image/") ? (res.headers.get("content-type") as string) : "image/jpeg",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (e) {
    console.warn("[miniapp/avatar] foto indisponível:", (e as Error)?.message || e);
    return new NextResponse(null, { status: 404 });
  }
}
