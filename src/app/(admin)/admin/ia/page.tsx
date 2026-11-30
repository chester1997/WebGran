import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { getAiSettings, listFreeModels, type FreeModel } from "@/lib/ai/openrouter";
import AdminAiClient from "./AdminAiClient";

export const metadata = { title: "IA | WebGran Admin", robots: { index: false, follow: false } };

export default async function AdminAiPage() {
  await connection();
  const user = await requireAdmin();
  if (!isOwnerUser(user)) redirect("/admin");

  const settings = await getAiSettings();
  let models: FreeModel[] = [];
  let modelsError: string | null = null;
  try {
    models = await listFreeModels();
  } catch (err) {
    modelsError = (err as Error)?.message || "Não foi possível listar os modelos.";
  }
  return <AdminAiClient settings={settings} models={models} modelsError={modelsError} />;
}
