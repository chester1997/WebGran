import { db } from "@/db";
import {
  stores,
  users,
  telegramBots,
  products,
  orders,
  telegramCustomers,
} from "@/db/schema";
import { eq, sql, gte, lte, lt, and, desc, inArray, isNotNull } from "drizzle-orm";
import {
  BUSINESS_TIMEZONE,
  getBusinessParts,
  getBusinessStartOfDay,
  getBusinessStartOfMonth,
  getBusinessChartDateLabel,
  getBusinessDateKey,
  parseCivilDate,
} from "@/lib/analytics/timezone-utils";

export type AdminDashboardPeriod =
  | "today"
  | "yesterday"
  | "7d"
  | "week"
  | "30d"
  | "month"
  | "lastMonth"
  | "90d"
  | "custom";

const DAY_MS = 24 * 60 * 60 * 1000;
const PRESETS: AdminDashboardPeriod[] = ["today", "yesterday", "7d", "week", "30d", "month", "lastMonth", "90d", "custom"];

/** Intervalo escolhido à mão (datas civis em America/Recife, "AAAA-MM-DD", ambas inclusivas). */
export interface DashboardRange {
  from?: string | null;
  to?: string | null;
}

function civilStart(dateStr: string | null | undefined): Date | null {
  const c = dateStr ? parseCivilDate(dateStr) : null;
  if (!c) return null;
  return new Date(Date.UTC(c.year, c.month - 1, c.day, 3, 0, 0, 0));
}

function fmtShort(d: Date, withYear: boolean): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: BUSINESS_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    ...(withYear ? { year: "numeric" as const } : {}),
  }).format(d);
}

/**
 * Data oficial de entrada em vigor da taxa fixa de R$ 0,50 por venda (Migração 0007).
 * Marco temporal comprovado em auditoria: 22 de Outubro de 2026 às 00:00:00 no fuso oficial
 * da WebGran (America/Recife, UTC-3), correspondendo exatamente a 2026-10-22T03:00:00.000Z em UTC.
 * Vendas criadas antes deste instante pertencem ao modelo comercial anterior
 * e não devem ser imputadas retroativamente como pendências da regra de R$ 0,50,
 * salvo se possuírem snapshot de comissão explícito.
 */
export const PLATFORM_SPLIT_EFFECTIVE_DATE = new Date("2026-10-22T03:00:00.000Z");

export interface PeriodResolution {
  period: AdminDashboardPeriod;
  periodLabel: string;
  days: number;
  startDate: Date;
  endDate: Date;
  previousStartDate: Date;
  previousEndDate: Date;
  startOfToday: Date;
  /** Um dia só: gráfico por hora; senão, por dia */
  granularity: "hour" | "day";
  /** Primeiro e último dia do período ("AAAA-MM-DD", fuso da WebGran) */
  fromKey: string;
  toKey: string;
}

export interface MetricItem {
  total: number;
  current: number;
  changePercent: number | null;
}

export interface DailyEvolutionItem {
  date: string;
  label: string;
  ordersCount: number;
  gmv: number;
  pixGenerated: number;
}

export interface SellerRankingItem {
  sellerId: string;
  sellerName: string;
  sellerEmail: string;
  storeName: string | null;
  storeSlug: string | null;
  paidOrdersCount: number;
  approvedGmv: number;
  processedFees: number;
  totalFeesExpected: number;
}

export interface AdminDashboardData {
  period: AdminDashboardPeriod;
  periodLabel: string;
  granularity: "hour" | "day";
  fromKey: string;
  toKey: string;
  /** O período vai até agora (hoje, esta semana...) */
  ongoing: boolean;
  updatedAt: string;
  startDate: string;
  endDate: string;
  kpis: {
    sellers: MetricItem;
    stores: MetricItem;
    bots: MetricItem;
    products: MetricItem;
    telegramCustomers: MetricItem;
    paidOrders: MetricItem;
    gmv: MetricItem;
    processedFees: MetricItem;
  };
  salesAndPayments: {
    pixGeneratedCount: number;
    pixPaidCount: number;
    pixConversionRate: number | null;
    paidOrdersCount: number;
    gmvApproved: number;
    dailyEvolution: DailyEvolutionItem[];
  };
  platformFees: {
    expectedFeeTotal: number;
    processedFeeTotal: number;
    processedCount: number;
    settledFeeTotal: number;
    settledCount: number;
    pendingFeeTotal: number;
    pendingCount: number;
    skippedFeeTotal: number;
    skippedCount: number;
    failedFeeTotal: number;
    failedCount: number;
  };
  sellerRanking: SellerRankingItem[];
  telegramStats: {
    totalBots: number;
    activeBots: number;
    totalCustomers: number;
    newCustomersPeriod: number;
    attributionNote: string;
  };
  recentSales: Array<{
    id: string;
    total: number;
    status: string;
    paymentMethod: string | null;
    splitStatus: string | null;
    splitAmountCents: number | null;
    createdAt: string;
    customerName: string;
    storeName: string;
    sellerName: string;
  }>;
}

export class AdminDashboardService {
  /**
   * Resolves period boundaries in America/Recife timezone (UTC-3).
   * Guarantees exact, consistent day counts for current and prior periods.
   */
  public static resolvePeriod(
    periodParam: string = "30d",
    referenceDate: Date = new Date(),
    range: DashboardRange = {}
  ): PeriodResolution {
    let period: AdminDashboardPeriod = (PRESETS as string[]).includes(periodParam) ? (periodParam as AdminDashboardPeriod) : "30d";
    const startOfToday = getBusinessStartOfDay(referenceDate);
    const endOfToday = new Date(startOfToday.getTime() + DAY_MS);

    let startDate: Date;
    let endDate: Date; // exclusivo
    let previousStartDate: Date;
    let previousEndDate: Date;
    let periodLabel: string;

    // Intervalo à mão: sem datas válidas, volta para 30 dias
    let customFrom: Date | null = null;
    let customTo: Date | null = null;
    if (period === "custom") {
      customFrom = civilStart(range.from);
      customTo = civilStart(range.to) || customFrom;
      if (!customFrom || !customTo) period = "30d";
    }

    if (period === "custom" && customFrom && customTo) {
      if (customFrom > customTo) [customFrom, customTo] = [customTo, customFrom];
      // No máximo 1 ano e nunca depois de hoje
      if (customTo > startOfToday) customTo = startOfToday;
      if (customFrom > customTo) customFrom = customTo;
      if (customTo.getTime() - customFrom.getTime() > 365 * DAY_MS) customFrom = new Date(customTo.getTime() - 365 * DAY_MS);
      startDate = customFrom;
      const dayEnd = new Date(customTo.getTime() + DAY_MS);
      endDate = dayEnd > referenceDate ? referenceDate : dayEnd;
      const len = dayEnd.getTime() - startDate.getTime();
      previousStartDate = new Date(startDate.getTime() - len);
      previousEndDate = new Date(startDate.getTime() - 1);
      const sameDay = customFrom.getTime() === customTo.getTime();
      periodLabel = sameDay ? fmtShort(customFrom, true) : `${fmtShort(customFrom, false)} a ${fmtShort(customTo, true)}`;
    } else if (period === "today") {
      startDate = startOfToday;
      endDate = referenceDate;
      // Compara com ontem até a mesma hora
      previousStartDate = new Date(startDate.getTime() - DAY_MS);
      previousEndDate = new Date(referenceDate.getTime() - DAY_MS);
      periodLabel = "Hoje";
    } else if (period === "yesterday") {
      startDate = new Date(startOfToday.getTime() - DAY_MS);
      endDate = startOfToday;
      previousStartDate = new Date(startDate.getTime() - DAY_MS);
      previousEndDate = new Date(startDate.getTime() - 1);
      periodLabel = "Ontem";
    } else if (period === "week") {
      // Semana começa na segunda-feira
      const { year, month, day } = getBusinessParts(referenceDate);
      const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0 = domingo
      const back = (dow + 6) % 7;
      startDate = new Date(startOfToday.getTime() - back * DAY_MS);
      endDate = referenceDate;
      previousStartDate = new Date(startDate.getTime() - 7 * DAY_MS);
      previousEndDate = new Date(referenceDate.getTime() - 7 * DAY_MS);
      periodLabel = "Esta semana";
    } else if (period === "month" || period === "lastMonth") {
      const thisMonth = getBusinessStartOfMonth(referenceDate);
      const prevMonth = getBusinessStartOfMonth(new Date(thisMonth.getTime() - DAY_MS));
      const monthName = (d: Date) =>
        new Intl.DateTimeFormat("pt-BR", { timeZone: BUSINESS_TIMEZONE, month: "long" }).format(new Date(d.getTime() + DAY_MS));
      if (period === "month") {
        startDate = thisMonth;
        endDate = referenceDate;
        previousStartDate = prevMonth;
        // Mês anterior até o mesmo ponto (sem passar do fim dele)
        previousEndDate = new Date(Math.min(prevMonth.getTime() + (referenceDate.getTime() - thisMonth.getTime()), thisMonth.getTime() - 1));
        periodLabel = "Este mês";
      } else {
        startDate = prevMonth;
        endDate = thisMonth;
        previousStartDate = getBusinessStartOfMonth(new Date(prevMonth.getTime() - DAY_MS));
        previousEndDate = new Date(prevMonth.getTime() - 1);
        const n = monthName(prevMonth);
        periodLabel = n.charAt(0).toUpperCase() + n.slice(1);
      }
    } else {
      const days = period === "7d" ? 7 : period === "90d" ? 90 : 30;
      startDate = new Date(startOfToday.getTime() - (days - 1) * DAY_MS);
      endDate = referenceDate;
      previousStartDate = new Date(startDate.getTime() - days * DAY_MS);
      previousEndDate = new Date(startDate.getTime() - 1);
      periodLabel = `Últimos ${days} dias`;
    }

    // Dias de calendário cobertos (o último dia conta inteiro)
    const lastDayStart = getBusinessStartOfDay(new Date(Math.min(endDate.getTime(), endOfToday.getTime()) - 1));
    const days = Math.max(1, Math.round((lastDayStart.getTime() - startDate.getTime()) / DAY_MS) + 1);

    return {
      period,
      periodLabel,
      days,
      startDate,
      endDate,
      previousStartDate,
      previousEndDate,
      startOfToday,
      granularity: days === 1 ? "hour" : "day",
      fromKey: getBusinessDateKey(startDate),
      toKey: getBusinessDateKey(lastDayStart),
    };
  }

  /**
   * Calculates percentage variation safely. Returns null when comparison is meaningless.
   */
  public static calculatePercentage(current: number, previous: number): number | null {
    if (previous <= 0) {
      return current > 0 ? 100 : null;
    }
    const val = ((current - previous) / previous) * 100;
    return Number(val.toFixed(1));
  }

  /**
   * Loads all real metrics for the admin dashboard using grouped SQL aggregations.
   */
  public static async getDashboardStats(
    periodParam: string = "30d",
    now: Date = new Date(),
    range: DashboardRange = {}
  ): Promise<AdminDashboardData> {
    const resolution = this.resolvePeriod(periodParam, now, range);
    const { startDate, endDate, previousStartDate, previousEndDate, days, granularity } = resolution;

    // 1. Parallel Aggregations for Primary KPIs
    const [
      // Sellers
      totalSellersRes,
      currSellersRes,
      prevSellersRes,

      // Stores
      totalStoresRes,
      currStoresRes,
      prevStoresRes,

      // Bots
      totalBotsRes,
      currBotsRes,
      prevBotsRes,

      // Products
      totalProductsRes,
      currProductsRes,
      prevProductsRes,

      // Telegram Customers
      totalCustomersRes,
      currCustomersRes,
      prevCustomersRes,

      // Paid Orders
      totalPaidOrdersRes,
      currPaidOrdersRes,
      prevPaidOrdersRes,

      // GMV
      totalGmvRes,
      currGmvRes,
      prevGmvRes,

      // Platform Processed Fees
      totalProcessedFeesRes,
      currProcessedFeesRes,
      prevProcessedFeesRes,

      // Pix Generated in Current Period
      currPixGeneratedRes,

      // Pix Paid in Current Period
      currPixPaidRes,
    ] = await Promise.all([
      // Sellers
      db.select({ count: sql<number>`count(*)` }).from(users).where(eq(users.role, "seller")),
      db.select({ count: sql<number>`count(*)` }).from(users).where(and(eq(users.role, "seller"), and(gte(users.createdAt, startDate), lt(users.createdAt, endDate)))),
      db.select({ count: sql<number>`count(*)` }).from(users).where(and(eq(users.role, "seller"), gte(users.createdAt, previousStartDate), lte(users.createdAt, previousEndDate))),

      // Stores
      db.select({ count: sql<number>`count(*)` }).from(stores),
      db.select({ count: sql<number>`count(*)` }).from(stores).where(and(gte(stores.createdAt, startDate), lt(stores.createdAt, endDate))),
      db.select({ count: sql<number>`count(*)` }).from(stores).where(and(gte(stores.createdAt, previousStartDate), lte(stores.createdAt, previousEndDate))),

      // Bots
      db.select({ count: sql<number>`count(*)` }).from(telegramBots).where(eq(telegramBots.status, "active")),
      db.select({ count: sql<number>`count(*)` }).from(telegramBots).where(and(eq(telegramBots.status, "active"), and(gte(telegramBots.createdAt, startDate), lt(telegramBots.createdAt, endDate)))),
      db.select({ count: sql<number>`count(*)` }).from(telegramBots).where(and(eq(telegramBots.status, "active"), gte(telegramBots.createdAt, previousStartDate), lte(telegramBots.createdAt, previousEndDate))),

      // Products
      db.select({ count: sql<number>`count(*)` }).from(products).where(eq(products.status, "active")),
      db.select({ count: sql<number>`count(*)` }).from(products).where(and(eq(products.status, "active"), and(gte(products.createdAt, startDate), lt(products.createdAt, endDate)))),
      db.select({ count: sql<number>`count(*)` }).from(products).where(and(eq(products.status, "active"), gte(products.createdAt, previousStartDate), lte(products.createdAt, previousEndDate))),

      // Customers
      db.select({ count: sql<number>`count(*)` }).from(telegramCustomers),
      db.select({ count: sql<number>`count(*)` }).from(telegramCustomers).where(and(gte(telegramCustomers.createdAt, startDate), lt(telegramCustomers.createdAt, endDate))),
      db.select({ count: sql<number>`count(*)` }).from(telegramCustomers).where(and(gte(telegramCustomers.createdAt, previousStartDate), lte(telegramCustomers.createdAt, previousEndDate))),

      // Paid Orders
      db.select({ count: sql<number>`count(*)` }).from(orders).where(eq(orders.status, "paid")),
      db.select({ count: sql<number>`count(*)` }).from(orders).where(and(eq(orders.status, "paid"), and(gte(orders.createdAt, startDate), lt(orders.createdAt, endDate)))),
      db.select({ count: sql<number>`count(*)` }).from(orders).where(and(eq(orders.status, "paid"), gte(orders.createdAt, previousStartDate), lte(orders.createdAt, previousEndDate))),

      // GMV
      db.select({ sum: sql<number>`coalesce(sum(cast(${orders.total} as numeric)), 0)` }).from(orders).where(eq(orders.status, "paid")),
      db.select({ sum: sql<number>`coalesce(sum(cast(${orders.total} as numeric)), 0)` }).from(orders).where(and(eq(orders.status, "paid"), and(gte(orders.createdAt, startDate), lt(orders.createdAt, endDate)))),
      db.select({ sum: sql<number>`coalesce(sum(cast(${orders.total} as numeric)), 0)` }).from(orders).where(and(eq(orders.status, "paid"), gte(orders.createdAt, previousStartDate), lte(orders.createdAt, previousEndDate))),

      // Processed Fees (Confirmed/Accepted Splits)
      db.select({ sum: sql<number>`coalesce(sum(cast(${orders.splitAmountCents} as numeric) / 100), 0)` })
        .from(orders)
        .where(and(eq(orders.status, "paid"), inArray(orders.splitStatus, ["PROCESSED", "CONFIRMED", "GATEWAY_ACCEPTED"]))),
      db.select({ sum: sql<number>`coalesce(sum(cast(${orders.splitAmountCents} as numeric) / 100), 0)` })
        .from(orders)
        .where(and(eq(orders.status, "paid"), inArray(orders.splitStatus, ["PROCESSED", "CONFIRMED", "GATEWAY_ACCEPTED"]), and(gte(orders.createdAt, startDate), lt(orders.createdAt, endDate)))),
      db.select({ sum: sql<number>`coalesce(sum(cast(${orders.splitAmountCents} as numeric) / 100), 0)` })
        .from(orders)
        .where(and(
          eq(orders.status, "paid"),
          inArray(orders.splitStatus, ["PROCESSED", "CONFIRMED", "GATEWAY_ACCEPTED"]),
          gte(orders.createdAt, previousStartDate),
          lte(orders.createdAt, previousEndDate)
        )),

      // Pix Generated in Current Period
      db.select({ count: sql<number>`count(*)` })
        .from(orders)
        .where(and(
          and(gte(orders.createdAt, startDate), lt(orders.createdAt, endDate)),
          sql`(${orders.paymentMethod} = 'pix' OR ${orders.pixQrCode} IS NOT NULL)`
        )),

      // Pix Paid in Current Period
      db.select({ count: sql<number>`count(*)` })
        .from(orders)
        .where(and(
          eq(orders.status, "paid"),
          eq(orders.paymentMethod, "pix"),
          and(gte(orders.createdAt, startDate), lt(orders.createdAt, endDate))
        )),
    ]);

    const totalSellers = Number(totalSellersRes[0]?.count || 0);
    const currSellers = Number(currSellersRes[0]?.count || 0);
    const prevSellers = Number(prevSellersRes[0]?.count || 0);

    const totalStores = Number(totalStoresRes[0]?.count || 0);
    const currStores = Number(currStoresRes[0]?.count || 0);
    const prevStores = Number(prevStoresRes[0]?.count || 0);

    const totalBots = Number(totalBotsRes[0]?.count || 0);
    const currBots = Number(currBotsRes[0]?.count || 0);
    const prevBots = Number(prevBotsRes[0]?.count || 0);

    const totalProducts = Number(totalProductsRes[0]?.count || 0);
    const currProducts = Number(currProductsRes[0]?.count || 0);
    const prevProducts = Number(prevProductsRes[0]?.count || 0);

    const totalCustomers = Number(totalCustomersRes[0]?.count || 0);
    const currCustomers = Number(currCustomersRes[0]?.count || 0);
    const prevCustomers = Number(prevCustomersRes[0]?.count || 0);

    const totalPaidOrders = Number(totalPaidOrdersRes[0]?.count || 0);
    const currPaidOrders = Number(currPaidOrdersRes[0]?.count || 0);
    const prevPaidOrders = Number(prevPaidOrdersRes[0]?.count || 0);

    const totalGmv = Number(totalGmvRes[0]?.sum || 0);
    const currGmv = Number(currGmvRes[0]?.sum || 0);
    const prevGmv = Number(prevGmvRes[0]?.sum || 0);

    const totalProcessedFees = Number(totalProcessedFeesRes[0]?.sum || 0);
    const currProcessedFees = Number(currProcessedFeesRes[0]?.sum || 0);
    const prevProcessedFees = Number(prevProcessedFeesRes[0]?.sum || 0);

    const pixGeneratedCount = Number(currPixGeneratedRes[0]?.count || 0);
    const pixPaidCount = Number(currPixPaidRes[0]?.count || 0);
    const pixConversionRate =
      pixGeneratedCount > 0
        ? Number(((pixPaidCount / pixGeneratedCount) * 100).toFixed(1))
        : null;

    // 2. Build Daily Evolution Map in America/Recife
    const dailyMap = new Map<string, { date: string; label: string; ordersCount: number; gmv: number; pixGenerated: number }>();
    if (granularity === "hour") {
      for (let h = 0; h < 24; h++) {
        const key = `h${h}`;
        dailyMap.set(key, { date: key, label: `${String(h).padStart(2, "0")}h`, ordersCount: 0, gmv: 0, pixGenerated: 0 });
      }
    } else {
      for (let i = 0; i < days; i++) {
        const dayInstant = new Date(startDate.getTime() + i * DAY_MS + 12 * 60 * 60 * 1000);
        const key = getBusinessDateKey(dayInstant);
        const label = getBusinessChartDateLabel(dayInstant);
        dailyMap.set(key, { date: key, label, ordersCount: 0, gmv: 0, pixGenerated: 0 });
      }
    }
    const bucketKey = (d: Date) => (granularity === "hour" ? `h${getBusinessParts(d).hour}` : getBusinessDateKey(d));

    // Load period orders to aggregate daily evolution and platform fee breakdown
    const periodOrders = await db
      .select({
        id: orders.id,
        status: orders.status,
        total: orders.total,
        paymentMethod: orders.paymentMethod,
        pixQrCode: orders.pixQrCode,
        splitStatus: orders.splitStatus,
        splitAmountCents: orders.splitAmountCents,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(and(gte(orders.createdAt, startDate), lt(orders.createdAt, endDate)));

    // Platform Fee Breakdown Counters
    let expectedFeeTotal = 0;
    let processedFeeTotal = 0;
    let processedCount = 0;
    let settledFeeTotal = 0;
    let settledCount = 0;
    let pendingFeeTotal = 0;
    let pendingCount = 0;
    let skippedFeeTotal = 0;
    let skippedCount = 0;
    let failedFeeTotal = 0;
    let failedCount = 0;

    for (const ord of periodOrders) {
      const entry = dailyMap.get(bucketKey(new Date(ord.createdAt)));

      const isPaid = ord.status === "paid";
      const isPix = ord.paymentMethod === "pix" || Boolean(ord.pixQrCode);

      if (entry) {
        if (isPix) {
          entry.pixGenerated += 1;
        }
        if (isPaid) {
          entry.ordersCount += 1;
          entry.gmv += Number(ord.total || 0);
        }
      }

      // Platform fee categorization exclusively for paid orders
      if (isPaid) {
        // Pedido é elegível à regra de taxa da plataforma se:
        // 1. Criado a partir do marco de vigência (22/10/2026 00:00:00 America/Recife = 03:00:00.000Z); OU
        // 2. Possui confirmação/processamento histórico comprovado no gateway (estado terminal ou processado).
        // Vendas anteriores com status pendente padrão pertencem ao modelo comercial anterior
        // (onde a migration 0007 imputou default 50 e PENDING) e não configuram pendência da regra de R$ 0,50.
        const isPostEffectiveDate = new Date(ord.createdAt) >= PLATFORM_SPLIT_EFFECTIVE_DATE;
        const st = (ord.splitStatus || "PENDING").toUpperCase();
        const isProcessedOrTerminal = ["SETTLED", "PROCESSED", "CONFIRMED", "GATEWAY_ACCEPTED", "SKIPPED", "FAILED"].includes(st);
        const isEligibleForSplitRule = isPostEffectiveDate || isProcessedOrTerminal;

        if (isEligibleForSplitRule) {
          const feeCents = typeof ord.splitAmountCents === "number" && !isNaN(ord.splitAmountCents) ? ord.splitAmountCents : 50;
          const feeReais = feeCents / 100;
          expectedFeeTotal += feeReais;

          const st = (ord.splitStatus || "PENDING").toUpperCase();
          if (st === "SETTLED") {
            settledFeeTotal += feeReais;
            settledCount += 1;
          } else if (st === "PROCESSED" || st === "CONFIRMED" || st === "GATEWAY_ACCEPTED") {
            processedFeeTotal += feeReais;
            processedCount += 1;
          } else if (st === "SKIPPED") {
            skippedFeeTotal += feeReais;
            skippedCount += 1;
          } else if (st === "FAILED") {
            failedFeeTotal += feeReais;
            failedCount += 1;
          } else {
            // PENDING or REQUESTED
            pendingFeeTotal += feeReais;
            pendingCount += 1;
          }
        }
      }
    }

    const dailyEvolution: DailyEvolutionItem[] = Array.from(dailyMap.values()).map((d) => ({
      date: d.date,
      label: d.label,
      ordersCount: d.ordersCount,
      gmv: Number(d.gmv.toFixed(2)),
      pixGenerated: d.pixGenerated,
    }));

    // 3. Top Sellers Ranking (Single aggregated SQL query)
    const sellerRankingRaw = await db
      .select({
        sellerId: users.id,
        sellerName: users.name,
        sellerEmail: users.email,
        storeName: stores.name,
        storeSlug: stores.slug,
        paidOrdersCount: sql<number>`count(case when ${orders.status} = 'paid' then 1 end)`,
        approvedGmv: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' then cast(${orders.total} as numeric) else 0 end), 0)`,
        processedFees: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' and ${orders.splitStatus} in ('PROCESSED', 'CONFIRMED', 'GATEWAY_ACCEPTED') then cast(${orders.splitAmountCents} as numeric) / 100 else 0 end), 0)`,
        totalFeesExpected: sql<number>`coalesce(sum(case when ${orders.status} = 'paid' and (${orders.createdAt} >= ${PLATFORM_SPLIT_EFFECTIVE_DATE} or ${orders.splitStatus} in ('SETTLED', 'PROCESSED', 'CONFIRMED', 'GATEWAY_ACCEPTED')) then cast(coalesce(${orders.splitAmountCents}, 50) as numeric) / 100 else 0 end), 0)`,
      })
      .from(users)
      .leftJoin(stores, eq(stores.ownerId, users.id))
      .leftJoin(
        orders,
        and(eq(orders.storeId, stores.id), and(gte(orders.createdAt, startDate), lt(orders.createdAt, endDate)))
      )
      .where(eq(users.role, "seller"))
      .groupBy(users.id, users.name, users.email, stores.id, stores.name, stores.slug)
      .orderBy(desc(sql`coalesce(sum(case when ${orders.status} = 'paid' then cast(${orders.total} as numeric) else 0 end), 0)`))
      .limit(10);

    const sellerRanking: SellerRankingItem[] = sellerRankingRaw.map((s) => ({
      sellerId: s.sellerId,
      sellerName: s.sellerName,
      sellerEmail: s.sellerEmail,
      storeName: s.storeName || null,
      storeSlug: s.storeSlug || null,
      paidOrdersCount: Number(s.paidOrdersCount || 0),
      approvedGmv: Number(Number(s.approvedGmv || 0).toFixed(2)),
      processedFees: Number(Number(s.processedFees || 0).toFixed(2)),
      totalFeesExpected: Number(Number(s.totalFeesExpected || 0).toFixed(2)),
    }));

    // 4. Recent Sales (Last 10 paid orders)
    const recentSalesRaw = await db
      .select({
        id: orders.id,
        total: orders.total,
        status: orders.status,
        paymentMethod: orders.paymentMethod,
        splitStatus: orders.splitStatus,
        splitAmountCents: orders.splitAmountCents,
        createdAt: orders.createdAt,
        customerFirstName: telegramCustomers.firstName,
        customerUsername: telegramCustomers.username,
        storeName: stores.name,
        sellerName: users.name,
      })
      .from(orders)
      .innerJoin(telegramCustomers, eq(orders.customerId, telegramCustomers.id))
      .innerJoin(stores, eq(orders.storeId, stores.id))
      .innerJoin(users, eq(stores.ownerId, users.id))
      .where(and(eq(orders.status, "paid"), gte(orders.createdAt, startDate), lt(orders.createdAt, endDate)))
      .orderBy(desc(orders.createdAt))
      .limit(10);

    const recentSales = recentSalesRaw.map((s) => ({
      id: s.id,
      total: Number(s.total),
      status: s.status,
      paymentMethod: s.paymentMethod,
      splitStatus: s.splitStatus,
      splitAmountCents: s.splitAmountCents,
      createdAt: s.createdAt.toISOString(),
      customerName: s.customerFirstName || (s.customerUsername ? `@${s.customerUsername}` : "Cliente Telegram"),
      storeName: s.storeName,
      sellerName: s.sellerName,
    }));

    return {
      period: resolution.period,
      periodLabel: resolution.periodLabel,
      granularity,
      fromKey: resolution.fromKey,
      toKey: resolution.toKey,
      ongoing: endDate.getTime() === now.getTime(),
      updatedAt: new Intl.DateTimeFormat("pt-BR", {
        timeZone: BUSINESS_TIMEZONE,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(now),
      startDate: resolution.startDate.toISOString(),
      endDate: resolution.endDate.toISOString(),
      kpis: {
        sellers: {
          total: totalSellers,
          current: currSellers,
          changePercent: this.calculatePercentage(currSellers, prevSellers),
        },
        stores: {
          total: totalStores,
          current: currStores,
          changePercent: this.calculatePercentage(currStores, prevStores),
        },
        bots: {
          total: totalBots,
          current: currBots,
          changePercent: this.calculatePercentage(currBots, prevBots),
        },
        products: {
          total: totalProducts,
          current: currProducts,
          changePercent: this.calculatePercentage(currProducts, prevProducts),
        },
        telegramCustomers: {
          total: totalCustomers,
          current: currCustomers,
          changePercent: this.calculatePercentage(currCustomers, prevCustomers),
        },
        paidOrders: {
          total: totalPaidOrders,
          current: currPaidOrders,
          changePercent: this.calculatePercentage(currPaidOrders, prevPaidOrders),
        },
        gmv: {
          total: Number(totalGmv.toFixed(2)),
          current: Number(currGmv.toFixed(2)),
          changePercent: this.calculatePercentage(currGmv, prevGmv),
        },
        processedFees: {
          total: Number(totalProcessedFees.toFixed(2)),
          current: Number(currProcessedFees.toFixed(2)),
          changePercent: this.calculatePercentage(currProcessedFees, prevProcessedFees),
        },
      },
      salesAndPayments: {
        pixGeneratedCount,
        pixPaidCount,
        pixConversionRate,
        paidOrdersCount: currPaidOrders,
        gmvApproved: Number(currGmv.toFixed(2)),
        dailyEvolution,
      },
      platformFees: {
        expectedFeeTotal: Number(expectedFeeTotal.toFixed(2)),
        processedFeeTotal: Number(processedFeeTotal.toFixed(2)),
        processedCount,
        settledFeeTotal: Number(settledFeeTotal.toFixed(2)),
        settledCount,
        pendingFeeTotal: Number(pendingFeeTotal.toFixed(2)),
        pendingCount,
        skippedFeeTotal: Number(skippedFeeTotal.toFixed(2)),
        skippedCount,
        failedFeeTotal: Number(failedFeeTotal.toFixed(2)),
        failedCount,
      },
      sellerRanking,
      telegramStats: {
        totalBots,
        activeBots: totalBots,
        totalCustomers,
        newCustomersPeriod: currCustomers,
        attributionNote:
          "Os pedidos e faturamentos são liquidados por loja. O WebGran não realiza atribuições artificiais de faturamento a bots específicos caso múltiplos bots estejam vinculados à mesma loja.",
      },
      recentSales,
    };
  }
}

