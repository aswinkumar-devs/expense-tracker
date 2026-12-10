import { useState } from 'react';
import {
  Copy,
  Download,
  Landmark,
  MoreVertical,
  Plus,
  Sparkles,
  Tag,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_ACCOUNTS, daysInMonth, shortDayLabel, type SalaryEntry } from './types';
import { currentMonthKey, formatINR, formatMonthLabel } from '../../lib/utils';

type ReportTab = 'overview' | 'categories' | 'accounts';

export type AccountSummaryRow = {
  account: string;
  inflow: number;
  outflow: number;
  net: number;
  count: number;
};

export type CategoryBreakdownRow = {
  category: string;
  kind: 'expense' | 'saving';
  total: number;
  count: number;
};

type Props = {
  monthKey: string;
  salary: number;
  extraIncome: number;
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  cashInHand: number;
  savingsGoal: number;
  entries: SalaryEntry[];
  categoryBreakdown: CategoryBreakdownRow[];
  accountSummary: AccountSummaryRow[];
  activeCategoryFilter: string;
  activeAccountFilter: string;
  hasPrevEntries: boolean;
  prevMonthLabel: string;
  onToggleCategoryFilter: (category: string) => void;
  onToggleAccountFilter: (account: string) => void;
  onEditGoal: () => void;
  onAddAccount: (name: string) => boolean;
  onRemoveAccount: (name: string) => void;
  onExportCSV: () => void;
  onCopyPrevious: () => void;
  onBackupJSON: () => void;
  onRestoreJSON: () => void;
  onClearMonth: () => void;
};

function WalletDonut({
  totalIncome,
  totalExpenses,
  totalSavings,
  cashInHand,
}: {
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  cashInHand: number;
}) {
  const size = 98;
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  const positiveLeft = Math.max(0, cashInHand);
  const base = Math.max(totalIncome, totalExpenses + totalSavings + positiveLeft, 1);

  const expShare = Math.min(1, totalExpenses / base);
  const savShare = Math.min(1 - expShare, totalSavings / base);
  const leftShare = Math.max(0, 1 - expShare - savShare);

  const expLen = expShare * circ;
  const savLen = savShare * circ;
  const leftLen = leftShare * circ;

  const savePct = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;
  const hasAny = totalIncome > 0 || totalExpenses > 0 || totalSavings > 0;

  return (
    <div className="relative flex flex-col items-center justify-center shrink-0">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-white/15"
        />
        {hasAny && leftLen > 0.5 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={stroke}
            strokeDasharray={`${leftLen} ${circ}`}
            strokeDashoffset={-(expLen + savLen)}
            strokeLinecap="butt"
            style={
              {
                '--ring-circ': circ,
                '--ring-offset': -(expLen + savLen),
              } as React.CSSProperties
            }
            className="animate-ring-draw transition-all duration-500"
          />
        )}
        {hasAny && savLen > 0.5 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#34d399"
            strokeWidth={stroke}
            strokeDasharray={`${savLen} ${circ}`}
            strokeDashoffset={-expLen}
            strokeLinecap="butt"
            style={
              {
                '--ring-circ': circ,
                '--ring-offset': -expLen,
              } as React.CSSProperties
            }
            className="animate-ring-draw transition-all duration-500"
          />
        )}
        {hasAny && expLen > 0.5 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#fb7185"
            strokeWidth={stroke}
            strokeDasharray={`${expLen} ${circ}`}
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
        <b className="text-sm leading-none text-white tabular-nums">
          {hasAny ? `${savePct}%` : '—'}
        </b>
        <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-sky-100/80">
          Saved
        </span>
      </div>
    </div>
  );
}

export function WalletReport({
  monthKey,
  salary,
  extraIncome,
  totalIncome,
  totalExpenses,
  totalSavings,
  cashInHand,
  savingsGoal,
  entries,
  categoryBreakdown,
  accountSummary,
  activeCategoryFilter,
  activeAccountFilter,
  hasPrevEntries,
  prevMonthLabel,
  onToggleCategoryFilter,
  onToggleAccountFilter,
  onEditGoal,
  onAddAccount,
  onRemoveAccount,
  onExportCSV,
  onCopyPrevious,
  onBackupJSON,
  onRestoreJSON,
  onClearMonth,
}: Props) {
  const [reportTab, setReportTab] = useState<ReportTab>('overview');
  const [catFilter, setCatFilter] = useState<'all' | 'expense' | 'saving'>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [addingAcc, setAddingAcc] = useState(false);
  const [newAcc, setNewAcc] = useState('');

  const reportTabs: Array<{ id: ReportTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'categories', label: 'Categories' },
    { id: 'accounts', label: 'Accounts' },
  ];
  const activeIdx = reportTabs.findIndex((t) => t.id === reportTab);

  const isCurrentMonth = monthKey === currentMonthKey();
  const totalMonthDays = daysInMonth(monthKey);
  const todayDayNum = new Date().getDate();
  const remainingDays = isCurrentMonth ? Math.max(1, totalMonthDays - todayDayNum + 1) : totalMonthDays;
  const dailySafeSpend = Math.max(0, cashInHand) / remainingDays;
  const dailyAvgSpend = totalExpenses / (isCurrentMonth ? Math.max(1, todayDayNum) : totalMonthDays);

  const saveRate = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;
  const saveHealth =
    totalIncome === 0
      ? 'Set salary'
      : saveRate >= 25
      ? 'Excellent'
      : saveRate >= 15
      ? 'Healthy'
      : saveRate > 0
      ? 'Building'
      : 'No savings';

  const goalPct = savingsGoal > 0 ? Math.min(100, Math.round((totalSavings / savingsGoal) * 100)) : 0;
  const goalReached = savingsGoal > 0 && totalSavings >= savingsGoal;

  const topExpenseCat = categoryBreakdown.find((c) => c.kind === 'expense');

  const expenseDayMap = new Map<string, number>();
  for (const e of entries) {
    if (e.kind === 'expense') {
      expenseDayMap.set(e.date, (expenseDayMap.get(e.date) || 0) + e.amount);
    }
  }
  const peakSpendDay = [...expenseDayMap.entries()].reduce<[string, number] | null>(
    (best, cur) => (!best || cur[1] > best[1] ? cur : best),
    null
  );

  const visibleCats =
    catFilter === 'all' ? categoryBreakdown : categoryBreakdown.filter((c) => c.kind === catFilter);
  const catDenom = Math.max(
    visibleCats.reduce((max, c) => Math.max(max, c.total), 0),
    1
  );

  function submitAccount() {
    const trimmed = newAcc.trim();
    if (!trimmed) return;
    if (onAddAccount(trimmed)) {
      setNewAcc('');
      setAddingAcc(false);
    }
  }

  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/25 bg-gradient-to-br from-indigo-900/90 via-blue-800/85 to-teal-700/80 dark:from-[#0f172a]/95 dark:via-[#1e1b4b]/90 dark:to-[#0f3a4a]/90 backdrop-blur-xl text-white shadow-[0_14px_34px_-8px_rgba(30,58,138,0.45),inset_0_1px_0_rgba(255,255,255,0.28)]">
      <div
        aria-hidden="true"
        className="animate-bubble-a pointer-events-none absolute -top-14 -right-12 w-44 h-44 rounded-full bg-cyan-300/15 blur-xl"
      />
      <div
        aria-hidden="true"
        className="animate-bubble-b pointer-events-none absolute -bottom-16 -left-10 w-40 h-40 rounded-full bg-violet-300/15 blur-xl"
      />

      {/* Report Header */}
      <div className="relative z-10 flex items-center justify-between px-4 py-3 border-b border-white/15">
        <div>
          <h2 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Sparkles size={13} className="text-cyan-300" />
            Monthly Report
          </h2>
          <p className="text-[10px] font-medium text-sky-100/80">{formatMonthLabel(monthKey)} summary</p>
        </div>
        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={onExportCSV}
            className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm transition"
          >
            <Download size={12} /> CSV
          </button>
          <button
            type="button"
            aria-label="More wallet actions"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="w-[30px] h-[30px] rounded-full inline-flex items-center justify-center border border-white/25 bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm transition"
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
                {hasPrevEntries && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onCopyPrevious();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-white/10"
                  >
                    <Copy size={13} className="text-blue-600 dark:text-sky-400" />
                    <span className="truncate">Copy {prevMonthLabel}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onBackupJSON();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-white/10"
                >
                  <Download size={13} className="text-sky-500" />
                  <span>Backup Wallet JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onRestoreJSON();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-white/10"
                >
                  <Upload size={13} className="text-emerald-500" />
                  <span>Restore Wallet JSON</span>
                </button>
                {entries.length > 0 && (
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
      <div className="relative z-10 px-4 pt-3">
        <div className="relative grid grid-cols-3 p-1 rounded-2xl bg-white/12 border border-white/20 backdrop-blur-sm">
          <span
            aria-hidden="true"
            style={{ transform: `translateX(${activeIdx * 100}%)` }}
            className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-xl bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
          />
          {reportTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setReportTab(t.id)}
              className={`relative z-10 py-1.5 text-[11px] font-semibold transition-colors ${
                reportTab === t.id
                  ? 'text-indigo-950 font-bold'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="relative z-10 p-4">
        {reportTab === 'overview' && (
          <div key="rep-overview" className="animate-tab-in space-y-3">
            {/* Donut + Statement */}
            <div className="flex items-center gap-4">
              <WalletDonut
                totalIncome={totalIncome}
                totalExpenses={totalExpenses}
                totalSavings={totalSavings}
                cashInHand={cashInHand}
              />
              <div className="flex-1 min-w-0 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-sky-100/80">Monthly Salary</span>
                  <span className="font-semibold tabular-nums text-white">{formatINR(salary)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sky-100/80">Extra Income</span>
                  <span className="font-semibold tabular-nums text-cyan-200">
                    +{formatINR(extraIncome)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sky-100/80">
                    <span className="w-2 h-2 rounded-full bg-rose-400" />
                    Expenses
                  </span>
                  <span className="font-semibold tabular-nums text-rose-200">
                    -{formatINR(totalExpenses)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sky-100/80">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Savings
                  </span>
                  <span className="font-semibold tabular-nums text-emerald-200">
                    {formatINR(totalSavings)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-white/15">
                  <span className="flex items-center gap-1.5 font-semibold text-white">
                    <span className="w-2 h-2 rounded-full bg-sky-300" />
                    Net Balance
                  </span>
                  <b
                    className={`tabular-nums ${
                      cashInHand < 0 ? 'text-rose-200' : 'text-white'
                    }`}
                  >
                    {formatINR(cashInHand)}
                  </b>
                </div>
              </div>
            </div>

            {/* Savings Goal Progress */}
            <div className="rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <Target size={13} className="text-emerald-300" />
                  Savings Goal
                </span>
                {savingsGoal > 0 ? (
                  <span
                    className={`text-[11px] font-semibold ${
                      goalReached
                        ? 'inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-emerald-200 animate-goal-shine'
                        : 'text-sky-100/90'
                    }`}
                  >
                    {goalReached ? 'Goal Reached!' : `${goalPct}% · ${formatINR(savingsGoal - totalSavings)} left`}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onEditGoal}
                    className="text-[11px] font-semibold text-emerald-200 hover:text-white hover:underline"
                  >
                    Set target →
                  </button>
                )}
              </div>
              {savingsGoal > 0 && (
                <div className="h-1.5 bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="progress-shimmer h-full bg-gradient-to-r from-emerald-300 via-teal-200 to-white rounded-full transition-all duration-500"
                    style={{ width: `${goalPct}%` }}
                  />
                </div>
              )}
            </div>

            {/* 2x2 Clean Insights */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm px-3 py-2">
                <span className="block text-[10px] font-medium text-sky-100/75">Savings Rate</span>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <b className="text-sm text-emerald-200 tabular-nums">{saveRate}%</b>
                  <span className="text-[10px] font-medium text-sky-100/80">{saveHealth}</span>
                </div>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm px-3 py-2">
                <span className="block text-[10px] font-medium text-sky-100/75">
                  {isCurrentMonth ? `Safe Spend (${remainingDays}d left)` : 'Daily Avg Spend'}
                </span>
                <b className="mt-0.5 block text-sm text-white tabular-nums">
                  {formatINR(isCurrentMonth ? dailySafeSpend : dailyAvgSpend)}/day
                </b>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm px-3 py-2">
                <span className="block text-[10px] font-medium text-sky-100/75">Top Expense</span>
                <b className="mt-0.5 block truncate text-xs text-white">
                  {topExpenseCat ? `${topExpenseCat.category} · ${formatINR(topExpenseCat.total)}` : '—'}
                </b>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm px-3 py-2">
                <span className="block text-[10px] font-medium text-sky-100/75">Peak Spend Day</span>
                <b className="mt-0.5 block truncate text-xs text-white">
                  {peakSpendDay ? `${shortDayLabel(peakSpendDay[0])} · ${formatINR(peakSpendDay[1])}` : '—'}
                </b>
              </div>
            </div>
          </div>
        )}

        {reportTab === 'categories' && (
          <div key="rep-cats" className="animate-tab-in space-y-2.5">
            {categoryBreakdown.length === 0 ? (
              <p className="py-6 text-center text-xs text-sky-100/80">
                Log expenses or savings to see category analytics.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    {(['all', 'expense', 'saving'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setCatFilter(k)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                          catFilter === k
                            ? 'bg-white text-indigo-950 shadow-sm'
                            : 'text-white/80 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {k === 'all' ? 'All' : k === 'expense' ? 'Expenses' : 'Savings'}
                      </button>
                    ))}
                  </div>
                  <span className="text-[10px] font-medium text-sky-100/75">Tap to filter ledger</span>
                </div>

                <div className="space-y-2">
                  {visibleCats.map((item, idx) => {
                    const barPct = Math.max(4, Math.round((item.total / catDenom) * 100));
                    const sharePct = totalIncome > 0 ? Math.round((item.total / totalIncome) * 100) : 0;
                    const isActive = activeCategoryFilter === item.category;
                    return (
                      <button
                        key={`${item.kind}-${item.category}`}
                        type="button"
                        onClick={() => onToggleCategoryFilter(item.category)}
                        className={`w-full text-left rounded-2xl p-2.5 transition ${
                          isActive
                            ? 'bg-white/20 ring-1 ring-white/50'
                            : 'bg-white/10 hover:bg-white/15'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="flex items-center gap-1.5 font-medium text-white truncate">
                            <Tag size={11} className={item.kind === 'saving' ? 'text-emerald-300' : 'text-rose-300'} />
                            <span className="truncate">{item.category}</span>
                            <span className="text-[10px] text-sky-100/75 font-normal">({item.count}x)</span>
                          </span>
                          <b className="tabular-nums shrink-0 ml-2 text-white">
                            {formatINR(item.total)}{' '}
                            {sharePct > 0 && <span className="text-[10px] font-normal text-sky-100/75">({sharePct}%)</span>}
                          </b>
                        </div>
                        <div className="h-1.5 bg-white/15 rounded-full overflow-hidden">
                          <div
                            className={`animate-bar-right h-full rounded-full ${
                              item.kind === 'saving'
                                ? 'bg-gradient-to-r from-emerald-300 to-teal-200'
                                : 'bg-gradient-to-r from-rose-300 to-amber-200'
                            }`}
                            style={{ width: `${barPct}%`, animationDelay: `${idx * 35}ms` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                  {visibleCats.length === 0 && (
                    <p className="py-4 text-center text-xs text-sky-100/80">No entries in this view.</p>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {reportTab === 'accounts' && (
          <div key="rep-accs" className="animate-tab-in space-y-2">
            <div className="divide-y divide-white/15">
              {accountSummary.map((row) => {
                const isCustom = !DEFAULT_ACCOUNTS.includes(row.account);
                const isActive = activeAccountFilter === row.account;
                return (
                  <div
                    key={row.account}
                    className={`flex items-center justify-between gap-2 py-2 px-2 rounded-xl transition ${
                      isActive ? 'bg-white/15' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleAccountFilter(row.account)}
                      className="min-w-0 flex-1 text-left flex items-center gap-2.5"
                    >
                      <span className="w-8 h-8 rounded-xl bg-white/15 text-cyan-200 flex items-center justify-center shrink-0">
                        <Landmark size={14} />
                      </span>
                      <div className="min-w-0">
                        <b className="block truncate text-xs text-white">{row.account}</b>
                        <span className="block text-[10px] font-medium text-sky-100/75 tabular-nums">
                          In {formatINR(row.inflow)} · Out {formatINR(row.outflow)}
                        </span>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <b
                        className={`text-xs tabular-nums ${
                          row.net < 0 ? 'text-rose-200' : 'text-white'
                        }`}
                      >
                        {formatINR(row.net)}
                      </b>
                      {isCustom && row.count === 0 && (
                        <button
                          type="button"
                          aria-label={`Remove ${row.account}`}
                          onClick={() => onRemoveAccount(row.account)}
                          className="p-1 text-white/70 hover:text-rose-200 rounded"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {addingAcc ? (
              <div className="flex gap-1.5 pt-1">
                <input
                  autoFocus
                  value={newAcc}
                  onChange={(e) => setNewAcc(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitAccount();
                    }
                  }}
                  placeholder="Account name (e.g. HDFC, GPay)…"
                  className="flex-1 rounded-xl border border-white/25 bg-white/15 px-3 py-1.5 text-base sm:text-xs text-white placeholder:text-white/60 focus:outline-none focus:ring-2 focus:ring-cyan-300/60"
                />
                <button
                  type="button"
                  onClick={submitAccount}
                  className="px-3 py-1 rounded-xl bg-white text-indigo-950 text-xs font-bold"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingAcc(false);
                    setNewAcc('');
                  }}
                  className="px-2 py-1 text-xs text-white/80 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAddingAcc(true)}
                className="w-full py-2 rounded-xl border border-dashed border-white/30 text-xs font-semibold text-white hover:bg-white/10 flex items-center justify-center gap-1 transition"
              >
                <Plus size={13} /> Add Account
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
