import { useState } from 'react';
import {
  Calendar,
  Download,
  MoreVertical,
  Repeat,
  Route,
  Settings,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import type { ExpenseRow } from '../../lib/types';
import { currentMonthKey, formatDateShort, formatINR, formatMonthLabel } from '../../lib/utils';

type ReportTab = 'overview' | 'routes' | 'days';

export type RouteBreakdownRow = {
  columnId: string;
  label: string;
  total: number;
  count: number;
};

type Props = {
  monthKey: string;
  budget: number;
  total: number;
  todayTotal: number;
  left: number;
  avg: number;
  projection: number;
  last7DaysTotal: number;
  prevMonthDelta: number | null;
  rows: ExpenseRow[];
  routeBreakdown: RouteBreakdownRow[];
  dailyTotals: Array<[string, number]>;
  activeRouteFilter: string;
  selectedDayFilter: string | null;
  onToggleRouteFilter: (columnId: string) => void;
  onSelectDay: (date: string) => void;
  onEditBudget: () => void;
  onExportCSV: () => void;
  onRepeatYesterday: () => void;
  onOpenSettings: () => void;
  onClearMonth: () => void;
};

function BudgetDonut({ budget, total }: { budget: number; total: number }) {
  const size = 98;
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  const hasBudget = budget > 0;
  const rawPct = hasBudget ? (total / budget) * 100 : total > 0 ? 100 : 0;
  const spentFrac = hasBudget ? Math.min(1, total / budget) : total > 0 ? 1 : 0;
  const leftFrac = hasBudget ? Math.max(0, 1 - spentFrac) : 0;

  const spentLen = spentFrac * circ;
  const leftLen = leftFrac * circ;

  const ringColors =
    rawPct >= 100
      ? ['#fb7185', '#f43f5e', '#e11d48']
      : rawPct >= 80
      ? ['#fde047', '#f59e0b', '#ea580c']
      : ['#6366f1', '#3b82f6', '#06b6d4'];

  return (
    <div className="relative flex flex-col items-center justify-center shrink-0">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <defs>
          <linearGradient id="budget-donut-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={ringColors[0]} />
            <stop offset="50%" stopColor={ringColors[1]} />
            <stop offset="100%" stopColor={ringColors[2]} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-cyan-100/80 dark:text-white/10"
        />
        {(hasBudget || total > 0) && leftLen > 0.5 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#14b8a6"
            strokeOpacity="0.34"
            strokeWidth={stroke}
            strokeDasharray={`${leftLen} ${circ}`}
            strokeDashoffset={-spentLen}
            strokeLinecap="butt"
            style={
              {
                '--ring-circ': circ,
                '--ring-offset': -spentLen,
              } as React.CSSProperties
            }
            className="animate-ring-draw transition-all duration-500"
          />
        )}
        {(hasBudget || total > 0) && spentLen > 0.5 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="url(#budget-donut-grad)"
            strokeWidth={stroke}
            strokeDasharray={`${spentLen} ${circ}`}
            strokeDashoffset={0}
            strokeLinecap="butt"
            style={
              {
                '--ring-circ': circ,
                '--ring-offset': 0,
              } as React.CSSProperties
            }
            className="animate-ring-draw transition-all duration-500"
          />
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <b
          className={`text-sm leading-none tabular-nums ${
            rawPct >= 100
              ? 'text-rose-600 dark:text-red-400'
              : 'text-slate-900 dark:text-white'
          }`}
        >
          {hasBudget ? `${Math.round(rawPct)}%` : total > 0 ? '100%' : '—'}
        </b>
        <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          {rawPct > 100 ? 'Over' : 'Used'}
        </span>
      </div>
    </div>
  );
}

export function ExpenseReport({
  monthKey,
  budget,
  total,
  todayTotal,
  left,
  avg,
  projection,
  last7DaysTotal,
  prevMonthDelta,
  rows,
  routeBreakdown,
  dailyTotals,
  activeRouteFilter,
  selectedDayFilter,
  onToggleRouteFilter,
  onSelectDay,
  onEditBudget,
  onExportCSV,
  onRepeatYesterday,
  onOpenSettings,
  onClearMonth,
}: Props) {
  const [reportTab, setReportTab] = useState<ReportTab>('overview');
  const [menuOpen, setMenuOpen] = useState(false);

  const reportTabs: Array<{ id: ReportTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'routes', label: 'Routes' },
    { id: 'days', label: 'Days' },
  ];
  const activeIdx = reportTabs.findIndex((t) => t.id === reportTab);

  const isCurrentMonth = monthKey === currentMonthKey();
  const [y, m] = monthKey.split('-').map(Number);
  const totalMonthDays = new Date(y, m, 0).getDate();
  const remainingDays = isCurrentMonth ? Math.max(1, totalMonthDays - new Date().getDate() + 1) : totalMonthDays;
  const safeDaily = Math.max(0, left) / remainingDays;

  const activeDaysCount = dailyTotals.length;
  const activeDayAvg = activeDaysCount > 0 ? total / activeDaysCount : 0;
  const topRoute = routeBreakdown[0] || null;
  const peakDay = dailyTotals.reduce<[string, number] | null>(
    (best, cur) => (!best || cur[1] > best[1] ? cur : best),
    null
  );

  const projTarget = isCurrentMonth ? projection : total;
  const projPct = budget > 0 ? Math.min(100, Math.round((projTarget / budget) * 100)) : 0;
  const projStatus =
    budget <= 0
      ? null
      : projTarget > budget
      ? { text: 'Over Pace', cls: 'bg-rose-500/15 text-rose-600 dark:text-red-400' }
      : projTarget >= budget * 0.85
      ? { text: 'Tight Pace', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300' }
      : { text: 'On Track', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' };

  const routeDenom = Math.max(
    routeBreakdown.reduce((max, r) => Math.max(max, r.total), 0),
    1
  );

  const recentDays = dailyTotals.slice(-14);
  const maxDayVal = Math.max(...recentDays.map((d) => d[1]), 1);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-cyan-200/80 dark:border-cyan-400/20 bg-gradient-to-br from-cyan-50/90 via-sky-50/85 to-white/95 dark:from-slate-900/90 dark:via-[#082f49]/80 dark:to-slate-900/90 backdrop-blur-xl shadow-[0_14px_34px_-10px_rgba(6,182,212,0.2),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_14px_34px_-10px_rgba(0,0,0,0.65)]">
      {/* Report Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-blue-100/80 dark:border-white/10">
        <div>
          <h2 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Sparkles size={13} className="text-blue-600 dark:text-sky-400" />
            Monthly Report
          </h2>
          <p className="text-[10px] font-medium text-slate-600 dark:text-slate-300">{formatMonthLabel(monthKey)} summary</p>
        </div>
        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={onExportCSV}
            className="inline-flex items-center gap-1 rounded-xl border border-blue-200/80 dark:border-blue-400/20 bg-blue-50/75 dark:bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-100/80 dark:hover:bg-sky-500/25 transition"
          >
            <Download size={12} /> CSV
          </button>
          <button
            type="button"
            aria-label="More expense actions"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="icon-btn !min-h-[30px] !min-w-[30px] border border-blue-200/75 dark:border-blue-400/20"
          >
            <MoreVertical size={14} />
          </button>

          {menuOpen && (
            <>
              <button
                type="button"
                aria-label="Close menu"
                className="fixed inset-0 z-30 cursor-default"
                onClick={() => setMenuOpen(false)}
              />
              <div className="animate-menu-in absolute right-0 top-9 z-40 w-48 rounded-2xl border border-blue-200/80 dark:border-blue-400/20 bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl shadow-xl p-1 space-y-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onRepeatYesterday();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-white/10"
                >
                  <Repeat size={13} className="text-blue-600 dark:text-sky-400" />
                  <span>Repeat yesterday</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-white/10"
                >
                  <Settings size={13} className="text-sky-500" />
                  <span>Routes &amp; backup</span>
                </button>
                {rows.length > 0 && (
                  <>
                    <div className="border-t border-slate-100 dark:border-white/10 my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onClearMonth();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-rose-600 dark:text-red-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 size={13} />
                      <span>Clear month entries</span>
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Animated Segmented Control */}
      <div className="px-3 pt-2.5">
        <div className="relative grid grid-cols-3 p-1 rounded-xl bg-blue-50/85 dark:bg-white/5 border border-blue-100/70 dark:border-white/10">
          <span
            aria-hidden="true"
            style={{ transform: `translateX(${activeIdx * 100}%)` }}
            className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-white dark:bg-[#0f172a] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
          />
          {reportTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setReportTab(t.id)}
              className={`relative z-10 py-1.5 text-[11px] font-semibold transition-colors ${
                reportTab === t.id
                  ? 'text-blue-600 dark:text-sky-300'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="p-3">
        {reportTab === 'overview' && (
          <div key="exp-rep-overview" className="animate-tab-in space-y-3">
            {/* Donut + Statement */}
            <div className="flex items-center gap-4">
              <BudgetDonut budget={budget} total={total} />
              <div className="flex-1 min-w-0 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Monthly Budget</span>
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatINR(budget)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="w-2 h-2 rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500" />
                    Spent So Far
                  </span>
                  <span className="font-semibold tabular-nums text-rose-600 dark:text-red-400">
                    -{formatINR(total)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Today&apos;s Spend</span>
                  <span className="font-semibold tabular-nums text-blue-600 dark:text-sky-400">
                    {formatINR(todayTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Active Days</span>
                  <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                    {activeDaysCount} {activeDaysCount === 1 ? 'day' : 'days'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-blue-100/80 dark:border-white/10">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <span className="w-2 h-2 rounded-full bg-teal-400" />
                    Budget Left
                  </span>
                  <b
                    className={`tabular-nums ${
                      left < 0 ? 'text-rose-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {formatINR(left)}
                  </b>
                </div>
              </div>
            </div>

            {/* Projection / Pace Tracker */}
            <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/45 dark:bg-blue-950/20 px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                  <Target size={13} className="text-sky-500" />
                  {isCurrentMonth ? `Projected ${formatINR(projection)}` : 'Budget Utilization'}
                </span>
                {budget > 0 && projStatus ? (
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${projStatus.cls}`}>
                    {projStatus.text}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onEditBudget}
                    className="text-[11px] font-semibold text-blue-600 dark:text-sky-400 hover:underline"
                  >
                    Set budget →
                  </button>
                )}
              </div>
              {budget > 0 && (
                <div className="h-1.5 bg-blue-100/80 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`progress-shimmer h-full rounded-full transition-all duration-500 ${
                      projTarget > budget
                        ? 'bg-gradient-to-r from-rose-500 to-red-500'
                        : projTarget >= budget * 0.85
                        ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                        : 'bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400'
                    }`}
                    style={{ width: `${projPct}%` }}
                  />
                </div>
              )}
            </div>

            {/* 2x2 Clean Insights */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/45 dark:bg-blue-950/20 px-2.5 py-2">
                <span className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">Daily Average</span>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <b className="text-sm text-slate-900 dark:text-white tabular-nums">{formatINR(avg)}/day</b>
                </div>
              </div>

              <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/45 dark:bg-blue-950/20 px-2.5 py-2">
                <span className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">
                  {isCurrentMonth && budget > 0 ? `Safe Limit (${remainingDays}d left)` : 'Last 7 Days'}
                </span>
                <b className="mt-0.5 block text-sm text-blue-600 dark:text-sky-400 tabular-nums">
                  {isCurrentMonth && budget > 0 ? `${formatINR(safeDaily)}/day` : formatINR(last7DaysTotal)}
                </b>
              </div>

              <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/45 dark:bg-blue-950/20 px-2.5 py-2">
                <span className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">Top Route</span>
                <b className="mt-0.5 block truncate text-xs text-slate-900 dark:text-white">
                  {topRoute ? `${topRoute.label} · ${formatINR(topRoute.total)}` : '—'}
                </b>
              </div>

              <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/45 dark:bg-blue-950/20 px-2.5 py-2">
                <span className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">
                  {prevMonthDelta !== null ? 'vs Last Month' : 'Peak Day'}
                </span>
                {prevMonthDelta !== null ? (
                  <b
                    className={`mt-0.5 block text-sm tabular-nums ${
                      prevMonthDelta > 0
                        ? 'text-rose-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {prevMonthDelta >= 0 ? '+' : ''}
                    {Math.round(prevMonthDelta)}%
                  </b>
                ) : (
                  <b className="mt-0.5 block truncate text-xs text-slate-900 dark:text-white">
                    {peakDay ? `${formatDateShort(peakDay[0])} · ${formatINR(peakDay[1])}` : '—'}
                  </b>
                )}
              </div>
            </div>
          </div>
        )}

        {reportTab === 'routes' && (
          <div key="exp-rep-routes" className="animate-tab-in space-y-2">
            {routeBreakdown.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-600 dark:text-slate-300">
                Log expenses to see route breakdown.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {routeBreakdown.length} active {routeBreakdown.length === 1 ? 'route' : 'routes'}
                  </span>
                  <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">Tap to filter ledger</span>
                </div>
                <div className="space-y-1.5">
                  {routeBreakdown.map((item, idx) => {
                    const barPct = Math.max(4, Math.round((item.total / routeDenom) * 100));
                    const sharePct = total > 0 ? Math.round((item.total / total) * 100) : 0;
                    const isActive = activeRouteFilter === item.columnId;
                    return (
                      <button
                        key={item.columnId}
                        type="button"
                        onClick={() => onToggleRouteFilter(item.columnId)}
                        className={`w-full text-left rounded-xl p-2 transition ${
                          isActive
                            ? 'bg-blue-50/90 dark:bg-sky-500/15 ring-1 ring-blue-300 dark:ring-sky-500/40'
                            : 'hover:bg-blue-50/50 dark:hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100 truncate">
                            <Route size={11} className="text-blue-600 dark:text-sky-400 shrink-0" />
                            <span className="truncate">{item.label}</span>
                            <span className="text-[10px] text-slate-600 dark:text-slate-300 font-normal">({item.count}x)</span>
                          </span>
                          <b className="tabular-nums shrink-0 ml-2 text-slate-900 dark:text-white">
                            {formatINR(item.total)}{' '}
                            {sharePct > 0 && (
                              <span className="text-[10px] font-normal text-slate-600 dark:text-slate-300">({sharePct}%)</span>
                            )}
                          </b>
                        </div>
                        <div className="h-1.5 bg-blue-100/80 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="animate-bar-right h-full rounded-full bg-gradient-to-r from-blue-600 to-sky-400"
                            style={{ width: `${barPct}%`, animationDelay: `${idx * 35}ms` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {reportTab === 'days' && (
          <div key="exp-rep-days" className="animate-tab-in space-y-3">
            {recentDays.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-600 dark:text-slate-300">
                No daily spending recorded for this month yet.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-100">
                    <Calendar size={12} className="text-sky-500" />
                    Recent {recentDays.length} {recentDays.length === 1 ? 'day' : 'days'}
                  </span>
                  {peakDay && (
                    <span className="rounded-full bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/60 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      Peak: {formatDateShort(peakDay[0])} · {formatINR(peakDay[1])}
                    </span>
                  )}
                </div>

                <div className="h-[120px] flex items-end gap-1.5 pt-2">
                  {recentDays.map(([d, val], idx) => {
                    const h = Math.max(12, Math.round((val / maxDayVal) * 100));
                    const isPeak = peakDay?.[0] === d;
                    const isSel = selectedDayFilter === d;
                    const barColor = isPeak
                      ? 'bg-gradient-to-t from-rose-500 to-amber-400'
                      : isSel
                      ? 'bg-gradient-to-t from-sky-500 to-cyan-300'
                      : 'bg-gradient-to-t from-blue-600 to-sky-400';
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onSelectDay(d)}
                        title={`${formatDateShort(d)}: ${formatINR(val)}`}
                        className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-[12px] hover:opacity-90 active:scale-95 transition"
                      >
                        <div className="w-full flex-1 flex items-end">
                          <div
                            className={`animate-bar-up w-full rounded-t transition-all ${barColor}`}
                            style={{ height: `${h}%`, animationDelay: `${Math.min(idx * 22, 240)}ms` }}
                          />
                        </div>
                        <span className="text-[9px] font-medium text-slate-600 dark:text-slate-300 leading-none">{Number(d.slice(8))}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-blue-100/80 dark:border-white/10">
                  <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/45 dark:bg-blue-950/20 px-2.5 py-1.5">
                    <span className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">Avg per Active Day</span>
                    <b className="text-xs text-slate-900 dark:text-white tabular-nums">
                      {formatINR(activeDayAvg)}
                    </b>
                  </div>
                  <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/45 dark:bg-blue-950/20 px-2.5 py-1.5">
                    <span className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">7-Day Total</span>
                    <b className="text-xs text-blue-600 dark:text-sky-400 tabular-nums">
                      {formatINR(last7DaysTotal)}
                    </b>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
