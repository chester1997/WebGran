import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requireOwnerAccount } from "@/lib/bots/owner-guard";
import { listLinks } from "@/lib/integrations/links";
import { listBotOptions } from "@/lib/integrations/pages";
import { planGate } from "@/lib/plans/plan-page";
import SetupStoreClient from "../../SetupStoreClient";
import LinksClient from "./LinksClient";

export const metadata = { title: "Links de Traqueamento | WebGran" };

/** Integrações (em teste: só a conta proprietária). */
export default async function Page() {
  await connection();
  const user = await requireOwnerAccount();
  const locked = await planGate(user.id, "Links de Traqueamento");
  if (locked) return locked;
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;
  const [bots, links] = await Promise.all([listBotOptions(store.id), listLinks(store.id).catch(() => null)]);
  return <LinksClient bots={bots} links={links} />;
}
