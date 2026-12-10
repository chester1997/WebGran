import { NextRequest, NextResponse } from "next/server";
import { checkVideoPayment } from "@/lib/billing/video-plan-service";
import { checkPlanPayment } from "@/lib/plans/plan-service";

/** Aviso da PushinPay sobre uma mensalidade da plataforma. O corpo é ignorado: o pagamento é sempre conferido na API. */
export async function POST(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("p") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Cobrança inválida." }, { status: 400 });
  try {
    const status = await (req.nextUrl.searchParams.get("k") === "video" ? checkVideoPayment(id) : checkPlanPayment(id));
    return NextResponse.json({ status });
  } catch (e) {
    console.error("[platform-pix] webhook:", (e as Error)?.message);
    return NextResponse.json({ error: "Falha ao conferir." }, { status: 500 });
  }
}
