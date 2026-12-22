import { NextRequest, NextResponse } from "next/server";
import { postImageSource } from "@/lib/social/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Imagem de um post das Redes sociais, servida pelo domínio do WebGran: o Instagram e o TikTok baixam daqui
 * na hora de publicar (o TikTok só aceita endereços de um domínio verificado no app dele).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  const m = /^(\d{1,2})\.jpg$/.exec(file);
  if (!UUID.test(id) || !m) return new NextResponse(null, { status: 404 });
  const src = await postImageSource(id, Number(m[1])).catch(() => null);
  if (!src) return new NextResponse(null, { status: 404 });
  const img = await fetch(src);
  if (!img.ok || !img.body) return new NextResponse(null, { status: 404 });
  return new NextResponse(img.body, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400", ...(img.headers.get("content-length") ? { "Content-Length": img.headers.get("content-length")! } : {}) },
  });
}
