import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { stores, products, telegramCustomers, orders, orderItems } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { paymentService } from '@/lib/payments/payment-service';
import { SellerGatewayControlService } from '@/lib/payments/seller-gateway-control-service';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { storeId, productId, customerTelegramId, customerName, customerUsername, customerEmail } = body || {};

    if (!storeId || !productId || !customerTelegramId) {
      return NextResponse.json(
        { error: 'Parâmetros storeId, productId e customerTelegramId são obrigatórios.' },
        { status: 400 }
      );
    }

    // 0. Verify Admin Payment Gateway Control
    const isPaymentAllowed = await SellerGatewayControlService.isPaymentAllowed('mercadopago');
    if (!isPaymentAllowed) {
      return NextResponse.json(
        { error: 'Os pagamentos via Mercado Pago foram desativados temporariamente pela administração da plataforma.' },
        { status: 403 }
      );
    }

    // 1. Retrieve Store and Owner
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, storeId),
      with: {
        owner: true,
      },
    });

    if (!store || !store.ownerId) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }

    // Start/Pro do vendedor vencido: a loja não vende até ele pagar ou mudar para o Free
    const { planBlocked, STORE_PAUSED_MESSAGE } = await import('@/lib/plans/plan-block');
    if (await planBlocked(store.ownerId)) {
      return NextResponse.json({ error: STORE_PAUSED_MESSAGE }, { status: 403 });
    }

    // 2. Verify Seller Mercado Pago Connection
    const connection = await paymentService.getSellerConnection(store.ownerId);
    if (!connection) {
      return NextResponse.json(
        { error: 'Esta loja ainda não configurou o recebimento via Mercado Pago.' },
        { status: 400 }
      );
    }

    // 3. Retrieve Product
    const product = await db.query.products.findFirst({
      where: and(
        eq(products.id, productId),
        eq(products.storeId, storeId)
      ),
    });

    if (!product || product.status !== 'active') {
      return NextResponse.json({ error: 'Produto indisponível para compra.' }, { status: 404 });
    }

    // 3.5 Cliente bloqueado pelo vendedor não gera pedido (fail-open sem a tabela)
    const { CustomerBlockService, BLOCKED_CUSTOMER_MESSAGE } = await import('@/lib/customers/customer-block-service');
    if (await CustomerBlockService.isTelegramUserBlocked(storeId, customerTelegramId)) {
      return NextResponse.json({ error: BLOCKED_CUSTOMER_MESSAGE, blocked: true }, { status: 403 });
    }

    // 4. Create/Get Telegram Customer
    let customer = await db.query.telegramCustomers.findFirst({
      where: and(
        eq(telegramCustomers.storeId, storeId),
        eq(telegramCustomers.telegramUserId, String(customerTelegramId))
      ),
    });

    if (!customer) {
      const [newCustomer] = await db.insert(telegramCustomers).values({
        storeId,
        telegramUserId: String(customerTelegramId),
        username: customerUsername || null,
        firstName: customerName || 'Cliente',
      }).returning();
      customer = newCustomer;
    }

    // 4.5 Check max_orders_per_month entitlement for seller
    const { getMonthlyOrderUsage } = await import("@/lib/orders/order-usage-service");
    const { checkLimit } = await import("@/lib/entitlements/entitlement-service");

    const currentUsage = await getMonthlyOrderUsage(store.ownerId);
    const orderLimitCheck = await checkLimit(store.ownerId, "max_orders_per_month", currentUsage);
    if (!orderLimitCheck.allowed) {
      return NextResponse.json(
        { error: `Limite mensal de pedidos atingido para esta loja (${currentUsage}/${orderLimitCheck.limit}). Faça upgrade do plano para receber mais pedidos.` },
        { status: 403 }
      );
    }

    // 5. Create Pending Order
    const productPrice = Number(product.price);
    const sessionId =
      body.sessionId ||
      req.cookies.get("wg_session_id")?.value ||
      req.cookies.get(`wg_sid_${store.slug}`)?.value ||
      null;

    const [order] = await db.insert(orders).values({
      storeId,
      customerId: customer.id,
      status: 'pending',
      subtotal: String(productPrice),
      discount: '0',
      total: String(productPrice),
      currency: 'BRL',
      sessionId: sessionId || null,
    }).returning();

    await db.insert(orderItems).values({
      orderId: order.id,
      productId: product.id,
      quantity: 1,
      unitPrice: String(productPrice),
      total: String(productPrice),
    });

    // 6. Create Mercado Pago Preference
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000';
    const redirectUrl = `${appUrl}/miniapp/${store.slug}/order-status/${order.id}`;

    const preference = await paymentService.createCheckoutPreference({
      sellerId: store.ownerId,
      items: [
        {
          id: product.id,
          title: product.title,
          quantity: 1,
          unitPrice: productPrice,
        }
      ],
      customer: {
        name: customerName || customer.firstName || 'Cliente Telegram',
        email: customerEmail || 'cliente@webgran.app',
      },
      successUrl: redirectUrl,
      failureUrl: redirectUrl,
      metadata: {
        orderId: order.id,
        storeId,
        productId,
      },
    });

    // 7. Update order with preference ID
    await db.update(orders)
      .set({ preferenceId: preference.id, updatedAt: new Date() })
      .where(eq(orders.id, order.id));

    return NextResponse.json({
      success: true,
      orderId: order.id,
      preferenceId: preference.id,
      checkoutUrl: preference.url,
    });
  } catch (error: any) {
    console.error('Error processing checkout:', error);
    return NextResponse.json(
      { error: error.message || 'Erro ao processar o checkout.' },
      { status: 500 }
    );
  }
}
