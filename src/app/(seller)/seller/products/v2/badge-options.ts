import { PRODUCT_BADGE_OPTIONS } from "@/lib/product-badge";
import type { FieldOption } from "./FieldSelect";

/** Badges oficiais (os mesmos que a loja e o Mini App mostram), com a bolinha de cor. */
export const BADGE_FIELD_OPTIONS: FieldOption[] = PRODUCT_BADGE_OPTIONS.map((o) => ({
  value: o.value,
  label: o.value ? o.label : "Nenhum badge",
  dot:
    o.value === "br"
      ? "linear-gradient(135deg, #10b981 50%, #fbbf24 50%)"
      : o.value
        ? o.colorHex
        : undefined,
  hint: o.value && o.value !== "br" && !o.label.includes(o.colorName) ? o.colorName : undefined,
}));

/** Valores antigos do modal de edição (NEW, HOT, DUB...) que a vitrine não reconhecia. */
const LEGACY: Record<string, string> = {
  new: "lancamento",
  hot: "em_alta",
  dub: "dublado",
  leg: "legendado",
  featured: "",
  nacional: "br",
  "1temporada": "1_temporada",
  temporada_1: "1_temporada",
};

export function normalizeBadgeValue(v?: string | null): string {
  if (!v) return "";
  const n = v.toLowerCase().trim().replace(/\s+/g, "_");
  if (PRODUCT_BADGE_OPTIONS.some((o) => o.value === n)) return n;
  return LEGACY[n] ?? "";
}
