import { ThemeEngineCart } from "@/components/themes/engine";
import { connection } from "next/server";
import { getMiniAppSession } from "@/lib/telegram/session";
import { resolveSafeOriginBotContext } from "@/lib/telegram/bot-context";

export default async function MiniAppCart({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  try {
    const resolvedParams = await params;
    const query = await searchParams;
    // Aberto direto pelo link (ex.: recuperação de vendas com ?b=): usa o tema do bot, como a Home
    const urlBot = (query?.b || query?.botId) as string | undefined;
    const originBotId = urlBot
      ? (await resolveSafeOriginBotContext({ storeSlug: resolvedParams.slug, urlBotParam: urlBot, session: await getMiniAppSession() })).originBotId
      : null;
    return <ThemeEngineCart storeSlug={resolvedParams.slug} originBotId={originBotId} />;
  } catch (error: any) {
    console.error("[MiniAppCart Server Error]:", error);
    throw error;
  }
}
