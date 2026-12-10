import { sql } from "drizzle-orm";
import { db } from "@/db";

export type Row = Record<string, unknown>;
export async function rows(query: ReturnType<typeof sql>): Promise<Row[]> {
  const res = (await db.execute(query)) as unknown as { rows?: unknown };
  return (Array.isArray(res?.rows) ? res.rows : Array.isArray(res) ? res : []) as Row[];
}
export const num = (v: unknown) => Number(v ?? 0) || 0;
export const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
