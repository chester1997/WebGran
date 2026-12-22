import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getCurrentUser, getCurrentStore } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { encrypt } from "@/lib/encryption";
import { authorizeUrl, isNetwork, pkce, readyNetworks } from "@/lib/social/networks";

const PAGE = "/seller/automacoes/redes-sociais";

/** Abre o login da rede. Redes sociais: em teste, só a conta proprietária. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ net: string }> }) {
  const { net } = await params;
  const back = (q: string) => NextResponse.redirect(new URL(`${PAGE}?${q}`, req.url));
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (!isOwnerUser(user) || !isNetwork(net)) return NextResponse.redirect(new URL("/seller", req.url));
  if (!(await readyNetworks()).includes(net)) return back(`erro=app&rede=${net}`);
  const store = await getCurrentStore();
  if (!store) return back("erro=loja");

  const state = crypto.randomBytes(24).toString("base64url");
  const { verifier, challenge } = pkce();
  const res = NextResponse.redirect(await authorizeUrl(net, state, challenge));
  // O retorno confere o state e usa o verifier: ficam num cookie criptografado, válido por 10 minutos
  res.cookies.set("wg_social_oauth", encrypt(JSON.stringify({ net, state, verifier, storeId: store.id, userId: user.id })), {
    httpOnly: true,
    secure: req.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/api/social",
    maxAge: 600,
  });
  return res;
}
