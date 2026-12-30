import React from "react";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { stores, products, categories, banners, telegramBots, productCarousels } from "@/db/schema";
import { eq, desc, and, asc, inArray, isNull, or } from "drizzle-orm";
import { HeroBanner } from "../components/HeroBanner";
import { ProductCarousel } from "../components/ProductCarousel";
import { TopTenCarousel } from "../components/TopTenCarousel";
import { carouselIdsBeforeRanking } from "@/lib/miniapp/ranking-slot";
import Link from "@/components/ui/PlainLink";
import { StudioHeader } from "../components/StudioHeader";
import { StudioBrandHeader } from "../components/StudioBrandHeader";
import { MiniAppAccent } from "../components/MiniAppAccent";
import { CarouselIconRenderer } from "@/lib/carousel-icons";

import { decrypt } from "@/lib/encryption";
import { TelegramBotService } from "@/lib/telegram/bot";

import { Category3DPopoutCard } from "../components/Category3DPopoutCard";
import { CategoryIconCard } from "../components/CategoryIconCard";
import { ComboService } from "@/lib/combos/combo-service";
import { CombosCarousel } from "../components/CombosCarousel";

import { NatalDefs, NatalFooter, NatalNavSnow } from "../../natal/NatalParts";
import { NatalSnow } from "../../natal/NatalSnow";
import { getStoreBySlug } from "@/lib/store-cache";
import { CatalogResolverService } from "@/lib/products/catalog-resolver";

export interface HomeAppearance {
  displayName: string | null;
  logoUrl: string | null;
  accentColor: string | null;
}

export async function StudioHome({ storeSlug, originBotId, appearance = null, natal = false }: { storeSlug: string; originBotId?: string | null; appearance?: HomeAppearance | null; /** Tema Natal (Bot → Temas) */ natal?: boolean }) {
  "use cache";
  cacheLife("minutes");
  cacheTag(`store-home-${storeSlug}-${originBotId || "web"}`);

  const store = await getStoreBySlug(storeSlug);

  if (!store) return null;

  const visibleProductIds = await CatalogResolverService.getVisibleProductIds(store.id, originBotId);
  const visibleSet = new Set(visibleProductIds);
  // Carrosséis da loja toda (bot_id vazio) + os do bot que abriu o Mini App
  const botScope = originBotId
    ? or(isNull(productCarousels.botId), eq(productCarousels.botId, originBotId))
    : isNull(productCarousels.botId);

  const [
    storeBanners,
    rankingCarousel,
    standardCarousels,
    activeBot,
    activeCombos
  ] = await Promise.all([
    db.query.banners.findMany({
      where: and(eq(banners.storeId, store.id), eq(banners.status, 'active')),
      orderBy: [asc(banners.position), desc(banners.createdAt)],
      limit: 5
    }),
    // Top 15: o do bot (quando houver) ou o da loja toda
    db.query.productCarousels.findFirst({
      where: and(
        eq(productCarousels.storeId, store.id),
        eq(productCarousels.isRanking, true),
        eq(productCarousels.status, 'active'),
        botScope
      ),
      orderBy: [asc(productCarousels.botId)], // ASC = NULLS LAST: o do bot vem antes
      with: {
        items: {
          orderBy: (items, { asc, desc }) => [asc(items.position), desc(items.createdAt)],
          with: {
            product: true
          }
        }
      }
    }),
    db.query.productCarousels.findMany({
      where: and(
        eq(productCarousels.storeId, store.id),
        eq(productCarousels.isRanking, false),
        eq(productCarousels.status, 'active'),
        botScope
      ),
      orderBy: [asc(productCarousels.position), desc(productCarousels.createdAt)],
      with: {
        items: {
          orderBy: (items, { asc, desc }) => [asc(items.position), desc(items.createdAt)],
          with: {
            product: true
          }
        }
      }
    }),
    originBotId
      ? db.query.telegramBots.findFirst({
          where: and(eq(telegramBots.id, originBotId), eq(telegramBots.storeId, store.id)),
        })
      : db.query.telegramBots.findFirst({
          where: eq(telegramBots.storeId, store.id),
        }),
    ComboService.getActiveCombos(store.id)
  ]);

  const rankingProducts = rankingCarousel?.items
    ?.map(i => i.product)
    .filter(p => p && p.status === 'active' && visibleSet.has(p.id)) || [];

  const filteredStandardCarousels = standardCarousels
    .map(c => ({
      ...c,
      items: c.items.filter(i => i.product && i.product.status === 'active' && visibleSet.has(i.product.id))
    }))
    .filter(c => c.items.length > 0);

  // Top 15 na posição escolhida pelo vendedor (padrão: antes dos carrosséis)
  const beforeRanking = await carouselIdsBeforeRanking(store.id, botScope, rankingCarousel?.position);
  const rankAt = filteredStandardCarousels.filter(c => beforeRanking.has(c.id)).length;

  let headerLogoUrl = activeBot?.photoUrl || store.logoUrl || null;

  if (!headerLogoUrl && activeBot?.tokenEncrypted) {
    try {
      const token = decrypt(activeBot.tokenEncrypted);
      const botService = new TelegramBotService(token);
      const fetchedPhoto = await botService.getProfilePhotoUrl();
      if (fetchedPhoto) {
        headerLogoUrl = fetchedPhoto;
        // Asynchronously update DB so future requests hit cache
        db.update(telegramBots)
          .set({ photoUrl: fetchedPhoto, updatedAt: new Date() })
          .where(eq(telegramBots.id, activeBot.id))
          .then(() => {})
          .catch(() => {});
      }
    } catch (e) {
      console.error("[StudioHome] Failed to auto-fetch bot photo:", e);
    }
  }

  // Fallbacks for default sections if no custom carousels created
  let recents: any[] = [];
  let bestSellers: any[] = [];

  if (filteredStandardCarousels.length === 0) {
    const allProducts = visibleProductIds.length > 0
      ? await db.query.products.findMany({
          where: and(
            eq(products.storeId, store.id),
            eq(products.status, 'active'),
            inArray(products.id, visibleProductIds)
          ),
          orderBy: [desc(products.createdAt)],
          limit: 20
        })
      : [];
    recents = allProducts.slice(0, 8);
    bestSellers = allProducts.slice(0, 5);
  }

  const rankingNode = rankingProducts.length > 0 ? (
          <TopTenCarousel 
            storeSlug={storeSlug} 
            title={rankingCarousel?.name || "Top 15 Hoje"} 
            products={rankingProducts} 
            indicatorType={rankingCarousel?.indicatorType as "BAR" | "ICON" | "NONE" || "ICON"}
            iconName={rankingCarousel?.iconName || "Trophy"}
            iconColor={rankingCarousel?.iconColor || "#FFD700"}
            natal={natal}
          />
  ) : null;

  return (
    <div className={natal ? "w-full min-h-[calc(100dvh-76px)] flex flex-col" : "w-full"} data-wg-natal={natal ? "" : undefined}>
      {natal && <NatalDefs />}
      {natal && <NatalSnow />}
      {natal && <NatalNavSnow />}
      {/* Search Header */}
      {appearance && <MiniAppAccent storeSlug={storeSlug} color={appearance.accentColor} />}
      {appearance ? (
        <StudioBrandHeader storeSlug={storeSlug} name={appearance.displayName || store.name} logoUrl={appearance.logoUrl} />
      ) : (
        <StudioHeader
          storeSlug={storeSlug}
          storeName={store.name}
          headerLogoUrl={headerLogoUrl}
        />
      )}

      {/* Main Hero Banners */}
      {storeBanners.length > 0 && (
        <HeroBanner 
          storeSlug={storeSlug} 
          banners={storeBanners} 
          intervalSeconds={store.bannerInterval || 5} 
        />
      )}

      <div className="relative z-20 mt-1 space-y-2">
        {/* Categories Section — Horizontal Scroll Row fitting 4 visible side-by-side */}
        {store.categories && store.categories.length > 0 && (
          <section className="w-full max-w-[460px] mx-auto py-1.5">
            <div className="flex items-center gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar px-4 scroll-smooth py-1">
              {store.categories.map((cat) => (
                <div key={cat.id} className="w-[76px] sm:w-[86px] shrink-0">
                  {store.categoryDisplayStyle === 'ICON' ? (
                    <CategoryIconCard
                      category={cat}
                      storeSlug={storeSlug}
                    />
                  ) : (
                    <Category3DPopoutCard
                      category={cat}
                      storeSlug={storeSlug}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Combos Promocionais Carousel */}
        {activeCombos.length > 0 && (
          <CombosCarousel combos={activeCombos} storeSlug={storeSlug} />
        )}

        {/* Editorial Ranking Carousel (Top 15) — antes de todos, ou na posição escolhida */}
        {(rankAt === 0 || filteredStandardCarousels.length === 0) && rankingNode}

        {/* Custom Standard Carousels configured by seller */}
        {filteredStandardCarousels.length > 0 ? (
          filteredStandardCarousels.map((carousel, carouselIdx) => {
            const carouselProductsList = carousel.items
              .map(i => i.product)
              .filter(p => p && p.status === 'active');
            
            if (carouselProductsList.length === 0) return null;

            return (
              <React.Fragment key={carousel.id}>
              {carouselIdx === rankAt && rankAt > 0 && rankingNode}
              <ProductCarousel 
                key={carousel.id} 
                title={carousel.name} 
                storeSlug={storeSlug} 
                products={carouselProductsList} 
                indicatorType={carousel.indicatorType as "BAR" | "ICON" | "NONE" || "BAR"}
                iconName={carousel.iconName}
                iconColor={carousel.iconColor}
                natal={natal}
              />
              </React.Fragment>
            );
          })
        ) : (
          /* Default Fallback Carousels if no custom carousel created */
          <>
            <ProductCarousel title="Mais Recentes" storeSlug={storeSlug} products={recents} indicatorType="BAR" natal={natal} />
            <ProductCarousel title="Mais Vendidos" storeSlug={storeSlug} products={bestSellers} indicatorType="BAR" natal={natal} />
          </>
        )}

        {/* Top 15 depois do último carrossel */}
        {rankAt > 0 && filteredStandardCarousels.length > 0 && rankAt >= filteredStandardCarousels.length && rankingNode}
      </div>
      {natal && <NatalFooter />}
    </div>
  );
}
