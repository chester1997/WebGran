import React from "react";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { products, banners, telegramBots, productCarousels } from "@/db/schema";
import { eq, desc, and, asc, inArray, isNull, or } from "drizzle-orm";
import { getStoreBySlug } from "@/lib/store-cache";
import { CatalogResolverService } from "@/lib/products/catalog-resolver";
import { HeroBanner } from "../studio/components/HeroBanner";
import { MiniAppAccent } from "../studio/components/MiniAppAccent";
import { XdsHeader, XdsCategoryChips } from "./XdsHeader";
import { XdsFeatured, XdsPosterRow, XdsCollection, XdsTop15 } from "./XdsCards";
import { carouselIdsBeforeRanking } from "@/lib/miniapp/ranking-slot";
import { getProductBadge } from "@/lib/product-badge";
import { V2Header } from "../v2/V2Header";
import { V2RowArrows } from "../v2/V2RowArrows";
import { V2Featured, V2PosterRow, V2Top15, type V2Product } from "../v2/V2Cards";
import { V2Collection, type V2CollectionTab } from "../v2/V2Collection";
import { readCollectionV2 } from "@/lib/miniapp/collection-v2";

/**
 * Tela inicial do Tema XDs (Bot → Temas).
 * Usa os mesmos dados do tema Padrão: banners, categorias, Top 15 e carrosséis.
 * O estilo de cada carrossel (Destaque, cards pequenos/grandes, Coleção) vem de Carrosséis.
 */
export async function XdsHome({
  storeSlug,
  originBotId,
  brandName,
  brandLogoUrl,
  accentColor,
  variant = "xds",
}: {
  storeSlug: string;
  originBotId?: string | null;
  brandName: string | null;
  brandLogoUrl: string | null;
  accentColor: string | null;
  /** "v2": Tema V2 (em desenvolvimento) — mesmos dados, outro visual */
  variant?: "xds" | "v2";
}) {
  "use cache";
  cacheLife("minutes");
  cacheTag(`store-home-${storeSlug}-${originBotId || "web"}`);

  const store = await getStoreBySlug(storeSlug);
  if (!store) return null;

  const botScope = originBotId ? or(isNull(productCarousels.botId), eq(productCarousels.botId, originBotId)) : isNull(productCarousels.botId);
  const visibleProductIds = await CatalogResolverService.getVisibleProductIds(store.id, originBotId);
  const visibleSet = new Set(visibleProductIds);

  const [storeBanners, carousels, activeBot] = await Promise.all([
    db.query.banners.findMany({
      where: and(eq(banners.storeId, store.id), eq(banners.status, "active")),
      orderBy: [asc(banners.position), desc(banners.createdAt)],
      limit: 5,
    }),
    db.query.productCarousels.findMany({
      where: and(
        eq(productCarousels.storeId, store.id),
        eq(productCarousels.status, "active"),
        // Carrosséis da loja toda (bot_id vazio) + os deste bot
        botScope
      ),
      orderBy: [asc(productCarousels.position), desc(productCarousels.createdAt)],
      with: { items: { orderBy: (items, { asc, desc }) => [asc(items.position), desc(items.createdAt)], with: { product: true } } },
    }),
    originBotId
      ? db.query.telegramBots.findFirst({ where: and(eq(telegramBots.id, originBotId), eq(telegramBots.storeId, store.id)), columns: { photoUrl: true, displayName: true } })
      : null,
  ]);

  // Categoria (subtítulo), etiqueta e sinopse: usados pelos cards do Tema V2
  const catNames = new Map((store.categories || []).map((c) => [c.id, c.name] as const));
  const toCard = (p: typeof products.$inferSelect): V2Product => {
    const synopsis = (p.shortDescription || p.description || "").replace(/\s+/g, " ").trim();
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      coverUrl: p.coverUrl,
      bannerUrl: p.bannerUrl,
      price: p.price,
      subtitle: (p.categoryId && catNames.get(p.categoryId)) || null,
      tag: getProductBadge(p.badge)?.label.replace(/\s*\(.*\)$/, "") || null,
      synopsis: synopsis ? synopsis.slice(0, 220) : null,
    };
  };
  const toProducts = (items: { product: typeof products.$inferSelect | null }[]): V2Product[] =>
    items
      .map((i) => i.product)
      .filter((p): p is typeof products.$inferSelect => Boolean(p && p.status === "active" && visibleSet.has(p.id)))
      .map(toCard);

  const ranking = carousels.find((c) => c.isRanking && c.botId) || carousels.find((c) => c.isRanking);
  const rankingProducts = ranking ? toProducts(ranking.items) : [];
  const standard = carousels
    .filter((c) => !c.isRanking)
    .map((c) => ({ ...c, list: toProducts(c.items) }))
    // Coleção V2 pode ter produtos só nas abas
    .filter((c) => c.list.length > 0 || (variant === "v2" && c.displayStyle === "collection_v2"));

  const featured = standard.filter((c) => c.displayStyle === "featured");
  const rows = standard.filter((c) => c.displayStyle !== "featured");

  // Top 15 na posição escolhida pelo vendedor (padrão: logo depois do Destaque)
  const beforeRanking = await carouselIdsBeforeRanking(store.id, botScope, ranking?.position);
  const rankAt = rows.filter((c) => beforeRanking.has(c.id)).length;

  // Sem carrosséis: mostra os mais recentes em cards pequenos e grandes
  let fallback: V2Product[] = [];
  if (rows.length === 0 && visibleProductIds.length > 0) {
    const recent = await db.query.products.findMany({
      where: and(eq(products.storeId, store.id), eq(products.status, "active"), inArray(products.id, visibleProductIds)),
      orderBy: [desc(products.createdAt)],
      limit: 16,
    });
    fallback = recent.map(toCard);
  }

  const name = brandName || activeBot?.displayName?.trim() || store.name;
  const logo = brandLogoUrl || activeBot?.photoUrl || store.logoUrl || null;
  const cats = (store.categories || []).map((c) => ({ id: c.id, name: c.name, slug: c.slug }));

  if (variant === "v2") {
    // Coleção V2: logo e abas (cada aba com o fundo, a logo, o texto e os produtos dela)
    const v2Collections = rows.filter((c) => c.displayStyle === "collection_v2");
    const colData = await readCollectionV2(v2Collections.map((c) => c.id));
    const tabIds = [...new Set([...colData.values()].flatMap((d) => d.tabs.flatMap((t) => t.productIds)))];
    const tabRows = tabIds.length > 0 ? await db.query.products.findMany({ where: inArray(products.id, tabIds) }) : [];
    const tabProducts = new Map(tabRows.filter((p) => p.status === "active" && visibleSet.has(p.id)).map((p) => [p.id, toCard(p)] as const));
    const collectionTabs = (c: (typeof rows)[number]): V2CollectionTab[] => {
      const d = colData.get(c.id);
      return [
        { key: c.id, title: c.name.trim() || "Todos", logoUrl: d?.logoUrl ?? null, coverUrl: c.coverImageUrl, subtitle: c.subtitle, products: c.list },
        ...(d?.tabs || []).map((t) => ({
          key: t.id,
          title: t.name,
          logoUrl: t.logoUrl,
          coverUrl: t.coverUrl,
          subtitle: t.subtitle,
          products: t.productIds.map((id) => tabProducts.get(id)).filter((p): p is V2Product => Boolean(p)),
        })),
      ];
    };
    const v2Top15 = rankingProducts.length > 0 ? <V2Top15 storeSlug={storeSlug} title={ranking?.name || "Top 15"} products={rankingProducts} /> : null;
    return (
      <div className="w-full pb-4 bg-[#0b0b0e] min-h-screen">
        <MiniAppAccent storeSlug={storeSlug} color={accentColor} />
        {/* Só o nome e a logo da Personalização (nada do cadastro do bot); sem nenhum dos dois, o nome da loja */}
        <V2Header
          storeSlug={storeSlug}
          name={brandName?.trim() || (brandLogoUrl ? "" : store.name)}
          logoUrl={brandLogoUrl || null}
          supportType={store.supportType}
          supportValue={store.supportValue}
        />
        <div className="pt-2">
          <XdsCategoryChips storeSlug={storeSlug} categories={cats} />
        </div>

        <div className="mt-4 space-y-7">
          {featured.length > 0
            ? featured.map((c) => <V2Featured key={c.id} storeSlug={storeSlug} products={c.list} seconds={c.autoplaySeconds || 5} />)
            : storeBanners.length > 0 && <HeroBanner storeSlug={storeSlug} banners={storeBanners} intervalSeconds={store.bannerInterval || 5} />}

          {rankAt === 0 && v2Top15}

          {rows.map((c, idx) => (
            <React.Fragment key={c.id}>
              {idx === rankAt && rankAt > 0 && v2Top15}
              {c.displayStyle === "collection_v2" ? (
                <V2Collection storeSlug={storeSlug} tabs={collectionTabs(c)} />
              ) : c.displayStyle === "collection" ? (
                <V2RowArrows>
                  <XdsCollection storeSlug={storeSlug} title={c.name} subtitle={c.subtitle} coverUrl={c.coverImageUrl} products={c.list} boxed />
                </V2RowArrows>
              ) : (
                <V2PosterRow storeSlug={storeSlug} title={c.name} products={c.list} size={c.displayStyle === "large" ? "large" : c.displayStyle === "glass" ? "glass" : c.displayStyle === "wide" ? "wide" : "small"} />
              )}
            </React.Fragment>
          ))}
          {rankAt > 0 && rankAt >= rows.length && v2Top15}

          {rows.length === 0 && fallback.length > 0 && (
            <>
              <V2PosterRow storeSlug={storeSlug} title="Novidades" products={fallback.slice(0, 8)} size="small" />
              <V2PosterRow storeSlug={storeSlug} title="Adicionados recentemente" products={fallback.slice(8)} size="large" />
            </>
          )}
        </div>
      </div>
    );
  }

  const top15 =
    rankingProducts.length > 0 ? (
      <XdsTop15 storeSlug={storeSlug} title={ranking?.name || "Top 15"} products={rankingProducts} badgeColor={ranking?.badgeColor || "#3B82F6"} />
    ) : null;

  return (
    <div className="w-full pb-4">
      <MiniAppAccent storeSlug={storeSlug} color={accentColor} />
      <XdsHeader storeSlug={storeSlug} name={name} logoUrl={logo} supportType={store.supportType} supportValue={store.supportValue} />
      <XdsCategoryChips storeSlug={storeSlug} categories={cats} />

      <div className="mt-4 space-y-7">
        {/* Destaque: cards grandes passando sozinhos (carrosséis marcados como Destaque) */}
        {featured.length > 0
          ? featured.map((c) => <XdsFeatured key={c.id} storeSlug={storeSlug} products={c.list} seconds={c.autoplaySeconds || 5} />)
          : storeBanners.length > 0 && <HeroBanner storeSlug={storeSlug} banners={storeBanners} intervalSeconds={store.bannerInterval || 5} />}

        {/* Top 15 com emblema */}
        {rankAt === 0 && top15}

        {/* Carrosséis na ordem definida pelo vendedor */}
        {rows.map((c, idx) => (
          <React.Fragment key={c.id}>
            {idx === rankAt && rankAt > 0 && top15}
            {c.displayStyle === "collection" || c.displayStyle === "collection_v2" ? (
              <XdsCollection storeSlug={storeSlug} title={c.name} subtitle={c.subtitle} coverUrl={c.coverImageUrl} products={c.list} />
            ) : (
              <XdsPosterRow storeSlug={storeSlug} title={c.name} products={c.list} size={c.displayStyle === "large" ? "large" : "small"} />
            )}
          </React.Fragment>
        ))}
        {rankAt > 0 && rankAt >= rows.length && top15}

        {rows.length === 0 && fallback.length > 0 && (
          <>
            <XdsPosterRow storeSlug={storeSlug} title="Novidades" products={fallback.slice(0, 8)} size="small" />
            <XdsPosterRow storeSlug={storeSlug} title="Adicionados recentemente" products={fallback.slice(8)} size="large" />
          </>
        )}
      </div>
    </div>
  );
}
