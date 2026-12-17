import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";
import { PLAN_BLOCKED_MESSAGE, planBlocked } from "@/lib/plans/plan-block";
import { allowedWhenBlocked } from "@/lib/plans/plans";

export default withAuth(
  async function middleware(req) {
    const { pathname } = req.nextUrl;
    const { token } = req.nextauth;
    const role = (token?.role as string || '').toLowerCase();
    const isApi = pathname.startsWith("/api/");

    if (pathname.startsWith("/admin") && role !== "admin" && role !== "super_admin") {
      return NextResponse.redirect(new URL("/seller", req.url));
    }

    if (pathname.startsWith("/seller") && role !== "seller" && role !== "admin" && role !== "super_admin") {
      return NextResponse.redirect(new URL("/login", req.url));
    }

    // Start/Pro vencido: o painel abre, mas nada é alterado até pagar ou mudar para o Free
    if (!pathname.startsWith("/admin") && !allowedWhenBlocked(req.method, pathname) && (await planBlocked(token?.id as string | undefined))) {
      return isApi
        ? NextResponse.json({ success: false, error: PLAN_BLOCKED_MESSAGE, message: PLAN_BLOCKED_MESSAGE }, { status: 403 })
        : new NextResponse(PLAN_BLOCKED_MESSAGE, { status: 403, headers: { "content-type": "text/plain" } });
    }
  },
  {
    callbacks: {
      // As rotas de API fazem a própria checagem de login e respondem em JSON
      authorized: ({ token, req }) => !!token || req.nextUrl.pathname.startsWith("/api/"),
    },
  }
);

export const config = {
  matcher: [
    "/admin/:path*",
    "/seller/:path*",
    "/api/seller/:path*",
    "/api/flows/media",
    "/api/payments/mercadopago/connect",
    "/api/payments/mercadopago/disconnect",
    "/api/telegram/platform-bot/prepare",
  ],
};
