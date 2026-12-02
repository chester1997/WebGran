import { Suspense } from "react";
import { connection } from "next/server";
import { requirePlatformV2Account, isOwnerUser } from "@/lib/bots/owner-guard";
import NewBotClient from "./NewBotClient";
import { platformBotConfig } from "@/lib/telegram/platform-bot";

export default async function NewBotPage() {
  await connection();
  const user = await requirePlatformV2Account();

  return (
    <Suspense fallback={<div className="p-8 text-zinc-400 text-sm">Carregando assistente de conexão...</div>}>
      <NewBotClient allowPadrao={isOwnerUser(user)} managedCreation={platformBotConfig().ready && isOwnerUser(user)} />
    </Suspense>
  );
}
