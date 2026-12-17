import { NextResponse } from "next/server";
import { db } from "@/db";
import { videoLibraryPlans } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { LOCKED_MESSAGE } from "@/lib/plans/plans";
import { planLocks } from "@/lib/plans/plan-service";
import { requireSeller } from "@/lib/auth";
import { createVideoPlanPix } from "@/lib/billing/video-plan-service";

export async function POST(req: Request) {
  try {
    const seller = await requireSeller();
    if (await planLocks(seller.id, "videos")) return NextResponse.json({ success: false, error: LOCKED_MESSAGE }, { status: 403 });
    const body = await req.json();
    const { planId } = body;

    if (!planId) {
      return NextResponse.json({ success: false, error: "Plano de armazenamento é obrigatório." }, { status: 400 });
    }

    const plan = await db.query.videoLibraryPlans.findFirst({
      where: and(eq(videoLibraryPlans.id, planId), eq(videoLibraryPlans.active, true)),
    });

    if (!plan) {
      return NextResponse.json({ success: false, error: "Plano de armazenamento não encontrado ou inativo." }, { status: 404 });
    }

    // A assinatura só muda quando o Pix é pago (ver video-plan-service).
    const pix = await createVideoPlanPix(seller.id, plan);
    return NextResponse.json({
      success: true,
      invoice: { paymentId: pix.id, amount: (pix.amountCents / 100).toFixed(2), qrCodeText: pix.pixCode, expiresAt: pix.expiresAt, status: "PENDING" },
    });
  } catch (error: any) {
    console.error("[POST VIDEO SUBSCRIPTION ERROR]:", error);
    return NextResponse.json({ success: false, error: "Não foi possível gerar o Pix agora. Tente de novo em instantes." }, { status: 500 });
  }
}
