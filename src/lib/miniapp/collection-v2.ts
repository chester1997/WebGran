import { sql } from "drizzle-orm";
import { db } from "@/db";
import { sanitizeCollectionV2, type CollectionV2Data } from "./collection-v2-shared";

export * from "./collection-v2-shared";

type Rows = Record<string, unknown>[];
const rowsOf = (res: unknown): Rows => {
  const r = res as { rows?: unknown };
  return (Array.isArray(r?.rows) ? r.rows : Array.isArray(res) ? res : []) as Rows;
};

/** Lê a Coleção V2 de vários carrosséis. Sem a coluna (migration não rodada) devolve vazio. */
export async function readCollectionV2(ids: string[]): Promise<Map<string, CollectionV2Data>> {
  const out = new Map<string, CollectionV2Data>();
  if (ids.length === 0) return out;
  try {
    const res = await db.execute(
      sql`SELECT id, collection_v2 FROM product_carousels WHERE id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`
    );
    for (const row of rowsOf(res)) {
      if (row.collection_v2) out.set(String(row.id), sanitizeCollectionV2(row.collection_v2));
    }
  } catch {
    // coluna ainda não existe
  }
  return out;
}

/** Grava a Coleção V2 de um carrossel. Devolve false se a coluna ainda não existe. */
export async function writeCollectionV2(carouselId: string, data: CollectionV2Data | null): Promise<boolean> {
  try {
    const json = data ? JSON.stringify(sanitizeCollectionV2(data)) : null;
    await db.execute(sql`UPDATE product_carousels SET collection_v2 = ${json}::jsonb WHERE id = ${carouselId}`);
    return true;
  } catch {
    return false;
  }
}
