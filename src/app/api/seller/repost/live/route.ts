import { getCurrentStore } from "@/lib/auth";
import { verifyPlatformV2ActionAccess } from "@/lib/bots/owner-guard";
import { planLocks } from "@/lib/plans/plan-service";
import { getRepostState } from "@/lib/repost/service";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Situação do Repost para a tela acompanhar ao vivo (mesmas regras de acesso da página) */
export async function GET() {
  const auth = await verifyPlatformV2ActionAccess();
  if (!auth.authorized) return reply({ error: auth.error }, 403);
  if (await planLocks(auth.user.id, "repost")) return reply({ error: "Recurso fora do seu plano." }, 403);
  const store = await getCurrentStore();
  if (!store) return reply({ error: "Loja não encontrada." }, 404);
  return reply(await getRepostState(store.id));
}
