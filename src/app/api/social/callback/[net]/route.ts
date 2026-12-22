import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { decrypt } from "@/lib/encryption";
import { exchangeCode, isNetwork, SocialError } from "@/lib/social/networks";
import { saveAccount } from "@/lib/social/service";

const PAGE = "/seller/automacoes/redes-sociais";

/** Volta do login da rede: confere o pedido, guarda os tokens criptografados e volta para a tela. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ net: string }> }) {
  const { net } = await params;
  const q = req.nextUrl.searchParams;
  const back = (query: string) => {
    const res = NextResponse.redirect(new URL(`${PAGE}?${query}`, req.url));
    res.cookies.set("wg_social_oauth", "", { path: "/api/social", maxAge: 0 });
    return res;
  };
  if (!isNetwork(net)) return back("erro=rede");
  if (q.get("error")) return back(`erro=cancelado&rede=${net}`);

  let saved: { net: string; state: string; verifier: string; storeId: string; userId: string } | null = null;
  try {
    saved = JSON.parse(decrypt(req.cookies.get("wg_social_oauth")?.value || ""));
  } catch {
    saved = null;
  }
  const user = await getCurrentUser();
  const code = q.get("code");
  if (!saved || !user || saved.userId !== user.id || saved.net !== net || saved.state !== q.get("state") || !code) return back(`erro=expirou&rede=${net}`);

  try {
    const { tokens, profile } = await exchangeCode(net, code, saved.verifier);
    await saveAccount(saved.storeId, net, profile, tokens);
    return back(`conectado=${net}`);
  } catch (e) {
    if (!(e instanceof SocialError)) console.error(`[social] login ${net}:`, (e as Error)?.message);
    const msg = e instanceof SocialError ? e.message : "Não foi possível concluir o login.";
    return back(`erro=login&rede=${net}&msg=${encodeURIComponent(msg.slice(0, 200))}`);
  }
}
