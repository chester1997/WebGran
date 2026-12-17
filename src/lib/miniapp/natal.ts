import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { NATAL_ON } from "./theme-ids";

const key = (storeId: string) => `natal_off:${storeId}`;

/** O Natal aparece no tema Padrão desta loja? Só a conta proprietária pode desligar; nas outras vale NATAL_ON. */
export async function natalOnForStore(store: { id: string; ownerId: string | null } | null | undefined): Promise<boolean> {
  if (!NATAL_ON || !store?.ownerId || !isOwnerUser({ id: store.ownerId })) return NATAL_ON;
  try {
    const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, key(store.id))).limit(1);
    return row?.value !== "1";
  } catch (e) {
    console.warn("[natal] leitura:", (e as Error)?.message);
    return NATAL_ON;
  }
}

export async function setNatalForStore(storeId: string, on: boolean): Promise<void> {
  const value = on ? "0" : "1";
  await db.insert(systemSettings).values({ key: key(storeId), value }).onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
}
