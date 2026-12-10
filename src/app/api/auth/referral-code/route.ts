import { NextResponse } from "next/server";
import { findAffiliateByCode, getAffiliateRates } from "@/lib/affiliates/affiliate-service";

/** Valida o código de indicação digitado no cadastro. */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code") || "";
  const affiliate = await findAffiliateByCode(code);
  return NextResponse.json(
    { valid: Boolean(affiliate), feeCents: affiliate ? (await getAffiliateRates(affiliate.userId)).referredFeeCents : null },
    { headers: { "Cache-Control": "no-store" } }
  );
}
