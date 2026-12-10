import { NextRequest, NextResponse } from "next/server";
import { isCrawler, resolveLink } from "@/lib/integrations/links";

/** Link de Traqueamento: conta o clique, guarda as UTMs e manda a pessoa para o bot. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ua = req.headers.get("user-agent") || "";
  let target: string | null = null;
  try {
    target = await resolveLink(code.toLowerCase(), req.nextUrl.searchParams, !isCrawler(ua));
  } catch (e) {
    console.error("[tracking] link:", (e as Error)?.message);
  }
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  if (!target) return new NextResponse("Link indisponível.", { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  return NextResponse.redirect(target, { status: 302, headers });
}
