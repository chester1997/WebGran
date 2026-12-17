import { sql } from "drizzle-orm";
import { num, rows, type Row } from "@/lib/integrations/db-util";
import { ALL_FEATURES, type Plan, type PlanFeature } from "./plans";

/** jsonb chega como objeto ou como texto, conforme o driver. */
export function jsonList(v: unknown): string[] {
  const x = typeof v === "string" ? JSON.parse(v) : v;
  return Array.isArray(x) ? x.map(String) : [];
}
export const cleanFeatures = (v: unknown): PlanFeature[] => {
  const list = jsonList(v);
  return ALL_FEATURES.filter((f) => list.includes(f));
};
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
