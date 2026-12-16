import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requirePlatformV2Account } from "@/lib/bots/owner-guard";
import { listWebhooks } from "@/lib/integrations/pages";
import { planGate } from "@/lib/plans/plan-page";
import SetupStoreClient from "../../SetupStoreClient";
import WebhooksClient from "./WebhooksClient";

export const metadata = { title: "Webhooks | WebGran" };

/** Integrações (em teste: só a conta proprietária). */
export default async function Page() {
  await connection();
  const user = await requirePlatformV2Account();
  const locked = await planGate(user.id, "Webhooks");
  if (locked) return locked;
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;
  const webhooks = await listWebhooks(store.id).catch(() => null);
  return <WebhooksClient webhooks={webhooks} />;
}
