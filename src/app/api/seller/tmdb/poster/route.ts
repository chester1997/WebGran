import { NextResponse, connection } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isOwnerUser } from "@/lib/bots/owner-guard";
import { TMDB_IMAGE_BASE, isTmdbImagePath } from "@/lib/tmdb";

/**
 * Baixa o pôster do TMDB pelo servidor (sem depender de CORS do navegador),
 * para o formulário enviar a capa ao armazenamento da loja. Só a conta proprietária.
 */
export async function GET(req: Request) {
  await connection();
  const user = await getCurrentUser().catch(() => null);
  if (!isOwnerUser(user)) return NextResponse.json({ error: "Recurso indisponível." }, { status: 403 });

  const path = new URL(req.url).searchParams.get("path");
  if (!isTmdbImagePath(path)) return NextResponse.json({ error: "Imagem inválida." }, { status: 400 });

  try {
    const res = await fetch(`${TMDB_IMAGE_BASE}/w780${path}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!res.ok) return NextResponse.json({ error: "Pôster não encontrado." }, { status: 404 });
    const type = res.headers.get("content-type") || "image/jpeg";
    if (!type.startsWith("image/")) return NextResponse.json({ error: "Imagem inválida." }, { status: 400 });
    const buf = await res.arrayBuffer();
    return new NextResponse(buf, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=600" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível baixar o pôster." }, { status: 502 });
  }
}
