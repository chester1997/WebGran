import { NextResponse } from "next/server";
import { findAffiliateByCode, REFERRED_FEE_CENTS } from "@/lib/affiliates/affiliate-service";

/** Valida o código de indicação digitado no cadastro. */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code") || "";
  const affiliate = await findAffiliateByCode(code);
  return NextResponse.json(
    { valid: Boolean(affiliate), feeCents: affiliate ? REFERRED_FEE_CENTS : null },
    { headers: { "Cache-Control": "no-store" } }
  );
}
