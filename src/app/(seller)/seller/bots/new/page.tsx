import { Suspense } from "react";
import { connection } from "next/server";
import { requirePlatformV2Account } from "@/lib/bots/owner-guard";
import NewBotClient from "./NewBotClient";
import { planLocks } from "@/lib/plans/plan-service";
import { platformBotConfig } from "@/lib/telegram/platform-bot";

export default async function NewBotPage() {
  await connection();
  const user = await requirePlatformV2Account();

  return (
    <Suspense fallback={<div className="p-8 text-zinc-400 text-sm">Carregando assistente de conexão...</div>}>
      <NewBotClient allowPadrao={!(await planLocks(user.id, "flows"))} managedCreation={platformBotConfig().ready} />
    </Suspense>
  );
}
