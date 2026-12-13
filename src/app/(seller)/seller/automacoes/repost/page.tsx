import { connection } from "next/server";
import { getCurrentStore } from "@/lib/auth";
import { requireOwnerAccount } from "@/lib/bots/owner-guard";
import { getRepostState } from "@/lib/repost/service";
import SetupStoreClient from "../../SetupStoreClient";
import RepostClient from "./RepostClient";

/** Automações → Repost (fase de testes: exclusivo da conta proprietária). */
export default async function RepostPage() {
  await connection();
  await requireOwnerAccount();
  const store = await getCurrentStore();
  if (!store) return <SetupStoreClient />;

  const state = await getRepostState(store.id);
  return <RepostClient state={state} />;
}
