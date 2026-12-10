import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ChevronDown,
  Pencil,
  Plus,
  Receipt,
  Repeat,
  Route,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { ColumnDef, ExpenseRow, MonthData, Store } from '../../lib/types';
import { averageDaily, monthlyTotal, remainingBudget, todaysExpense } from '../../lib/calculator';
import { useAnimatedNumber } from '../../lib/useAnimatedNumber';
import { currentMonthKey, formatDateShort, formatINR, formatMonthLabel, MONTH_NAMES, todayISO } from '../../lib/utils';
import { LedgerPagination } from '../LedgerPagination';
import { ExpenseReport, type RouteBreakdownRow } from './ExpenseReport';

type SortOrder = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';
type PeriodFilter = 'all' | 'today' | 'week';

type Props = {
  store: Store;
  month: MonthData;
  visibleColumns: ColumnDef[];
  flashKey: number;
  onSetBudget: (budget: number) => void;
  onQuickAdd: (columnId: string) => void;
  onOpenSheet: (row?: ExpenseRow, columnId?: string, date?: string) => void;
  onRemoveRow: (row: ExpenseRow) => void;
  onRepeatYesterday: () => void;
  onExportCSV: () => void;
  onOpenSettings: () => void;
  onClearMonth: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
};

export function DailyExpenseTracker({
  store,
  month,
  visibleColumns,
  flashKey,
  onSetBudget,
  onQuickAdd,
  onOpenSheet,
  onRemoveRow,
  onRepeatYesterday,
  onExportCSV,
  onOpenSettings,
  onClearMonth,
  notify,
}: Props) {
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterRoute, setFilterRoute] = useState<string>('all');
  const [filterPeriod, setFilterPeriod] = useState<PeriodFilter>('all');
  const [sortBy, setSortBy] = useState<SortOrder>('date_desc');
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [showAll, setShowAll] = useState(false);

  const ledgerTopRef = useRef<HTMLDivElement>(null);
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpenDay(null);
    setEditingBudget(false);
    setPage(0);
    setShowAll(false);
  }, [month.monthKey]);

  useEffect(() => {
    setPage(0);
  }, [filterRoute, filterPeriod, query, sortBy]);

  const rows = month.rows;
  const today = todayISO();
  const total = monthlyTotal(rows);
  const todayTotal = todaysExpense(rows, today);
  const left = remainingBudget(month.budget, rows);
  const avg = averageDaily(rows, month.monthKey);

  const isCurrentMonth = month.monthKey === currentMonthKey();
  const [y, m] = month.monthKey.split('-').map(Number);
  const totalMonthDays = new Date(y, m, 0).getDate();
  const todayDayNum = new Date().getDate();
  const projection = isCurrentMonth ? (total / Math.max(1, todayDayNum)) * totalMonthDays : 0;
  const remainingDays = isCurrentMonth ? Math.max(1, totalMonthDays - todayDayNum + 1) : totalMonthDays;
  const safeDaily = Math.max(0, left) / remainingDays;
  const budgetPct = month.budget > 0 ? (total / month.budget) * 100 : 0;

  const animSpent = useAnimatedNumber(total);
  const animToday = useAnimatedNumber(todayTotal);
  const animLeft = useAnimatedNumber(left);

  // Today count per route for quick-add subtle feedback
  const todayRouteCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      if (r.date === today) map.set(r.columnId, (map.get(r.columnId) || 0) + 1);
    }
    return map;
  }, [rows, today]);

  // Yesterday summary for smart pill
  const yesterdayTotal = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const yISO = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const yRows = store.months[yISO.slice(0, 7)]?.rows.filter((r) => r.date === yISO) || [];
    return yRows.reduce((s, r) => s + r.amount, 0);
  }, [store.months]);

  // Last 7 days & vs previous month for bottom report
  const last7DaysTotal = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    const weekStartISO = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return rows.filter((r) => r.date >= weekStartISO).reduce((s, r) => s + r.amount, 0);
  }, [rows]);

  const prevMonthDelta = useMemo(() => {
    const keys = Object.keys(store.months).sort();
    const idx = keys.indexOf(month.monthKey);
    if (idx <= 0) return null;
    const prev = store.months[keys[idx - 1]];
    if (!prev) return null;
    const prevTotal = monthlyTotal(prev.rows);
    if (prevTotal <= 0) return null;
    return ((total - prevTotal) / prevTotal) * 100;
  }, [store.months, month.monthKey, total]);

  const routeBreakdown = useMemo<RouteBreakdownRow[]>(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const r of rows) {
      const cur = map.get(r.columnId) || { total: 0, count: 0 };
      cur.total += r.amount;
      cur.count++;
      map.set(r.columnId, cur);
    }
    return [...map.entries()]
      .map(([columnId, v]) => {
        const col = store.schema.columns.find((c) => c.id === columnId);
        return {
          columnId,
          label: col?.shortLabel || col?.label || 'Other',
          total: v.total,
          count: v.count,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [rows, store.schema.columns]);

  const dailyTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.date, (map.get(r.date) || 0) + r.amount);
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 6);
    const weekStartISO = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`;

    return rows
      .filter((r) => filterRoute === 'all' || r.columnId === filterRoute)
      .filter((r) => {
        if (filterPeriod === 'today') return r.date === today;
        if (filterPeriod === 'week') return r.date >= weekStartISO;
        return true;
      })
      .filter((r) => {
        if (!q) return true;
        const col = store.schema.columns.find((c) => c.id === r.columnId);
        return (
          r.date.includes(q) ||
          (r.note && r.note.toLowerCase().includes(q)) ||
          (col?.label.toLowerCase().includes(q) ?? false) ||
          (col?.shortLabel?.toLowerCase().includes(q) ?? false) ||
          String(r.amount).includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'date_asc') return a.date.localeCompare(b.date);
        if (sortBy === 'amount_desc') return b.amount - a.amount;
        if (sortBy === 'amount_asc') return a.amount - b.amount;
        return b.date.localeCompare(a.date);
      });
  }, [rows, filterRoute, filterPeriod, query, sortBy, today, store.schema.columns]);

  const filteredSum = useMemo(() => filtered.reduce((s, r) => s + r.amount, 0), [filtered]);

  const dayGroups = useMemo(() => {
    const map = new Map<string, ExpenseRow[]>();
    for (const r of filtered) {
      const a = map.get(r.date) || [];
      a.push(r);
      map.set(r.date, a);
    }
    return [...map.entries()];
  }, [filtered]);

  const activeFilterCount =
    (filterRoute !== 'all' ? 1 : 0) +
    (filterPeriod !== 'all' ? 1 : 0) +
    (sortBy !== 'date_desc' ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0 || query.trim() !== '';

  function resetFilters() {
    setFilterRoute('all');
    setFilterPeriod('all');
    setSortBy('date_desc');
    setQuery('');
  }

  function handleToggleRouteFilter(columnId: string) {
    setFilterRoute((prev) => (prev === columnId ? 'all' : columnId));
    ledgerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function handleSelectDayFromReport(date: string) {
    const nextSort = sortBy === 'amount_desc' || sortBy === 'amount_asc' ? 'date_desc' : sortBy;
    if (nextSort !== sortBy) setSortBy(nextSort);
    if (!showAll) {
      const targetGroups =
        nextSort === 'date_asc'
          ? [...dayGroups].sort((a, b) => a[0].localeCompare(b[0]))
          : dayGroups;
      const idx = targetGroups.findIndex(([d]) => d === date);
      if (idx >= 0) setPage(Math.floor(idx / 5));
    }
    setOpenDay((prev) => (prev === date ? null : date));
    ledgerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function jumpToReport() {
    reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const PAGE_SIZE = 5;
  const isDateGrouped = sortBy === 'date_desc' || sortBy === 'date_asc';
  const totalListItems = isDateGrouped ? dayGroups.length : filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalListItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleDayGroups = showAll
    ? dayGroups
    : dayGroups.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const visibleFlatRows = showAll
    ? filtered
    : filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const rangeStart = safePage * PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalListItems, (safePage + 1) * PAGE_SIZE);
  const unitLabel = isDateGrouped ? 'days' : 'entries';

  return (
    <div className="space-y-3">
      {/* 1. Clean Animated Hero Card */}
      <section
        key={flashKey}
        className={`${flashKey > 0 ? 'animate-card-flash' : ''} hero-card overflow-hidden rounded-2xl border backdrop-blur-lg ${
          budgetPct >= 100
            ? 'border-rose-300/80 bg-gradient-to-br from-rose-50/90 to-white/80 shadow-sm dark:border-rose-500/35 dark:from-rose-950/50 dark:to-[#070b14]/80'
            : budgetPct >= 80
            ? 'border-amber-300/80 bg-gradient-to-br from-amber-50/90 to-white/80 shadow-sm dark:border-amber-500/35 dark:from-amber-950/40 dark:to-[#070b14]/80'
            : 'border-blue-200/80 bg-gradient-to-br from-white/90 via-blue-50/75 to-sky-100/70 shadow-[0_8px_24px_-6px_rgba(37,99,235,0.16)] dark:border-blue-400/25 dark:from-[#081020]/85 dark:via-[#0b152a]/75 dark:to-[#071c33]/75 dark:shadow-[0_10px_28px_-6px_rgba(37,99,235,0.22)]'
        }`}
      >
        {/* Header with Inline Budget Edit */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-blue-200/60 dark:border-white/10">
          <div className="flex items-center gap-1.5 min-w-0">
            <Receipt size={14} className="text-blue-600 dark:text-sky-400 shrink-0" />
            <b className="text-xs truncate text-slate-900 dark:text-white">{formatMonthLabel(month.monthKey)} · Expenses</b>
          </div>

          {editingBudget ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = Math.max(0, Number(budgetInput) || 0);
                onSetBudget(v);
                setEditingBudget(false);
                notify('Budget updated');
              }}
              className="flex items-center gap-1"
            >
              <input
                autoFocus
                inputMode="decimal"
                type="number"
                min="0"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                placeholder="Budget"
                className="input-base !w-24 py-0.5 px-1.5 text-base sm:text-xs font-semibold"
              />
              <button
                type="submit"
                className="px-2 py-0.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-500 text-white text-[11px] font-semibold"
              >
                Save
              </button>
              <button
                type="button"
                aria-label="Cancel budget edit"
                onClick={() => setEditingBudget(false)}
                className="px-1 text-slate-400"
              >
                <X size={13} />
              </button>
            </form>
          ) : (
              <button
                type="button"
                onClick={() => {
                  setBudgetInput(String(month.budget || ''));
                  setEditingBudget(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-sky-400 hover:opacity-80 transition"
              >
                <span>Budget {formatINR(month.budget)}</span>
                <Pencil size={11} />
              </button>
            )}
          </div>

          {/* 3 Clean KPI Numbers */}
          <div className="grid grid-cols-3 divide-x divide-blue-200/60 dark:divide-white/10">
            <div className="px-2 py-3 text-center">
              <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Spent</span>
              <strong className="mt-0.5 block text-base tabular-nums text-slate-950 dark:text-white">
                {formatINR(animSpent)}
              </strong>
            </div>
            <div className="px-2 py-3 text-center">
              <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Today</span>
              <strong className="mt-0.5 block text-base tabular-nums text-blue-600 dark:text-sky-400">
                {formatINR(animToday)}
              </strong>
            </div>
            <div className="px-2 py-3 text-center">
              <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Left</span>
              <strong
                className={`mt-0.5 block text-base tabular-nums ${
                  left < 0 ? 'text-rose-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {formatINR(animLeft)}
              </strong>
            </div>
          </div>

          {/* Sleek Progress Shimmer Bar */}
          <div className="h-1.5 bg-blue-100/80 dark:bg-slate-800/90">
            <div
              className={`progress-shimmer h-full rounded-r-full transition-all duration-500 ${
                budgetPct >= 100
                  ? 'bg-gradient-to-r from-rose-500 to-red-500'
                  : budgetPct >= 80
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                  : 'bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400'
              }`}
              style={{ width: `${Math.min(100, budgetPct)}%` }}
            />
          </div>

          {/* Clean Single-Line Footer */}
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
            <span className="truncate">
              Avg <b className="text-slate-900 dark:text-white">{formatINR(avg)}</b>/day · {rows.length}{' '}
              {rows.length === 1 ? 'entry' : 'entries'}
            </span>
            <span className="truncate">
              {isCurrentMonth && month.budget > 0
                ? left >= 0
                  ? `Safe ${formatINR(safeDaily)}/day`
                  : `Over ${formatINR(Math.abs(left))}`
                : isCurrentMonth
                ? `Proj ${formatINR(projection)}`
                : `${Math.round(budgetPct)}% of budget`}
            </span>
          </div>
        </section>

        {/* 2. Quick Add Route Cards */}
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="glass-pill text-xs font-bold">Quick add</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onRepeatYesterday}
                className="inline-flex items-center gap-1 rounded-xl bg-white/85 dark:bg-[#070c18]/80 backdrop-blur-md border border-blue-200/75 dark:border-sky-400/25 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-sky-300 shadow-sm hover:bg-blue-50 dark:hover:bg-sky-500/20 transition"
              >
                <Repeat size={11} />
                <span>
                  Repeat yesterday{yesterdayTotal > 0 ? ` (${formatINR(yesterdayTotal)})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenSheet()}
                className="glass-pill text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-sky-500/20 transition"
              >
                Custom
              </button>
            </div>
          </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {visibleColumns.map((c, idx) => {
            const routeName = c.shortLabel || c.label;
            const todayCount = todayRouteCounts.get(c.id) || 0;
            return (
              <div
                key={c.id}
                style={{ animationDelay: `${Math.min(idx * 30, 180)}ms` }}
                className="animate-item-in relative min-w-0 rounded-2xl border border-blue-200/75 bg-white/75 backdrop-blur-lg shadow-[0_4px_14px_-2px_rgba(37,99,235,0.08)] hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(37,99,235,0.14)] hover:border-blue-400 dark:border-blue-400/20 dark:bg-[#070c18]/70 dark:shadow-[0_4px_16px_-4px_rgba(0,0,0,0.65)] dark:hover:border-sky-400/45 transition-all duration-200"
              >
                <button
                  type="button"
                  onClick={() => onQuickAdd(c.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onOpenSheet(undefined, c.id);
                  }}
                  className="w-full min-h-[58px] px-3 pr-8 py-2 text-left active:scale-[0.98] transition-transform"
                  aria-label={`Add ${c.label}`}
                >
                  <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-zinc-100">
                    {routeName}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-sky-400">
                    <span>{c.defaultFare ? formatINR(c.defaultFare) : 'Set fare'}</span>
                    {todayCount > 0 && (
                      <span className="rounded-full bg-emerald-500/15 px-1.5 py-0 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">
                        {todayCount}x
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSheet(undefined, c.id)}
                  className="absolute right-1.5 top-1.5 icon-btn !min-h-[34px] !min-w-[34px]"
                  aria-label={`Edit ${c.label}`}
                >
                  <Pencil size={13} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Clean 1-Row Search + Collapsible Filter Drawer */}
      <div ref={ledgerTopRef} className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none z-10 absolute left-3 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-300" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search date, route or note"
              className="input-base pl-9 pr-7"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="z-10 absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-900 dark:text-slate-300"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            className={`h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
              filtersOpen || activeFilterCount > 0
                ? 'border-blue-300 bg-blue-50/85 text-blue-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300'
                : 'border-blue-200/75 bg-white/75 backdrop-blur-lg text-slate-700 dark:border-blue-400/20 dark:bg-[#070c18]/70 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal size={14} />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-indigo-600 dark:bg-cyan-500 text-white text-[10px] flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {filtersOpen && (
          <div className="animate-accordion panel !p-2.5 space-y-2 text-[11px]">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <span className="text-slate-400 shrink-0">Range:</span>
              {(
                [
                  ['all', 'All month'],
                  ['today', 'Today'],
                  ['week', 'Last 7 days'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilterPeriod(id)}
                  className={`chip !min-h-[28px] px-2.5 ${
                    filterPeriod === id
                      ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                      : ''
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              <span className="text-slate-600 dark:text-slate-300 font-medium shrink-0">Route:</span>
              <button
                type="button"
                onClick={() => setFilterRoute('all')}
                className={`chip !min-h-[28px] px-2.5 ${
                  filterRoute === 'all'
                    ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                    : ''
                }`}
              >
                All
              </button>
              {visibleColumns.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFilterRoute(c.id)}
                  className={`chip !min-h-[28px] px-2.5 ${
                    filterRoute === c.id
                      ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                      : ''
                  }`}
                >
                  {c.shortLabel || c.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-blue-100/80 dark:border-white/10">
              <div className="flex items-center gap-1 overflow-x-auto">
                <span className="text-slate-600 dark:text-slate-300 font-medium shrink-0">Sort:</span>
                {(
                  [
                    ['date_desc', 'Newest'],
                    ['date_asc', 'Oldest'],
                    ['amount_desc', 'Highest ₹'],
                    ['amount_asc', 'Lowest ₹'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSortBy(id)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                      sortBy === id
                        ? 'bg-blue-600 text-white dark:bg-sky-500'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-white/5'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="shrink-0 font-semibold text-rose-500 dark:text-red-400 hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}

        {hasActiveFilters && !filtersOpen && (
          <div className="glass-bar">
            <span>
              {filtered.length} {filtered.length === 1 ? 'match' : 'matches'} · Total{' '}
              <b className="text-blue-600 dark:text-sky-400">{formatINR(filteredSum)}</b>
            </span>
            <button type="button" onClick={resetFilters} className="font-semibold text-blue-600 dark:text-sky-400">
              Clear filters
            </button>
          </div>
        )}
        {totalListItems > PAGE_SIZE && (
          <div className="glass-bar">
            <span>
              {showAll ? (
                <>
                  All {totalListItems} {unitLabel} ·{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setShowAll(false);
                      setPage(0);
                    }}
                    className="font-semibold text-blue-600 dark:text-sky-400"
                  >
                    Show {PAGE_SIZE}/page
                  </button>
                </>
              ) : (
                <>
                  {rangeStart}–{rangeEnd} of {totalListItems} {unitLabel}
                </>
              )}
            </span>
            <button
              type="button"
              onClick={jumpToReport}
              className="inline-flex items-center gap-0.5 font-semibold text-blue-600 dark:text-sky-400 hover:underline"
            >
              <ArrowDown size={11} /> Report
            </button>
          </div>
        )}
      </div>

      {/* 4. Collapsible Day Accordions / Sorted List */}
      {filtered.length === 0 ? (
        <section className="flex min-h-[200px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 px-5 text-center dark:border-slate-800">
          <div className="animate-gentle-bob mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-cyan-500/15 dark:text-cyan-400">
            <Receipt size={22} />
          </div>
          <h3 className="text-sm font-semibold">
            {hasActiveFilters ? 'No matching expenses' : 'No expenses yet'}
          </h3>
          <p className="mt-1 max-w-[220px] text-xs leading-5 text-slate-500 dark:text-slate-400">
            {hasActiveFilters
              ? 'Try adjusting your search or active filters.'
              : 'Tap a route above or add a custom entry to get started.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 min-h-[38px] rounded-xl border border-indigo-200 dark:border-cyan-500/30 px-4 text-xs font-semibold text-indigo-600 dark:text-cyan-400"
            >
              Reset filters
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenSheet()}
              className="mt-3 min-h-[40px] rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 px-4 text-sm font-semibold text-white shadow-md shadow-cyan-500/20"
            >
              Add first entry
            </button>
          )}
        </section>
      ) : isDateGrouped ? (
        <div key={`exp-pg-${safePage}-${showAll}`} className="space-y-2">
          {visibleDayGroups.map(([date, entries], idx) => {
            const dayTotal = entries.reduce((s, r) => s + r.amount, 0);
            const isOpen = openDay === date;
            const summaryRoutes = [
              ...new Set(
                entries.map((r) => {
                  const col = visibleColumns.find((c) => c.id === r.columnId);
                  return col?.shortLabel || col?.label || 'Other';
                })
              ),
            ];
            return (
              <section
                key={date}
                style={{ animationDelay: `${Math.min(idx * 25, 160)}ms` }}
                className="animate-item-in overflow-hidden rounded-2xl border border-blue-200/75 bg-white/75 backdrop-blur-lg shadow-[0_4px_14px_-4px_rgba(37,99,235,0.08)] dark:border-blue-400/20 dark:bg-[#070c18]/70 dark:shadow-[0_6px_22px_-4px_rgba(0,0,0,0.65)] transition-all"
              >
                <button
                  type="button"
                  onClick={() => setOpenDay(isOpen ? null : date)}
                  aria-expanded={isOpen}
                  className="flex min-h-[56px] w-full items-center gap-3 px-3 text-left"
                >
                  <div className="flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-xl bg-blue-50/90 text-blue-700 dark:bg-sky-500/15 dark:text-sky-300">
                    <span className="text-[10px] uppercase text-blue-600 dark:text-sky-400">
                      {MONTH_NAMES[Number(date.slice(5, 7)) - 1]?.slice(0, 3)}
                    </span>
                    <b className="text-sm leading-none">{Number(date.slice(8))}</b>
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                      {summaryRoutes.join(' · ')}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <b className="text-sm tabular-nums text-slate-900 dark:text-white">{formatINR(dayTotal)}</b>
                    <ChevronDown
                      size={14}
                      className={`text-slate-500 dark:text-slate-300 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="animate-accordion border-t border-slate-100 dark:border-white/10">
                    {entries.map((r) => {
                      const col = store.schema.columns.find((c) => c.id === r.columnId);
                      return (
                        <div
                          key={r.id}
                          className="flex min-h-[52px] items-center gap-2.5 border-b px-3 py-2 last:border-0 border-slate-100 dark:border-white/5"
                        >
                          <span className="w-7 h-7 rounded-lg bg-blue-50/90 text-blue-600 dark:bg-sky-500/15 dark:text-sky-300 flex items-center justify-center shrink-0">
                            <Route size={13} />
                          </span>
                          <button
                            type="button"
                            className="min-w-0 flex-1 text-left"
                            onClick={() => onOpenSheet(r)}
                          >
                            <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                              {col?.label || 'Other'}
                            </span>
                            {(r.note || r.time) && (
                              <span className="block truncate text-[11px] text-slate-600 dark:text-slate-300">
                                {[r.time, r.note].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </button>
                          <b className="ml-1 text-sm tabular-nums shrink-0 text-slate-900 dark:text-white">
                            {formatINR(r.amount)}
                          </b>
                          <button
                            type="button"
                            aria-label="Edit entry"
                            onClick={() => onOpenSheet(r)}
                            className="icon-btn !min-h-[34px] !min-w-[34px] text-slate-600 dark:text-slate-300 hover:text-blue-600"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete entry"
                            onClick={() => onRemoveRow(r)}
                            className="icon-btn !min-h-[34px] !min-w-[34px] text-rose-500 dark:text-red-400"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => onOpenSheet(undefined, undefined, date)}
                      className="flex w-full items-center justify-center gap-1 py-2 text-xs font-semibold text-blue-600 dark:text-sky-400 hover:bg-blue-50/60 dark:hover:bg-white/5 border-t border-blue-100/80 dark:border-white/10 transition"
                    >
                      <Plus size={14} />
                      Add entries for {formatDateShort(date)}
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <section key={`exp-flat-${safePage}-${showAll}`} className="panel !p-0 overflow-hidden divide-y divide-blue-100/80 dark:divide-white/10">
          {visibleFlatRows.map((r, idx) => {
            const col = store.schema.columns.find((c) => c.id === r.columnId);
            return (
              <div
                key={r.id}
                style={{ animationDelay: `${Math.min(idx * 20, 140)}ms` }}
                className="animate-item-in flex items-center gap-2.5 px-3 py-2.5"
              >
                <span className="w-7 h-7 rounded-lg bg-blue-50/90 text-blue-600 dark:bg-sky-500/15 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <Route size={13} />
                </span>
                <button
                  type="button"
                  onClick={() => onOpenSheet(r)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {col?.shortLabel || col?.label || 'Other'}
                  </span>
                  <span className="block truncate text-[11px] text-slate-600 dark:text-slate-300">
                    {formatDateShort(r.date)}
                    {r.note ? ` · ${r.note}` : ''}
                  </span>
                </button>
                <b className="text-sm tabular-nums shrink-0 text-slate-900 dark:text-white">
                  {formatINR(r.amount)}
                </b>
                <button
                  type="button"
                  aria-label="Edit entry"
                  onClick={() => onOpenSheet(r)}
                  className="icon-btn !min-h-[34px] !min-w-[34px] text-slate-600 dark:text-slate-300 hover:text-blue-600"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Delete entry"
                  onClick={() => onRemoveRow(r)}
                  className="icon-btn !min-h-[34px] !min-w-[34px] text-rose-500 dark:text-red-400"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </section>
      )}

      <LedgerPagination
        page={safePage}
        totalItems={totalListItems}
        pageSize={PAGE_SIZE}
        showAll={showAll}
        unitLabel={unitLabel}
        onPageChange={(next) => {
          setPage(next);
          ledgerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }}
        onToggleShowAll={() => {
          setShowAll((v) => !v);
          setPage(0);
        }}
        onJumpToReport={jumpToReport}
      />

      <div className="flex justify-center">
        <p className="glass-pill text-[11px] font-medium text-slate-700 dark:text-slate-200">
          {rows.length} {rows.length === 1 ? 'entry' : 'entries'} · {formatINR(total)} this month
        </p>
      </div>

      {/* 5. Clean Bottom Report */}
      <div ref={reportRef}>
        <ExpenseReport
          monthKey={month.monthKey}
          budget={month.budget}
          total={total}
          todayTotal={todayTotal}
          left={left}
          avg={avg}
          projection={projection}
          last7DaysTotal={last7DaysTotal}
          prevMonthDelta={prevMonthDelta}
          rows={rows}
          routeBreakdown={routeBreakdown}
          dailyTotals={dailyTotals}
          activeRouteFilter={filterRoute}
          selectedDayFilter={openDay}
          onToggleRouteFilter={handleToggleRouteFilter}
          onSelectDay={handleSelectDayFromReport}
          onEditBudget={() => {
            setBudgetInput(String(month.budget || ''));
            setEditingBudget(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onExportCSV={onExportCSV}
          onRepeatYesterday={onRepeatYesterday}
          onOpenSettings={onOpenSettings}
          onClearMonth={onClearMonth}
        />
      </div>
    </div>
  );
}
