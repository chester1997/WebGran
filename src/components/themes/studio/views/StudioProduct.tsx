import React from "react";
import { accessInBot } from "@/lib/orders/access-scope";
import { db } from "@/db";
import { products, telegramBots, accesses, productVideos, clips } from "@/db/schema";
import { eq, and, ne, desc, asc } from "drizzle-orm";
import Link from "@/components/ui/PlainLink";
import { ArrowLeft, PackageX } from "lucide-react";
import { StudioProductClient } from "./StudioProductClient";
import { XdsProductClient } from "../../xds/XdsProductClient";
import { ProductVideoService } from "@/lib/videos/product-video-service";
import { BunnyStreamService } from "@/lib/bunny/stream";
import { getStoreBySlug } from "@/lib/store-cache";
import { getMiniAppSession } from "@/lib/telegram/session";
import { CatalogResolverService } from "@/lib/products/catalog-resolver";
import { inArray } from "drizzle-orm";
import { productShareUrl } from "@/lib/miniapp/product-share";
import { appBaseUrl } from "@/lib/telegram/platform-bot";

export async function StudioProduct({
  storeSlug,
  productSlug,
  originBotId: propOriginBotId,
  xds = false,
  v2 = false,
  brandName = null,
}: {
  storeSlug: string;
  productSlug: string;
  originBotId?: string | null;
  /** Tema XDs (Bot → Temas): mesma busca de dados, outra página */
  xds?: boolean;
  /** Tema V2 (em desenvolvimento): mesma página do XDs com o topo novo */
  v2?: boolean;
  /** Nome no alto da página do Tema V2 (Personalização do bot) */
  brandName?: string | null;
}) {
  const store = await getStoreBySlug(storeSlug);

  if (!store) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center text-white space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-500 shadow-xl">
          <PackageX className="w-8 h-8 text-zinc-500" />
        </div>
        <h2 className="text-xl font-bold">Loja Não Encontrada</h2>
        <p className="text-xs text-zinc-400 max-w-xs">
          A loja solicitada não está disponível no momento.
        </p>
      </div>
    );
  }

  const product = await db.query.products.findFirst({
    where: and(eq(products.storeId, store.id), eq(products.slug, productSlug)),
    with: {
      category: true
    }
  });

  if (!product || product.status !== "active") {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center text-white space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500 shadow-xl">
          <PackageX className="w-8 h-8 text-red-500" />
        </div>
        <h2 className="text-xl font-bold">Produto Indisponível</h2>
        <p className="text-xs text-zinc-400 max-w-xs">
          Este produto foi desativado ou não está mais à venda nesta loja.
        </p>
        <Link
          href={`/miniapp/${storeSlug}`}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs shadow-lg shadow-red-600/30 transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar ao Catálogo</span>
        </Link>
      </div>
    );
  }

  // Concurrently fetch secondary data: bot username & recommendation candidates & user session access
  const session = await getMiniAppSession();
  const effectiveBotId = propOriginBotId || session?.originBotId || null;

  // As duas consultas de visibilidade são independentes: rodam juntas (uma ida ao banco a menos)
  const [isVisible, visibleProductIds] = await Promise.all([
    CatalogResolverService.isProductVisible(product.id, store.id, effectiveBotId),
    CatalogResolverService.getVisibleProductIds(store.id, effectiveBotId),
  ]);

  if (!isVisible) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center text-white space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-500 shadow-xl">
          <PackageX className="w-8 h-8 text-zinc-500" />
        </div>
        <h2 className="text-xl font-bold">Produto Indisponível neste Bot</h2>
        <p className="text-xs text-zinc-400 max-w-xs">
          Este produto não está disponível no catálogo deste bot.
        </p>
        <Link
          href={`/miniapp/${storeSlug}`}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs shadow-lg transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar ao Catálogo</span>
        </Link>
      </div>
    );
  }

  const candidateIds = visibleProductIds.filter(id => id !== product.id);

  const [firstBot, sameCategoryProducts, storeProducts, accessRecord] = await Promise.all([
    effectiveBotId
      ? db.query.telegramBots.findFirst({
        where: and(eq(telegramBots.id, effectiveBotId), eq(telegramBots.storeId, store.id))
      })
      : db.query.telegramBots.findFirst({
        where: eq(telegramBots.storeId, store.id)
      }),
    product.categoryId && candidateIds.length > 0
      ? db.query.products.findMany({
        where: and(
          eq(products.storeId, store.id),
          eq(products.categoryId, product.categoryId),
          eq(products.status, 'active'),
          inArray(products.id, candidateIds)
        ),
        limit: 10
      })
      : Promise.resolve([]),
    candidateIds.length > 0
      ? db.query.products.findMany({
        where: and(
          eq(products.storeId, store.id),
          eq(products.status, 'active'),
          inArray(products.id, candidateIds)
        ),
        orderBy: [desc(products.createdAt)],
        limit: 12
      })
      : Promise.resolve([]),
    session?.customerId
      ? db.query.accesses.findFirst({
        where: and(
          eq(accesses.storeId, store.id),
          eq(accesses.customerId, session.customerId),
          eq(accesses.productId, product.id),
          eq(accesses.status, 'ACTIVE'),
          // Liberação só no bot onde comprou
          accessInBot(effectiveBotId)
        )
      })
      : Promise.resolve(null),
  ]);

  // Combine recommendations (same category first, filled up to 10 items without duplicates)
  const existingIds = new Set<string>([product.id]);
  const recommendedProducts: any[] = [];

  for (const p of sameCategoryProducts) {
    if (!existingIds.has(p.id) && recommendedProducts.length < 10) {
      existingIds.add(p.id);
      recommendedProducts.push(p);
    }
  }

  for (const p of storeProducts) {
    if (!existingIds.has(p.id) && recommendedProducts.length < 10) {
      existingIds.add(p.id);
      recommendedProducts.push(p);
    }
  }

  const botUsername = firstBot?.username || null;
  const shareUrl = await productShareUrl(firstBot, product, `${appBaseUrl()}/miniapp/${store.slug}/product/${product.slug}`);
  const now = new Date();
  const hasAccess = Boolean(accessRecord && (!accessRecord.expiresAt || new Date(accessRecord.expiresAt) > now));

  if (xds) {
    // Trailer = clip ligado ao produto; entrega = vídeos do produto (só nome e duração até a compra)
    const [trailerClip, videoList] = await Promise.all([
      db.query.clips.findFirst({
        where: and(eq(clips.storeId, store.id), eq(clips.productId, product.id), eq(clips.status, "READY"), eq(clips.isActive, true)),
        orderBy: [asc(clips.position)],
        columns: { bunnyVideoId: true },
      }).catch(() => null),
      product.deliveryType === "product_video"
        ? ProductVideoService.listProductVideos(store.id, product.id, true).catch(() => [])
        : Promise.resolve([]),
    ]);
    return (
      <XdsProductClient
        storeSlug={storeSlug}
        variant={v2 ? "v2" : "xds"}
        brandName={brandName || firstBot?.displayName?.trim() || store.name}
        product={{
          id: product.id,
          slug: product.slug,
          title: product.title,
          description: product.description,
          shortDescription: product.shortDescription,
          coverUrl: product.coverUrl,
          bannerUrl: product.bannerUrl,
          price: Number(product.price),
          badge: product.badge,
          duration: product.duration,
          deliveryType: product.deliveryType,
          category: product.category ? { name: product.category.name } : null,
        }}
        hasAccess={hasAccess}
        accessId={accessRecord?.id || null}
        botUsername={botUsername}
        shareUrl={shareUrl}
        episodes={(videoList as any[])
          .filter((v) => v.status === "READY" && v.active)
          .map((v) => ({ id: v.id, title: v.title, durationSeconds: v.durationSeconds ?? null, season: Number(v.season) || 1 }))}
        trailer={
          trailerClip
            ? {
                playbackUrl: BunnyStreamService.getPlaybackUrl(trailerClip.bunnyVideoId),
                directUrl: BunnyStreamService.getDirectStreamUrl(trailerClip.bunnyVideoId, "360p"),
              }
            : null
        }
        suggestions={recommendedProducts.map((p) => ({ id: p.id, slug: p.slug, title: p.title, coverUrl: p.coverUrl, price: Number(p.price) }))}
      />
    );
  }

  return (
    <StudioProductClient
      storeSlug={storeSlug}
      product={{
        ...product,
        price: Number(product.price),
        compareAtPrice: product.compareAtPrice ? Number(product.compareAtPrice) : null,
      }}
      hasAccess={hasAccess}
      accessId={accessRecord?.id || null}
      botUsername={botUsername}
        shareUrl={shareUrl}
      recommendedProducts={recommendedProducts.map(p => ({
        ...p,
        price: Number(p.price)
      }))}
    />
  );
}
