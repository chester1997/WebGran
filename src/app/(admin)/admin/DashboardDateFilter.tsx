"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { AdminDashboardPeriod } from "@/lib/analytics/admin-dashboard-service";

export type DashboardFilterValue = { period: AdminDashboardPeriod; from?: string; to?: string };

const QUICK: { id: AdminDashboardPeriod; label: string }[] = [
  { id: "today", label: "Hoje" },
  { id: "yesterday", label: "Ontem" },
  { id: "week", label: "Esta semana" },
  { id: "7d", label: "7 dias" },
  { id: "month", label: "Este mês" },
  { id: "lastMonth", label: "Mês passado" },
  { id: "30d", label: "30 dias" },
  { id: "90d", label: "90 dias" },
];

const WEEK = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Data de hoje no fuso da WebGran, "AAAA-MM-DD" */
export function businessTodayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const toUtc = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (key: string, n: number) => fromUtc(toUtc(key) + n * 86400000);
export const fmtKey = (key: string, withYear = true) => {
  const [y, m, d] = key.split("-");
  return withYear ? `${d}/${m}/${y}` : `${d}/${m}`;
};

export function DashboardDateFilter({
  value,
  onChange,
  fromKey,
  toKey,
  disabled,
}: {
  value: DashboardFilterValue;
  onChange: (v: DashboardFilterValue) => void;
  /** Dias que o servidor resolveu para o período atual */
  fromKey?: string;
  toKey?: string;
  disabled?: boolean;
}) {
  const today = businessTodayKey();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Um dia só aparece com setas para andar de dia em dia
  const singleDay = fromKey && toKey && fromKey === toKey ? fromKey : null;
  const stepDay = (n: number) => {
    if (!singleDay) return;
    const next = addDays(singleDay, n);
    if (next > today) return;
    if (next === today) onChange({ period: "today" });
    else if (next === addDays(today, -1)) onChange({ period: "yesterday" });
    else onChange({ period: "custom", from: next, to: next });
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const customLabel =
    value.period === "custom" && value.from
      ? value.to && value.to !== value.from
        ? `${fmtKey(value.from, false)} – ${fmtKey(value.to)}`
        : fmtKey(value.from)
      : "Escolher data";

  const chip = (on: boolean) =>
    `h-8 px-3 rounded-[7px] text-[13px] whitespace-nowrap transition-colors cursor-pointer disabled:cursor-default ${
      on ? "bg-[#2563eb] text-white font-semibold" : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.04]"
    }`;

  return (
    <div className="flex items-center gap-2 min-w-0">
      <div
        role="group"
        aria-label="Período"
        className="min-w-0 flex gap-0.5 bg-[#131316] border border-[#232328] rounded-[10px] p-[3px] overflow-x-auto no-scrollbar"
      >
        {QUICK.map((q) => (
          <button
            key={q.id}
            type="button"
            disabled={disabled}
            aria-pressed={value.period === q.id}
            onClick={() => onChange({ period: q.id })}
            className={chip(value.period === q.id)}
          >
            {q.label}
          </button>
        ))}
      </div>

      <div className="shrink-0 flex items-center gap-2">
        <div ref={boxRef} className="relative">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className={`h-[38px] px-3 rounded-[10px] border inline-flex items-center gap-2 text-[13px] whitespace-nowrap transition-colors cursor-pointer ${
              value.period === "custom"
                ? "bg-[#2563eb]/15 border-[#3b82f6]/60 text-white font-semibold"
                : "bg-[#131316] border-[#232328] text-[#d4d4d8] hover:border-[#3a3a40]"
            }`}
          >
            <CalendarDays className="w-4 h-4 text-[#60a5fa]" />
            <span className={value.period === "custom" ? "" : "hidden sm:inline"}>{customLabel}</span>
          </button>
          {open && (
            <CalendarPopover
              today={today}
              initialFrom={value.period === "custom" ? value.from : fromKey}
              initialTo={value.period === "custom" ? value.to : toKey}
              onApply={(from, to) => {
                setOpen(false);
                if (from === to && from === today) onChange({ period: "today" });
                else if (from === to && from === addDays(today, -1)) onChange({ period: "yesterday" });
                else onChange({ period: "custom", from, to });
              }}
              onClose={() => setOpen(false)}
            />
          )}
        </div>

        {singleDay && (
          <div className="flex items-center bg-[#131316] border border-[#232328] rounded-[10px] p-[3px]">
            <button
              type="button"
              disabled={disabled}
              onClick={() => stepDay(-1)}
              aria-label="Dia anterior"
              title="Dia anterior"
              className="w-8 h-8 rounded-[7px] flex items-center justify-center text-[#a1a1aa] hover:text-white hover:bg-white/[0.05] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={disabled || singleDay >= today}
              onClick={() => stepDay(1)}
              aria-label="Próximo dia"
              title="Próximo dia"
              className="w-8 h-8 rounded-[7px] flex items-center justify-center text-[#a1a1aa] hover:text-white hover:bg-white/[0.05] cursor-pointer disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CalendarPopover({
  today,
  initialFrom,
  initialTo,
  onApply,
  onClose,
}: {
  today: string;
  initialFrom?: string;
  initialTo?: string;
  onApply: (from: string, to: string) => void;
  onClose: () => void;
}) {
  const [from, setFrom] = useState<string | null>(initialFrom || null);
  const [to, setTo] = useState<string | null>(initialTo || initialFrom || null);
  const [hover, setHover] = useState<string | null>(null);
  const [month, setMonth] = useState(() => (initialTo || today).slice(0, 7)); // "AAAA-MM"

  const cells = useMemo(() => {
    const first = `${month}-01`;
    const dow = (new Date(toUtc(first)).getUTCDay() + 6) % 7; // segunda = 0
    const start = addDays(first, -dow);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [month]);

  const [y, m] = month.split("-").map(Number);
  const shiftMonth = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const canNext = `${month}-01` < `${today.slice(0, 7)}-01`;

  const pick = (key: string) => {
    if (key > today) return;
    // Sem início ou seleção já completa: começa outra
    if (!from || to) {
      setFrom(key);
      setTo(null);
      return;
    }
    if (key < from) {
      setTo(from);
      setFrom(key);
    } else setTo(key);
  };

  const lo = from && (to || hover) ? ((to || hover)! < from ? (to || hover)! : from) : from;
  const hi = from && (to || hover) ? ((to || hover)! < from ? from : (to || hover)!) : from;

  const presets: { label: string; from: string; to: string }[] = [
    { label: "Hoje", from: today, to: today },
    { label: "Ontem", from: addDays(today, -1), to: addDays(today, -1) },
    { label: "Últimos 7 dias", from: addDays(today, -6), to: today },
    { label: "Últimos 15 dias", from: addDays(today, -14), to: today },
    { label: "Últimos 60 dias", from: addDays(today, -59), to: today },
  ];

  const summary = from ? (to && to !== from ? `${fmtKey(from)} a ${fmtKey(to)}` : to ? fmtKey(from) : `${fmtKey(from)} · escolha o fim ou aplique`) : "Clique no dia (ou no primeiro e no último)";

  return (
    <div
      role="dialog"
      aria-label="Escolher data"
      className="absolute z-50 mt-2 right-0 w-[min(560px,calc(100vw-32px))] bg-[#141416] border border-[#2a2a2f] rounded-[12px] shadow-[0_16px_40px_rgba(0,0,0,0.6)] flex flex-col sm:flex-row overflow-hidden"
    >
      <div className="sm:w-[150px] shrink-0 p-2 border-b sm:border-b-0 sm:border-r border-[#232328] flex sm:flex-col gap-1 overflow-x-auto">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setFrom(p.from);
              setTo(p.to);
              setMonth(p.to.slice(0, 7));
            }}
            className={`h-8 px-2.5 rounded-[6px] text-left text-[12.5px] whitespace-nowrap transition-colors cursor-pointer ${
              from === p.from && to === p.to ? "bg-[#3b82f6]/15 text-white font-medium" : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.04]"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex-1 p-3.5">
        <div className="flex items-center justify-between mb-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Mês anterior"
            className="w-8 h-8 rounded-[6px] flex items-center justify-center text-[#a1a1aa] hover:text-white hover:bg-white/[0.05] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-[13.5px] font-semibold text-white">
            {MONTHS[m - 1]} {y}
          </span>
          <button
            type="button"
            onClick={() => canNext && shiftMonth(1)}
            disabled={!canNext}
            aria-label="Próximo mês"
            className="w-8 h-8 rounded-[6px] flex items-center justify-center text-[#a1a1aa] hover:text-white hover:bg-white/[0.05] cursor-pointer disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-y-1 text-center" onMouseLeave={() => setHover(null)}>
          {WEEK.map((w) => (
            <span key={w} className="h-7 flex items-center justify-center text-[11px] font-medium text-[#71717a]">
              {w}
            </span>
          ))}
          {cells.map((key) => {
            const inMonth = key.slice(0, 7) === month;
            const future = key > today;
            const isEdge = key === lo || key === hi;
            const inRange = !!(lo && hi && key > lo && key < hi);
            return (
              <button
                key={key}
                type="button"
                disabled={future}
                onClick={() => pick(key)}
                onMouseEnter={() => from && !to && setHover(key)}
                className={`relative h-9 text-[13px] tabular-nums transition-colors ${
                  future ? "text-[#3f3f46] cursor-default" : "cursor-pointer"
                } ${
                  isEdge
                    ? "bg-[#2563eb] text-white font-semibold rounded-[6px]"
                    : inRange
                    ? "bg-[#3b82f6]/15 text-white"
                    : future
                    ? ""
                    : `${inMonth ? "text-[#e4e4e7]" : "text-[#52525b]"} hover:bg-white/[0.06] rounded-[6px]`
                }`}
              >
                {Number(key.slice(8))}
                {key === today && !isEdge && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#3b82f6]" />}
              </button>
            );
          })}
        </div>

        <div className="mt-3 pt-3 border-t border-[#232328] flex items-center gap-2">
          <span className="flex-1 min-w-0 text-[12px] text-[#a1a1aa] truncate">{summary}</span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-[6px] text-[12.5px] text-[#a1a1aa] hover:text-white hover:bg-white/[0.05] inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Fechar
          </button>
          <button
            type="button"
            disabled={!from}
            onClick={() => from && onApply(from, to || from)}
            className="h-8 px-3.5 rounded-[6px] bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-default"
          >
            Aplicar
          </button>
        </div>
      </div>
    </div>
  );
}
