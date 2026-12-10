import { NextResponse } from "next/server";
import { db } from "@/db";
import { users, stores, themes } from "@/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";

export async function POST(req: Request) {
  try {
    const { name, email, password, storeName, whatsapp, telegram, referralCode } = await req.json();

    if (!name || !email || !password || !storeName) {
      return NextResponse.json({ error: "Preencha todos os campos." }, { status: 400 });
    }

    const { validateSellerContacts, saveSellerContacts } = await import("@/lib/sellers/contacts");
    const contactError = validateSellerContacts(String(whatsapp || ""), String(telegram || ""));
    if (contactError) {
      return NextResponse.json({ error: contactError }, { status: 400 });
    }

    if (password.length < 6) {
      return NextResponse.json({ error: "A senha deve ter no mínimo 6 caracteres." }, { status: 400 });
    }

    // Código de indicação (opcional): se veio preenchido, precisa existir
    let affiliate: Awaited<ReturnType<typeof import("@/lib/affiliates/affiliate-service").findAffiliateByCode>> = null;
    if (referralCode && String(referralCode).trim()) {
      const { findAffiliateByCode } = await import("@/lib/affiliates/affiliate-service");
      affiliate = await findAffiliateByCode(referralCode);
      if (!affiliate) {
        return NextResponse.json({ error: "Código de indicação inválido. Confira ou deixe o campo em branco." }, { status: 400 });
      }
    }

    // Check existing user
    const existingUser = await db.query.users.findFirst({
      where: eq(users.email, email)
    });

    if (existingUser) {
      return NextResponse.json({ error: "Este e-mail já está em uso." }, { status: 400 });
    }

    // Find default theme
    const defaultTheme = await db.query.themes.findFirst({
      where: eq(themes.isDefault, true)
    });

    if (!defaultTheme) {
      return NextResponse.json({ error: "Erro crítico: Nenhum tema padrão configurado na plataforma." }, { status: 500 });
    }

    // Generate Slug for Store
    const slugBase = storeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const storeSlug = `${slugBase}-${randomSuffix}`;

    // Insert user
    const hashedPassword = await bcrypt.hash(password, 10);
    
    const userRole = 'seller';
    
    // We do a manual transaction approach since simple inserts are fine sequentially
    const newUser = await db.insert(users).values({
      name,
      email,
      password: hashedPassword,
      role: userRole
    }).returning({ id: users.id });

    const sellerId = newUser[0].id;
    await saveSellerContacts(sellerId, String(whatsapp || ""), String(telegram || ""));

    const { PLANS_RELEASED } = await import("@/lib/plans/plans");
    if (PLANS_RELEASED) {
      const { markPlanPending } = await import("@/lib/plans/plan-service");
      await markPlanPending(sellerId).catch((err) => console.error("REGISTER plan failed:", err?.message));
    }

    if (affiliate) {
      try {
        const { attachReferral } = await import("@/lib/affiliates/affiliate-service");
        await attachReferral(sellerId, affiliate.userId, affiliate.code);
      } catch (err) {
        console.error("REGISTER referral link failed:", err);
      }
    }

    const { checkLimit } = await import("@/lib/entitlements/entitlement-service");
    const storeCheck = await checkLimit(sellerId, "max_stores", 0);
    if (!storeCheck.allowed) {
      return NextResponse.json({ error: "A criação de lojas está desativada no momento." }, { status: 403 });
    }

    // Insert store
    await db.insert(stores).values({
      ownerId: sellerId,
      name: storeName,
      slug: storeSlug,
      themeId: defaultTheme.id,
      status: 'active'
    });

    return NextResponse.json({ success: true, choosePlan: PLANS_RELEASED }, { status: 201 });

  } catch (error: any) {
    console.error("REGISTER ERROR:", error);
    return NextResponse.json({ error: "Erro interno do servidor." }, { status: 500 });
  }
}
