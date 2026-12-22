import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requireOwnerAccount } from "@/lib/bots/owner-guard";
import { getSocialState } from "@/lib/social/service";
import SetupStoreClient from "../../SetupStoreClient";
import SocialClient from "./SocialClient";

export const metadata = { title: "Redes sociais | WebGran" };

/** Automações → Redes sociais (fase de testes: exclusivo da conta proprietária). */
export default async function SocialPage() {
  await connection();
  await requireOwnerAccount();
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;
  return <SocialClient state={await getSocialState(store.id)} />;
}
