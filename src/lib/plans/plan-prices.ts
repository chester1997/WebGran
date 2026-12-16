import { sql } from "drizzle-orm";
import { rows } from "@/lib/integrations/db-util";
import { PLAN_PRICE_CENTS, planPriceError, type PlanPrices } from "./plans";

const KEY = "plan_prices";

/** Preços em vigor do Start e do Pro: os do admin ou, se nunca mudaram, os padrões. Erro no banco é lançado, para nunca cobrar valor errado. */
export async function getPlanPrices(): Promise<PlanPrices> {
  const [r] = await rows(sql`SELECT value FROM system_settings WHERE key = ${KEY}`);
  if (!r) return PLAN_PRICE_CENTS;
  const v = JSON.parse(String(r.value)) as { start: number; pro: number };
  const error = planPriceError(v.start, v.pro);
  if (error) throw new Error(`Preços dos planos inválidos no banco: ${error}`);
  return { free: 0, start: v.start, pro: v.pro };
}

export async function savePlanPrices(start: number, pro: number): Promise<void> {
  await rows(sql`
    INSERT INTO system_settings (key, value) VALUES (${KEY}, ${JSON.stringify({ start, pro })})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`);
}
