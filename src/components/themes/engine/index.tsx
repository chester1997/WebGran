import React, { ReactNode } from "react";
import { themeMark, usesXdsScreens } from "@/lib/miniapp/theme-ids";
import { natalOnForStore } from "@/lib/miniapp/natal";
import { db } from "@/db";
import { stores } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getThemeConfig } from "./registry";

import { StudioLayout } from "../studio/StudioLayout";
import { StudioHome } from "../studio/views/StudioHome";
import { StudioSearch } from "../studio/views/StudioSearch";
import { StudioCart } from "../studio/views/StudioCart";
import { StudioAccesses } from "../studio/views/StudioAccesses";
import { StudioProfile } from "../studio/views/StudioProfile";

import { getStoreBySlug } from "@/lib/store-cache";
import { getEffectiveBotAppearance } from "@/lib/miniapp/bot-appearance";
import { XdsHome } from "../xds/XdsHome";
import { MiniAppThemeMarker } from "../xds/MiniAppTheme";

async function getResolvedThemeSlug(storeSlug: string) {
  const store = await getStoreBySlug(storeSlug);
  const themeSlug = store?.theme?.slug || null;
  const config = getThemeConfig(themeSlug);
  return config.slug;
}

export async function ThemeEngineLayout({ storeSlug, children }: { storeSlug: string, children: ReactNode }) {
  const theme = await getResolvedThemeSlug(storeSlug);
  
  if (theme === 'studio') {
    return <StudioLayout storeSlug={storeSlug}>{children}</StudioLayout>;
  }
  // Fallback if we add more themes in the future
  return <StudioLayout storeSlug={storeSlug}>{children}</StudioLayout>;
}

export async function ThemeEngineHome({ storeSlug, originBotId }: { storeSlug: string; originBotId?: string | null }) {
  const theme = await getResolvedThemeSlug(storeSlug);
  // Personalização do bot (fora do cache da Home: muda na hora quando o vendedor salva).
  // Sem personalização (todas as lojas fora do teste) = null, e a Home fica exatamente como antes.
  const store = await getStoreBySlug(storeSlug);
  const look = store ? await getEffectiveBotAppearance(store.id, originBotId) : null;
  const appearance = look && (look.displayName || look.logoUrl || look.accentColor) ? { displayName: look.displayName, logoUrl: look.logoUrl, accentColor: look.accentColor } : null;
  // Tema do Mini App escolhido em Bot → Temas (em teste: só bots da conta proprietária; demais = null)
  const botTheme = look?.theme || null;
  const natal = !botTheme && (await natalOnForStore(store));
  const marker = <MiniAppThemeMarker storeSlug={storeSlug} theme={themeMark(botTheme, natal)} />;
  if (usesXdsScreens(botTheme)) {
    return (
      <>
        {marker}
        <XdsHome storeSlug={storeSlug} originBotId={originBotId} brandName={look?.displayName || null} brandLogoUrl={look?.logoUrl || null} accentColor={look?.accentColor || null} variant={botTheme === "v2" ? "v2" : "xds"} />
      </>
    );
  }
  return (
    <>
      {marker}
      <StudioHome storeSlug={storeSlug} originBotId={originBotId} appearance={appearance} natal={natal} />
    </>
  );
}

export async function ThemeEngineSearch({ storeSlug, q, originBotId }: { storeSlug: string; q: string; originBotId?: string | null }) {
  const theme = await getResolvedThemeSlug(storeSlug);
  if (theme === 'studio') return <StudioSearch storeSlug={storeSlug} q={q} originBotId={originBotId} />;
  return <StudioSearch storeSlug={storeSlug} q={q} originBotId={originBotId} />;
}

export async function ThemeEngineCart({ storeSlug, originBotId }: { storeSlug: string; originBotId?: string | null }) {
  // Aberto direto com o bot no link: marca o tema desse bot (sem bot, mantém o que a Home marcou)
  let marker: ReactNode = null;
  if (originBotId) {
    const store = await getStoreBySlug(storeSlug);
    const look = store ? await getEffectiveBotAppearance(store.id, originBotId) : null;
    marker = <MiniAppThemeMarker storeSlug={storeSlug} theme={themeMark(look?.theme || null, await natalOnForStore(store))} />;
  }
  return (
    <>
      {marker}
      <StudioCart storeSlug={storeSlug} />
    </>
  );
}

export async function ThemeEngineAccesses({ storeSlug }: { storeSlug: string }) {
  const theme = await getResolvedThemeSlug(storeSlug);
  if (theme === 'studio') return <StudioAccesses storeSlug={storeSlug} />;
  return <StudioAccesses storeSlug={storeSlug} />;
}

export async function ThemeEngineFavorites({ storeSlug }: { storeSlug: string }) {
  const theme = await getResolvedThemeSlug(storeSlug);
  if (theme === 'studio') {
    const { StudioFavorites } = await import("../studio/views/StudioFavorites");
    return <StudioFavorites storeSlug={storeSlug} />;
  }
  const { StudioFavorites } = await import("../studio/views/StudioFavorites");
  return <StudioFavorites storeSlug={storeSlug} />;
}

export async function ThemeEngineProfile({ storeSlug }: { storeSlug: string }) {
  const theme = await getResolvedThemeSlug(storeSlug);
  if (theme === 'studio') return <StudioProfile storeSlug={storeSlug} />;
  return <StudioProfile storeSlug={storeSlug} />;
}

export async function ThemeEngineProduct({ storeSlug, productSlug, originBotId }: { storeSlug: string; productSlug: string; originBotId?: string | null }) {
  // Tema XDs do bot (Bot → Temas): página do produto no estilo do tema
  const xdsStore = await getStoreBySlug(storeSlug);
  const look = xdsStore ? await getEffectiveBotAppearance(xdsStore.id, originBotId).catch(() => null) : null;
  if (usesXdsScreens(look?.theme)) {
    const { StudioProduct } = await import("../studio/views/StudioProduct");
    return (
      <>
        {/* Link direto para o produto (sem passar pela Home): aplica o tema do bot */}
        {originBotId && <MiniAppThemeMarker storeSlug={storeSlug} theme={themeMark(look?.theme, false)} />}
        <StudioProduct storeSlug={storeSlug} productSlug={productSlug} originBotId={originBotId} xds v2={look?.theme === "v2"} brandName={look?.displayName || null} />
      </>
    );
  }
  const theme = await getResolvedThemeSlug(storeSlug);
  if (theme === 'studio') {
    const { StudioProduct } = await import("../studio/views/StudioProduct");
    return (
      <>
        {/* Link direto para o produto (sem passar pela Home): aplica o visual do Padrão */}
        {originBotId && !look?.theme && <MiniAppThemeMarker storeSlug={storeSlug} theme={themeMark(null, await natalOnForStore(xdsStore))} />}
        <StudioProduct storeSlug={storeSlug} productSlug={productSlug} originBotId={originBotId} />
      </>
    );
  }
  const { StudioProduct } = await import("../studio/views/StudioProduct");
  return <StudioProduct storeSlug={storeSlug} productSlug={productSlug} originBotId={originBotId} />;
}

export async function ThemeEngineCategory({ storeSlug, categorySlug, originBotId }: { storeSlug: string; categorySlug: string; originBotId?: string | null }) {
  const theme = await getResolvedThemeSlug(storeSlug);
  if (theme === 'studio') {
    const { StudioCategory } = await import("../studio/views/StudioCategory");
    return <StudioCategory storeSlug={storeSlug} categorySlug={categorySlug} originBotId={originBotId} />;
  }
  const { StudioCategory } = await import("../studio/views/StudioCategory");
  return <StudioCategory storeSlug={storeSlug} categorySlug={categorySlug} originBotId={originBotId} />;
}

export async function ThemeEngineClips({ storeSlug }: { storeSlug: string }) {
  const theme = await getResolvedThemeSlug(storeSlug);
  if (theme === 'studio') {
    const { StudioClips } = await import("../studio/views/StudioClips");
    return <StudioClips storeSlug={storeSlug} />;
  }
  const { StudioClips } = await import("../studio/views/StudioClips");
  return <StudioClips storeSlug={storeSlug} />;
}

