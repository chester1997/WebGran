/** Uma aba da Coleção V2 (ex.: Pixar, Marvel). A 1ª aba é a própria coleção. */
export interface CollectionV2Tab {
  id: string;
  name: string;
  logoUrl: string | null;
  coverUrl: string | null;
  subtitle: string | null;
  productIds: string[];
}

/** Dados extras da Coleção V2, guardados em product_carousels.collection_v2 */
export interface CollectionV2Data {
  /** Logo no lugar do nome da coleção (imagem com fundo transparente) */
  logoUrl: string | null;
  /** Abas além da principal */
  tabs: CollectionV2Tab[];
}

export const COLLECTION_V2_MAX_TABS = 8;
export const COLLECTION_V2_MAX_PRODUCTS = 40;

const httpsUrl = (v: unknown) => {
  const s = String(v ?? "").trim();
  return /^https:\/\//i.test(s) ? s.slice(0, 1000) : null;
};
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;

/** Limpa o que vem do navegador (ou do banco) antes de usar */
export function sanitizeCollectionV2(input: unknown): CollectionV2Data {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rawTabs = Array.isArray(o.tabs) ? o.tabs : [];
  const tabs: CollectionV2Tab[] = rawTabs.slice(0, COLLECTION_V2_MAX_TABS).map((t, i) => {
    const r = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
    const ids = Array.isArray(r.productIds) ? r.productIds : [];
    return {
      id: text(r.id, 40) || `tab-${i}`,
      name: text(r.name, 40) || "",
      logoUrl: httpsUrl(r.logoUrl),
      coverUrl: httpsUrl(r.coverUrl),
      subtitle: text(r.subtitle, 60),
      productIds: [...new Set(ids.map((x) => String(x)).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, COLLECTION_V2_MAX_PRODUCTS),
    };
  });
  return { logoUrl: httpsUrl(o.logoUrl), tabs: tabs.filter((t) => t.name || t.logoUrl) };
}

