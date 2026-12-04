/** Tipos e períodos da página "Mais vendidos" (sem acesso ao banco: pode ir para o navegador). */
export type TopProductsPeriod = "today" | "7d" | "30d" | "90d" | "all";

export const TOP_PRODUCTS_PERIODS: { value: TopProductsPeriod; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
  { value: "90d", label: "90 dias" },
  { value: "all", label: "Tudo" },
];

export type TopProductRow = {
  productId: string;
  title: string;
  coverUrl: string | null;
  price: number;
  status: string;
  storeId: string;
  storeName: string;
  quantity: number;
  orders: number;
  buyers: number;
  revenue: number;
  lastSaleAt: string | null;
  /** Unidades no período anterior de mesmo tamanho (null em "Tudo") */
  previousQuantity: number | null;
};
