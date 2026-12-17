import { sql } from "drizzle-orm";
import { num, rows, type Row } from "@/lib/integrations/db-util";
import { ALL_FEATURES, DEFAULT_FEATURES, type Plan, type PlanFeature } from "./plans";

/** jsonb chega como objeto ou como texto, conforme o driver. */
export function jsonList(v: unknown): string[] {
  const x = typeof v === "string" ? JSON.parse(v) : v;
  return Array.isArray(x) ? x.map(String) : [];
}
/**
 * Marca de plano salvo depois que existem os 13 recursos. Sem ela, o plano é antigo e só conhecia estes 5:
 * os outros já vinham liberados para todos, e assim continuam até o dono editar.
 */
const MARK = "v2";
const FIRST: PlanFeature[] = ["tracking", "links", "webhooks", "videos", "flows"];
export const cleanFeatures = (v: unknown): PlanFeature[] => {
  const list = jsonList(v);
  const old = !list.includes(MARK);
  return ALL_FEATURES.filter((f) => list.includes(f) || (old && !FIRST.includes(f) && DEFAULT_FEATURES.includes(f)));
};
export const packFeatures = (list: PlanFeature[]) => JSON.stringify([MARK, ...list]);

/** O que o Free libera fica em system_settings (não é um plano do catálogo). Nunca editado = tudo o que já é liberado. */
export const FREE_KEY = "plan_free_features";
export const freeFeaturesOf = (value: unknown): PlanFeature[] => (value ? cleanFeatures(value) : DEFAULT_FEATURES);
export async function getFreeFeatures(): Promise<PlanFeature[]> {
  const [r] = await rows(sql`SELECT value FROM system_settings WHERE key = ${FREE_KEY}`);
  return freeFeaturesOf(r?.value);
}
export const toPlan = (r: Row): Plan => ({
  id: String(r.id),
  name: String(r.name),
  description: String(r.description ?? ""),
  priceCents: num(r.price_cents),
  days: num(r.days),
  features: cleanFeatures(r.features),
  active: r.active === true,
});

/** Todos os planos pagos, do mais barato ao mais caro. Erro no banco é lançado, para nunca cobrar valor errado. */
export async function getPlans(): Promise<Plan[]> {
  return (await rows(sql`SELECT id, name, description, price_cents, days, features, active FROM plan_catalog ORDER BY price_cents::float8 / days, created_at`)).map(toPlan);
}
