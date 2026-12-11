import { ThemeEngineHome } from "@/components/themes/engine";
import { getMiniAppSession } from "@/lib/telegram/session";
import { resolveSafeOriginBotContext } from "@/lib/telegram/bot-context";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { products } from "@/db/schema";
import { and, eq, or } from "drizzle-orm";
import { getStoreBySlug } from "@/lib/store-cache";

export default async function MiniAppHome({ 
  params,
  searchParams
}: { 
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolvedParams = await params;
  const resolvedQuery = await searchParams;
  const session = await getMiniAppSession();

  const botContext = await resolveSafeOriginBotContext({
    storeSlug: resolvedParams.slug,
    urlBotParam: (resolvedQuery?.b || resolvedQuery?.botId) as string | undefined,
    session,
  });

  // Aberto por link de produto (t.me/bot?startapp=p_<produto>): vai direto para o produto, sem passar pela Home
  const start = String(resolvedQuery?.tgWebAppStartParam || resolvedQuery?.startapp || "");
  const m = /^p_([A-Za-z0-9_-]+)$/.exec(start);
  if (m) {
    const store = await getStoreBySlug(resolvedParams.slug);
    const key = m[1];
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);
    const product = store
      ? await db.query.products.findFirst({
          where: and(eq(products.storeId, store.id), isUuid ? or(eq(products.id, key), eq(products.slug, key)) : eq(products.slug, key)),
          columns: { slug: true },
        })
      : null;
    if (product?.slug) {
      redirect(`/miniapp/${resolvedParams.slug}/product/${encodeURIComponent(product.slug)}${botContext.originBotId ? `?b=${botContext.originBotId}` : ""}`);
    }
  }

  return <ThemeEngineHome storeSlug={resolvedParams.slug} originBotId={botContext.originBotId} />;
}
