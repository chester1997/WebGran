"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus, Package, Search, Store, TrendingUp, Users, Wallet, ShoppingBag } from "lucide-react";
import AdminPageHeader from "../../AdminPageHeader";
import { FieldSelect } from "@/app/(seller)/seller/products/v2/FieldSelect";
import { TOP_PRODUCTS_PERIODS, type TopProductRow, type TopProductsPeriod } from "@/lib/analytics/top-products-shared";

type SortKey = "quantity" | "revenue" | "orders" | "growth";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "quantity", label: "Unidades" },
  { value: "revenue", label: "Faturamento" },
  { value: "orders", label: "Pedidos" },
  { value: "growth", label: "Crescimento" },
];

const PAGE = 50;

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const int = (n: number) => n.toLocaleString("pt-BR");

function when(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const days = Math.floor(h / 24);
  if (days < 30) return `há ${days} ${days === 1 ? "dia" : "dias"}`;
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function Trend({ now, prev }: { now: number; prev: number | null }) {
  if (prev === null) return <span className="text-[#52525b]">—</span>;
  if (prev === 0) {
    return now > 0 ? (
      <span className="inline-flex items-center gap-0.5 text-[#60a5fa] font-medium">
        <ArrowUpRight className="w-3.5 h-3.5" /> Novo
      </span>
    ) : (
      <span className="text-[#52525b]">—</span>
    );
  }
  const pct = Math.round(((now - prev) / prev) * 100);
  if (pct === 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-[#a1a1aa]">
        <Minus className="w-3.5 h-3.5" /> 0%
      </span>
    );
  const up = pct > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${up ? "text-[#4ade80]" : "text-[#f87171]"}`}
      title={`Período anterior: ${int(prev)} un.`}
    >
      {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
      {up ? "+" : ""}
      {pct}%
    </span>
  );
}

function growthScore(r: TopProductRow) {
  if (r.previousQuantity === null) return 0;
  if (r.previousQuantity === 0) return r.quantity > 0 ? Number.MAX_SAFE_INTEGER / 2 + r.quantity : 0;
  return (r.quantity - r.previousQuantity) / r.previousQuantity;
}

export default function TopProductsClient({
  rows,
  period,
  error,
}: {
  rows: TopProductRow[];
  period: TopProductsPeriod;
  error: string | null;
}) {
  const [q, setQ] = useState("");
  const [store, setStore] = useState("");
  const [sort, setSort] = useState<SortKey>("quantity");
  const [shown, setShown] = useState(PAGE);

  const storeOptions = useMemo(() => {
    const m = new Map<string, { name: string; qty: number }>();
    for (const r of rows) {
      const cur = m.get(r.storeId) || { name: r.storeName, qty: 0 };
      cur.qty += r.quantity;
      m.set(r.storeId, cur);
    }
    return [
      { value: "", label: "Todas as lojas" },
      ...Array.from(m.entries())
        .sort((a, b) => b[1].qty - a[1].qty)
        .map(([id, s]) => ({ value: id, label: s.name, hint: `${int(s.qty)} un.` })),
    ];
  }, [rows]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = rows.filter(
      (r) => (!store || r.storeId === store) && (!t || r.title.toLowerCase().includes(t) || r.storeName.toLowerCase().includes(t))
    );
    const key: Record<SortKey, (r: TopProductRow) => number> = {
      quantity: (r) => r.quantity,
      revenue: (r) => r.revenue,
      orders: (r) => r.orders,
      growth: growthScore,
    };
    return [...list].sort((a, b) => key[sort](b) - key[sort](a) || b.quantity - a.quantity);
  }, [rows, q, store, sort]);

  const totals = useMemo(() => {
    let qty = 0;
    let revenue = 0;
    const stores = new Set<string>();
    for (const r of filtered) {
      qty += r.quantity;
      revenue += r.revenue;
      stores.add(r.storeId);
    }
    return { qty, revenue, products: filtered.length, stores: stores.size };
  }, [filtered]);

  const maxQty = filtered.reduce((m, r) => Math.max(m, r.quantity), 0) || 1;
  const visible = filtered.slice(0, shown);
  const periodLabel = TOP_PRODUCTS_PERIODS.find((p) => p.value === period)?.label || "";

  const tiles = [
    { label: "Unidades vendidas", value: int(totals.qty), icon: ShoppingBag },
    { label: "Faturamento", value: brl(totals.revenue), icon: Wallet },
    { label: "Produtos com venda", value: int(totals.products), icon: Package },
    { label: "Lojas", value: int(totals.stores), icon: Store },
  ];

  return (
    <div className="space-y-5 w-full min-w-0 pb-16">
      <AdminPageHeader
        title="Mais vendidos"
        subtitle="Os produtos que mais saem em todas as lojas, contando só pedidos pagos."
        badge={
          <span className="inline-flex items-center h-6 px-2 rounded-[6px] bg-[#3b82f6]/10 border border-[#3b82f6]/25 text-[11px] font-semibold text-[#60a5fa]">
            Em teste
          </span>
        }
      />

      {/* Período */}
      <div className="flex flex-wrap items-center gap-1.5">
        {TOP_PRODUCTS_PERIODS.map((p) => {
          const on = p.value === period;
          return (
            <Link
              key={p.value}
              href={`/admin/top-products?period=${p.value}`}
              scroll={false}
              className={`h-9 px-3.5 inline-flex items-center rounded-[8px] border text-[13px] font-medium transition-colors ${
                on ? "bg-[#3b82f6] border-[#3b82f6] text-white" : "bg-white/[0.03] border-white/10 text-zinc-300 hover:border-white/20"
              }`}
            >
              {p.label}
            </Link>
          );
        })}
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-[10px] border border-white/[0.08] bg-[#111113] p-4">
            <div className="flex items-center gap-2 text-[12px] text-zinc-400">
              <span className="w-7 h-7 rounded-[6px] bg-[#3b82f6]/10 flex items-center justify-center">
                <t.icon className="w-4 h-4 text-[#3b82f6]" />
              </span>
              {t.label}
            </div>
            <p className="mt-2.5 text-[20px] sm:text-[22px] font-bold text-white tabular-nums tracking-tight truncate">{t.value}</p>
          </div>
        ))}
      </div>

      {/* Filtros */}
      <div className="flex flex-col lg:flex-row gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Buscar produto ou loja"
            className="w-full h-10 pl-9 pr-3 rounded-[8px] bg-[#111113] border border-[#2a2a2f] text-[13px] text-white placeholder:text-zinc-500 outline-none focus:border-[#3b82f6]"
          />
        </div>
        <div className="w-full lg:w-[240px]">
          <FieldSelect
            value={store}
            onChange={(v) => {
              setStore(v);
              setShown(PAGE);
            }}
            options={storeOptions}
            ariaLabel="Filtrar por loja"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-[8px] bg-[#111113] border border-[#2a2a2f] overflow-x-auto">
          {SORTS.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => setSort(s.value)}
              className={`h-8 px-3 rounded-[6px] text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                sort === s.value ? "bg-[#3b82f6]/15 text-white" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-[10px] border border-red-500/25 bg-red-500/[0.06] p-4 text-[13px] text-red-300">{error}</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[10px] border border-white/[0.08] bg-[#111113] py-14 text-center">
          <TrendingUp className="w-8 h-8 mx-auto text-zinc-600" />
          <p className="mt-3 text-[14px] text-zinc-300 font-medium">Nenhuma venda em {periodLabel.toLowerCase()}</p>
          <p className="mt-1 text-[12.5px] text-zinc-500">Troque o período ou limpe a busca.</p>
        </div>
      ) : (
        <div className="rounded-[10px] border border-white/[0.08] bg-[#111113] overflow-hidden">
          {/* Cabeçalho (desktop) */}
          <div className="hidden md:grid grid-cols-[44px_minmax(0,1fr)_200px_80px_90px_120px_90px_100px] gap-3 px-4 h-10 items-center border-b border-white/[0.06] text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            <span>#</span>
            <span>Produto</span>
            <span>Unidades</span>
            <span className="text-right">Pedidos</span>
            <span className="text-right">Compradores</span>
            <span className="text-right">Faturamento</span>
            <span className="text-right">Variação</span>
            <span className="text-right">Última venda</span>
          </div>

          <ul className="divide-y divide-white/[0.05]">
            {visible.map((r, i) => {
              const rank = i + 1;
              const pct = Math.max((r.quantity / maxQty) * 100, 2);
              return (
                <li key={r.productId} className="px-4 py-3 hover:bg-white/[0.02] transition-colors">
                  <div className="grid grid-cols-[32px_minmax(0,1fr)] md:grid-cols-[44px_minmax(0,1fr)_200px_80px_90px_120px_90px_100px] gap-3 items-center">
                    <span
                      className={`w-7 h-7 rounded-[6px] flex items-center justify-center text-[12px] font-bold tabular-nums ${
                        rank <= 3 ? "bg-[#3b82f6] text-white" : "bg-white/[0.05] text-zinc-400"
                      }`}
                    >
                      {rank}
                    </span>

                    <div className="flex items-center gap-3 min-w-0">
                      <span className="shrink-0 w-11 h-[58px] rounded-[6px] overflow-hidden bg-white/[0.05] border border-white/[0.06] flex items-center justify-center">
                        {r.coverUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={r.coverUrl} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        ) : (
                          <Package className="w-4 h-4 text-zinc-600" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-white truncate" title={r.title}>
                          {r.title}
                        </p>
                        <p className="mt-0.5 text-[12px] text-zinc-500 truncate">
                          <span className="text-zinc-400">{r.storeName}</span> · {brl(r.price)}
                          {r.status !== "active" && <span className="ml-1.5 text-[#fbbf24]">· inativo</span>}
                        </p>
                        {/* Celular: números embaixo do nome */}
                        <div className="md:hidden mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-zinc-400">
                          <span className="text-white font-semibold tabular-nums">{int(r.quantity)} un.</span>
                          <span className="tabular-nums">{brl(r.revenue)}</span>
                          <span className="tabular-nums">{int(r.orders)} pedidos</span>
                          <Trend now={r.quantity} prev={r.previousQuantity} />
                        </div>
                      </div>
                    </div>

                    <div className="hidden md:flex items-center gap-2.5">
                      <div className="flex-1 h-2 rounded-[3px] bg-white/[0.05] overflow-hidden">
                        <div className="h-full rounded-[3px] bg-[#3b82f6]" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-14 text-right text-[13.5px] font-bold text-white tabular-nums">{int(r.quantity)}</span>
                    </div>
                    <span className="hidden md:block text-right text-[13px] text-zinc-300 tabular-nums">{int(r.orders)}</span>
                    <span className="hidden md:flex justify-end items-center gap-1 text-[13px] text-zinc-300 tabular-nums">
                      <Users className="w-3.5 h-3.5 text-zinc-600" />
                      {int(r.buyers)}
                    </span>
                    <span className="hidden md:block text-right text-[13px] font-medium text-white tabular-nums">{brl(r.revenue)}</span>
                    <span className="hidden md:block text-right text-[12.5px]">
                      <Trend now={r.quantity} prev={r.previousQuantity} />
                    </span>
                    <span className="hidden md:block text-right text-[12px] text-zinc-500">{when(r.lastSaleAt)}</span>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="px-4 py-3 border-t border-white/[0.06] flex items-center justify-between gap-3 text-[12.5px] text-zinc-500">
            <span>
              Mostrando {int(visible.length)} de {int(filtered.length)} produtos
              {period !== "all" && " · variação comparada ao período anterior de mesmo tamanho"}
            </span>
            {visible.length < filtered.length && (
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE)}
                className="h-8 px-3 rounded-[6px] border border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/20 font-medium"
              >
                Ver mais
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
