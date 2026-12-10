import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ChevronDown,
  Pencil,
  PiggyBank,
  Plus,
  Repeat,
  Search,
  SlidersHorizontal,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Undo2,
  Wallet,
  X,
} from 'lucide-react';
import { currentMonthKey, formatINR, formatMonthLabel, MONTH_NAMES, todayISO, uid } from '../lib/utils';
import { useAnimatedNumber } from '../lib/useAnimatedNumber';
import { LedgerPagination } from './LedgerPagination';
import {
  clampDateToMonth,
  csvCell,
  daysInMonth,
  KIND_META,
  loadSalaryStore,
  LS_KEY,
  shortDayLabel,
  type EntryKind,
  type SalaryEntry,
  type SalaryMonthData,
  type SalaryStoreV2,
  type SortOrder,
} from './wallet/types';
import { WalletEntrySheet } from './wallet/WalletEntrySheet';
import { WalletReport, type AccountSummaryRow, type CategoryBreakdownRow } from './wallet/WalletReport';

function KindBadgeIcon({ kind }: { kind: EntryKind }) {
  const meta = KIND_META[kind];
  const Icon =
    kind === 'expense'
      ? TrendingDown
      : kind === 'saving'
      ? PiggyBank
      : kind === 'income'
      ? TrendingUp
      : ArrowLeftRight;
  return (
    <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${meta.badgeClass}`}>
      <Icon size={13} />
    </span>
  );
}

function dayNetDisplay(entries: SalaryEntry[]): { text: string; className: string } {
  const exp = entries.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0);
  const sav = entries.filter((e) => e.kind === 'saving').reduce((s, e) => s + e.amount, 0);
  const inc = entries.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0);
  const trn = entries.filter((e) => e.kind === 'transfer').reduce((s, e) => s + e.amount, 0);

  if (inc > 0 && exp === 0 && sav === 0) {
    return { text: `+${formatINR(inc)}`, className: 'text-indigo-600 dark:text-cyan-400' };
  }
  if (sav > 0 && exp === 0 && inc === 0) {
    return { text: formatINR(sav), className: 'text-emerald-600 dark:text-emerald-400' };
  }
  if (exp > 0 && inc === 0 && sav === 0) {
    return { text: `-${formatINR(exp)}`, className: 'text-rose-600 dark:text-red-400' };
  }
  if (exp === 0 && sav === 0 && inc === 0 && trn > 0) {
    return { text: `⇄ ${formatINR(trn)}`, className: 'text-amber-600 dark:text-amber-400' };
  }
  const net = inc - exp - sav;
  return {
    text: `${net > 0 ? '+' : net < 0 ? '-' : ''}${formatINR(Math.abs(net))}`,
    className:
      net < 0
        ? 'text-rose-600 dark:text-red-400'
        : net > 0
        ? 'text-blue-600 dark:text-sky-400'
        : 'text-slate-600 dark:text-slate-300',
  };
}

export function SalaryTracker({
  monthKey,
  notify,
  onInsert,
}: {
  monthKey: string;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onInsert?: (label: string, sub?: string) => void;
}) {
  const [store, setStore] = useState<SalaryStoreV2>(loadSalaryStore);
  const [editingSalary, setEditingSalary] = useState(false);
  const [salaryInput, setSalaryInput] = useState('');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');

  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterKind, setFilterKind] = useState<'all' | EntryKind>('all');
  const [filterAccount, setFilterAccount] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOrder>('date_desc');
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [showAll, setShowAll] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetKind, setSheetKind] = useState<EntryKind>('expense');
  const [sheetDate, setSheetDate] = useState<string | undefined>(undefined);
  const [editingEntry, setEditingEntry] = useState<SalaryEntry | null>(null);

  const [flashKey, setFlashKey] = useState(0);
  const [undo, setUndo] = useState<{ label: string; action: () => void } | null>(null);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [recurringExpanded, setRecurringExpanded] = useState(false);

  const ledgerTopRef = useRef<HTMLDivElement>(null);
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(store));
    } catch {
      // ignore storage quota errors
    }
  }, [store]);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  useEffect(() => {
    setOpenDay(null);
    setEditingSalary(false);
    setEditingGoal(false);
    setRecurringExpanded(false);
    setPage(0);
    setShowAll(false);
  }, [monthKey]);

  useEffect(() => {
    setPage(0);
  }, [filterKind, filterAccount, filterCategory, query, sortBy]);

  useEffect(() => {
    if (!clearConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setClearConfirm(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clearConfirm]);

  const prevMonthKey = useMemo(() => {
    const keys = Object.keys(store.months)
      .filter((k) => k < monthKey)
      .sort()
      .reverse();
    return keys[0] || null;
  }, [store.months, monthKey]);

  const prevMonthSalary = prevMonthKey ? store.months[prevMonthKey]?.salary || 0 : 0;
  const prevMonthGoal = prevMonthKey ? store.months[prevMonthKey]?.savingsGoal || 0 : 0;

  const monthData: SalaryMonthData = useMemo(
    () =>
      store.months[monthKey] || {
        salary: prevMonthSalary,
        savingsGoal: prevMonthGoal,
        entries: [],
      },
    [store.months, monthKey, prevMonthSalary, prevMonthGoal]
  );

  function updateMonth(updater: (cur: SalaryMonthData) => SalaryMonthData) {
    setStore((prev) => {
      const cur = prev.months[monthKey] || {
        salary: prevMonthSalary,
        savingsGoal: prevMonthGoal,
        entries: [],
      };
      return { ...prev, months: { ...prev.months, [monthKey]: updater(cur) } };
    });
  }

  const extraIncome = useMemo(
    () => monthData.entries.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0),
    [monthData.entries]
  );
  const totalIncome = monthData.salary + extraIncome;
  const totalExpenses = useMemo(
    () => monthData.entries.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0),
    [monthData.entries]
  );
  const totalSavings = useMemo(
    () => monthData.entries.filter((e) => e.kind === 'saving').reduce((s, e) => s + e.amount, 0),
    [monthData.entries]
  );
  const transferTotal = useMemo(
    () => monthData.entries.filter((e) => e.kind === 'transfer').reduce((s, e) => s + e.amount, 0),
    [monthData.entries]
  );
  const cashInHand = totalIncome - totalExpenses - totalSavings;

  const animBalance = useAnimatedNumber(cashInHand);
  const animExpenses = useAnimatedNumber(totalExpenses);
  const animSavings = useAnimatedNumber(totalSavings);

  const expensePct = totalIncome > 0 ? Math.min(100, (totalExpenses / totalIncome) * 100) : 0;
  const savingPct = totalIncome > 0 ? Math.min(100 - expensePct, (totalSavings / totalIncome) * 100) : 0;
  const goal = monthData.savingsGoal || 0;
  const goalPct = goal > 0 ? Math.min(100, Math.round((totalSavings / goal) * 100)) : 0;

  const isCurrentMonth = monthKey === currentMonthKey();
  const remainingDays = isCurrentMonth ? Math.max(1, daysInMonth(monthKey) - new Date().getDate() + 1) : 1;
  const safeDaily = Math.max(0, cashInHand) / remainingDays;

  const counts = useMemo(() => {
    const c = { expense: 0, saving: 0, income: 0, transfer: 0 };
    for (const e of monthData.entries) c[e.kind]++;
    return c;
  }, [monthData.entries]);

  const pendingRecurring = useMemo(() => {
    if (!prevMonthKey || monthData.dismissedRecurring) return [];
    const prevEntries = store.months[prevMonthKey]?.entries || [];
    return prevEntries.filter(
      (pe) =>
        pe.recurring &&
        !monthData.entries.some(
          (ce) => ce.kind === pe.kind && ce.category === pe.category && ce.amount === pe.amount
        )
    );
  }, [prevMonthKey, store.months, monthData.entries, monthData.dismissedRecurring]);

  const accountSummary = useMemo<AccountSummaryRow[]>(() => {
    const map = new Map<string, { inflow: number; outflow: number; count: number }>();
    for (const acc of store.accounts) map.set(acc, { inflow: 0, outflow: 0, count: 0 });
    const primaryAcc = store.accounts[0] || 'Bank / UPI';
    if (monthData.salary > 0) {
      const cur = map.get(primaryAcc) || { inflow: 0, outflow: 0, count: 0 };
      cur.inflow += monthData.salary;
      map.set(primaryAcc, cur);
    }
    for (const e of monthData.entries) {
      const acc = e.account || primaryAcc;
      const cur = map.get(acc) || { inflow: 0, outflow: 0, count: 0 };
      cur.count++;
      if (e.kind === 'expense' || e.kind === 'saving') {
        cur.outflow += e.amount;
        map.set(acc, cur);
      } else if (e.kind === 'income') {
        cur.inflow += e.amount;
        map.set(acc, cur);
      } else if (e.kind === 'transfer') {
        cur.outflow += e.amount;
        map.set(acc, cur);
        if (e.toAccount) {
          const dest = map.get(e.toAccount) || { inflow: 0, outflow: 0, count: 0 };
          dest.inflow += e.amount;
          dest.count++;
          map.set(e.toAccount, dest);
        }
      }
    }
    return [...map.entries()].map(([account, v]) => ({
      account,
      inflow: v.inflow,
      outflow: v.outflow,
      net: v.inflow - v.outflow,
      count: v.count,
    }));
  }, [monthData, store.accounts]);

  const categoryBreakdown = useMemo<CategoryBreakdownRow[]>(() => {
    const map = new Map<string, { kind: 'expense' | 'saving'; total: number; count: number }>();
    for (const e of monthData.entries) {
      if (e.kind !== 'expense' && e.kind !== 'saving') continue;
      const key = `${e.kind}:${e.category}`;
      const cur = map.get(key) || { kind: e.kind, total: 0, count: 0 };
      cur.total += e.amount;
      cur.count++;
      map.set(key, cur);
    }
    return [...map.entries()]
      .map(([key, v]) => ({
        category: key.split(':').slice(1).join(':'),
        kind: v.kind,
        total: v.total,
        count: v.count,
      }))
      .sort((a, b) => b.total - a.total);
  }, [monthData.entries]);

  const usedCategories = useMemo(() => {
    const set = new Set<string>();
    for (const e of monthData.entries) if (e.category) set.add(e.category);
    return [...set].sort();
  }, [monthData.entries]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return monthData.entries
      .filter((e) => filterKind === 'all' || e.kind === filterKind)
      .filter((e) => filterAccount === 'all' || e.account === filterAccount || e.toAccount === filterAccount)
      .filter((e) => filterCategory === 'all' || e.category === filterCategory)
      .filter(
        (e) =>
          !q ||
          e.category.toLowerCase().includes(q) ||
          (e.note && e.note.toLowerCase().includes(q)) ||
          (e.account && e.account.toLowerCase().includes(q)) ||
          (e.toAccount && e.toAccount.toLowerCase().includes(q)) ||
          String(e.amount).includes(q) ||
          e.date.includes(q)
      )
      .sort((a, b) => {
        if (sortBy === 'date_asc') return a.date.localeCompare(b.date);
        if (sortBy === 'amount_desc') return b.amount - a.amount;
        if (sortBy === 'amount_asc') return a.amount - b.amount;
        return b.date.localeCompare(a.date);
      });
  }, [monthData.entries, filterKind, filterAccount, filterCategory, sortBy, query]);

  const filteredNet = useMemo(
    () =>
      filteredEntries.reduce(
        (s, e) => s + (e.kind === 'income' ? e.amount : e.kind === 'transfer' ? 0 : -e.amount),
        0
      ),
    [filteredEntries]
  );

  const groupedByDate = useMemo(() => {
    const map = new Map<string, SalaryEntry[]>();
    for (const e of filteredEntries) {
      const arr = map.get(e.date) || [];
      arr.push(e);
      map.set(e.date, arr);
    }
    return [...map.entries()];
  }, [filteredEntries]);

  const activeFilterCount =
    (filterKind !== 'all' ? 1 : 0) +
    (filterAccount !== 'all' ? 1 : 0) +
    (filterCategory !== 'all' ? 1 : 0) +
    (sortBy !== 'date_desc' ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0 || query.trim() !== '';

  function resetFilters() {
    setFilterKind('all');
    setFilterAccount('all');
    setFilterCategory('all');
    setSortBy('date_desc');
    setQuery('');
  }

  function openAdd(targetKind: EntryKind, existing?: SalaryEntry, targetDate?: string) {
    setSheetKind(existing?.kind || targetKind);
    setEditingEntry(existing || null);
    setSheetDate(targetDate);
    setSheetOpen(true);
  }

  function handleSaveEntry(entry: SalaryEntry, isEdit: boolean) {
    updateMonth((cur) => ({
      ...cur,
      entries: isEdit
        ? cur.entries.map((e) => (e.id === entry.id ? entry : e))
        : [...cur.entries, entry],
    }));
    setSheetOpen(false);
    setEditingEntry(null);
    setFlashKey((k) => k + 1);
    notify(isEdit ? 'Entry updated' : 'Entry saved');
    onInsert?.(
      entry.kind === 'expense'
        ? `-${formatINR(entry.amount)}`
        : entry.kind === 'income'
        ? `+${formatINR(entry.amount)}`
        : formatINR(entry.amount),
      entry.kind === 'transfer' ? `${entry.account} → ${entry.toAccount}` : entry.category
    );
  }

  function removeEntry(entry: SalaryEntry) {
    updateMonth((cur) => ({ ...cur, entries: cur.entries.filter((e) => e.id !== entry.id) }));
    notify('Entry deleted', 'info');
    setUndo({
      label: `Deleted ${entry.category} (${formatINR(entry.amount)})`,
      action: () => {
        updateMonth((cur) => ({ ...cur, entries: [...cur.entries, entry] }));
        setFlashKey((k) => k + 1);
      },
    });
  }

  function focusPageForDate(targetDate: string, addedEntries: SalaryEntry[]) {
    if (showAll || sortBy === 'amount_desc' || sortBy === 'amount_asc') return;
    const dates = [...new Set([...filteredEntries, ...addedEntries].map((e) => e.date))].sort((a, b) =>
      sortBy === 'date_asc' ? a.localeCompare(b) : b.localeCompare(a)
    );
    const idx = dates.indexOf(targetDate);
    if (idx >= 0) setPage(Math.floor(idx / 5));
  }

  function applyPendingRecurring() {
    if (!pendingRecurring.length) return;
    const created: SalaryEntry[] = pendingRecurring.map((e) => ({
      ...e,
      id: uid(),
      date: clampDateToMonth(monthKey, e.date),
    }));
    const createdIds = new Set(created.map((c) => c.id));
    const sum = created.reduce((s, e) => s + e.amount, 0);
    const newestDate = [...created].sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
    updateMonth((cur) => ({ ...cur, entries: [...cur.entries, ...created] }));
    if (newestDate) {
      setOpenDay(newestDate);
      focusPageForDate(newestDate, created);
    }
    setRecurringExpanded(false);
    setFlashKey((k) => k + 1);
    notify(`Applied ${created.length} recurring ${created.length === 1 ? 'bill' : 'bills'}`);
    onInsert?.(formatINR(sum), `${created.length} recurring added`);
    setUndo({
      label: `Applied ${created.length} monthly bills`,
      action: () =>
        updateMonth((cur) => ({ ...cur, entries: cur.entries.filter((e) => !createdIds.has(e.id)) })),
    });
  }

  function applySingleRecurring(source: SalaryEntry) {
    const created: SalaryEntry = {
      ...source,
      id: uid(),
      date: clampDateToMonth(monthKey, source.date),
    };
    updateMonth((cur) => ({ ...cur, entries: [...cur.entries, created] }));
    setOpenDay(created.date);
    focusPageForDate(created.date, [created]);
    setFlashKey((k) => k + 1);
    notify(`Added ${created.category} (${formatINR(created.amount)})`);
    onInsert?.(
      created.kind === 'expense'
        ? `-${formatINR(created.amount)}`
        : created.kind === 'income'
        ? `+${formatINR(created.amount)}`
        : formatINR(created.amount),
      created.category
    );
    setUndo({
      label: `Added ${created.category}`,
      action: () =>
        updateMonth((cur) => ({ ...cur, entries: cur.entries.filter((e) => e.id !== created.id) })),
    });
  }

  function copyPreviousMonth() {
    if (!prevMonthKey) {
      notify('No previous month entries found', 'info');
      return;
    }
    const prevEntries = store.months[prevMonthKey]?.entries || [];
    if (!prevEntries.length) {
      notify('Previous month has no entries to copy', 'info');
      return;
    }
    const copied: SalaryEntry[] = prevEntries.map((e) => ({
      ...e,
      id: uid(),
      date: clampDateToMonth(monthKey, e.date),
    }));
    const copiedIds = new Set(copied.map((c) => c.id));
    const newestDate = [...copied].sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
    updateMonth((cur) => ({ ...cur, entries: [...cur.entries, ...copied] }));
    if (newestDate) {
      setOpenDay(newestDate);
      focusPageForDate(newestDate, copied);
    }
    setFlashKey((k) => k + 1);
    notify(`Copied ${copied.length} entries from ${formatMonthLabel(prevMonthKey)}`);
    setUndo({
      label: `Copied ${copied.length} entries`,
      action: () =>
        updateMonth((cur) => ({ ...cur, entries: cur.entries.filter((e) => !copiedIds.has(e.id)) })),
    });
  }

  function clearMonthNow() {
    setClearConfirm(false);
    if (!monthData.entries.length) return;
    const snapshot = monthData.entries;
    updateMonth((cur) => ({ ...cur, entries: [] }));
    notify('Wallet entries cleared', 'info');
    setUndo({
      label: 'Wallet entries restored',
      action: () => updateMonth((cur) => ({ ...cur, entries: snapshot })),
    });
  }

  function handleAddCategory(targetKind: 'expense' | 'saving' | 'income', name: string) {
    setStore((prev) => ({
      ...prev,
      categories: { ...prev.categories, [targetKind]: [...prev.categories[targetKind], name] },
    }));
    notify(`Category "${name}" added`);
  }

  function handleDeleteCategory(targetKind: 'expense' | 'saving' | 'income', name: string) {
    if (store.categories[targetKind].length <= 1) return;
    setStore((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [targetKind]: prev.categories[targetKind].filter((c) => c !== name),
      },
    }));
    notify(`Removed "${name}"`, 'info');
  }

  function handleAddAccount(name: string): boolean {
    if (store.accounts.some((a) => a.toLowerCase() === name.toLowerCase())) {
      notify('Account already exists', 'error');
      return false;
    }
    setStore((prev) => ({ ...prev, accounts: [...prev.accounts, name] }));
    notify(`Account "${name}" added`);
    return true;
  }

  function handleRemoveAccount(name: string) {
    setStore((prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a !== name) }));
    if (filterAccount === name) setFilterAccount('all');
    notify(`Removed "${name}"`, 'info');
  }

  function exportLedgerCSV() {
    const lines = [
      ['Date', 'Type', 'Category', 'From Account', 'To Account', 'Amount', 'Note'].map(csvCell).join(','),
    ];
    if (monthData.salary > 0) {
      lines.push(
        [`${monthKey}-01`, 'Salary', 'Monthly Salary', store.accounts[0] || 'Bank / UPI', '', monthData.salary, '']
          .map(csvCell)
          .join(',')
      );
    }
    for (const e of [...monthData.entries].sort((a, b) => a.date.localeCompare(b.date))) {
      lines.push(
        [e.date, e.kind, e.category, e.account || '', e.toAccount || '', e.amount, e.note || '']
          .map(csvCell)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wallet-ledger-${monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Wallet CSV exported');
  }

  function exportWalletJSON() {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wallet-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Wallet backup exported');
  }

  function importWalletJSON() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as SalaryStoreV2;
          if (!parsed || !parsed.months) throw new Error();
          setStore(parsed);
          setFlashKey((k) => k + 1);
          notify('Wallet backup imported');
        } catch {
          notify('Invalid wallet backup file', 'error');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  function toggleCategoryFilter(cat: string) {
    setFilterCategory((prev) => (prev === cat ? 'all' : cat));
    ledgerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function toggleAccountFilter(acc: string) {
    setFilterAccount((prev) => (prev === acc ? 'all' : acc));
    ledgerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  const quickCards: Array<{
    kind: EntryKind;
    title: string;
    sub: string;
    icon: typeof TrendingDown;
    iconBg: string;
    subClass: string;
  }> = [
    {
      kind: 'expense',
      title: 'Expense',
      sub: counts.expense > 0 ? `${formatINR(totalExpenses)} · ${counts.expense}` : 'Log spend',
      icon: TrendingDown,
      iconBg: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-red-400',
      subClass: 'text-rose-600/90 dark:text-red-400',
    },
    {
      kind: 'saving',
      title: 'Saving',
      sub: counts.saving > 0 ? `${formatINR(totalSavings)} · ${counts.saving}` : 'Add saving',
      icon: PiggyBank,
      iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
      subClass: 'text-emerald-600/90 dark:text-emerald-400',
    },
    {
      kind: 'income',
      title: 'Extra Income',
      sub: counts.income > 0 ? `${formatINR(extraIncome)} · ${counts.income}` : 'Bonus / side',
      icon: TrendingUp,
      iconBg: 'bg-blue-50 text-blue-600 dark:bg-sky-500/15 dark:text-sky-300',
      subClass: 'text-blue-600 dark:text-sky-400',
    },
    {
      kind: 'transfer',
      title: 'Transfer',
      sub: counts.transfer > 0 ? `${formatINR(transferTotal)} · ${counts.transfer}` : 'Move funds',
      icon: ArrowLeftRight,
      iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
      subClass: 'text-amber-600/90 dark:text-amber-400',
    },
  ];

  function jumpToReport() {
    reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const PAGE_SIZE = 5;
  const isDateGrouped = sortBy === 'date_desc' || sortBy === 'date_asc';
  const totalListItems = isDateGrouped ? groupedByDate.length : filteredEntries.length;
  const totalPages = Math.max(1, Math.ceil(totalListItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleDayGroups = showAll
    ? groupedByDate
    : groupedByDate.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const visibleFlatEntries = showAll
    ? filteredEntries
    : filteredEntries.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const rangeStart = safePage * PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalListItems, (safePage + 1) * PAGE_SIZE);
  const unitLabel = isDateGrouped ? 'days' : 'entries';

  return (
    <div className="space-y-3">
      {/* 1. Clean Hero Card (mirrors Daily Expenses) */}
      <section
        key={flashKey}
        className={`${flashKey > 0 ? 'animate-card-flash' : ''} hero-card overflow-hidden rounded-2xl border backdrop-blur-lg ${
          cashInHand < 0
            ? 'border-rose-300/80 bg-gradient-to-br from-rose-50/90 to-white/80 shadow-sm dark:border-rose-500/35 dark:from-rose-950/50 dark:to-[#070b14]/80'
            : 'border-blue-200/80 bg-gradient-to-br from-white/90 via-blue-50/75 to-sky-100/70 shadow-[0_8px_24px_-6px_rgba(37,99,235,0.16)] dark:border-blue-400/25 dark:from-[#081020]/85 dark:via-[#0b152a]/75 dark:to-[#071c33]/75 dark:shadow-[0_10px_28px_-6px_rgba(37,99,235,0.22)]'
        }`}
      >
        {/* Top Salary Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-blue-200/60 dark:border-white/10">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wallet size={14} className="text-blue-600 dark:text-sky-400 shrink-0" />
            <b className="text-xs truncate text-slate-900 dark:text-white">{formatMonthLabel(monthKey)} · Wallet</b>
          </div>

          {editingSalary ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = Math.max(0, Number(salaryInput) || 0);
                updateMonth((cur) => ({ ...cur, salary: val }));
                setEditingSalary(false);
                setFlashKey((k) => k + 1);
                notify('Monthly salary updated');
              }}
              className="flex items-center gap-1"
            >
              <input
                autoFocus
                inputMode="decimal"
                type="number"
                min="0"
                value={salaryInput}
                onChange={(e) => setSalaryInput(e.target.value)}
                placeholder="Salary"
                className="input-base !w-24 py-0.5 px-1.5 text-base sm:text-xs font-semibold"
              />
              <button
                type="submit"
                className="px-2 py-0.5 rounded-lg bg-gradient-to-r from-blue-600 to-sky-500 text-white text-[11px] font-semibold"
              >
                Save
              </button>
              <button
                type="button"
                aria-label="Cancel salary edit"
                onClick={() => setEditingSalary(false)}
                className="px-1 text-slate-500 dark:text-slate-300"
              >
                <X size={13} />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSalaryInput(String(monthData.salary || ''));
                setEditingSalary(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-sky-400 hover:opacity-80 transition"
            >
              <span>Salary {formatINR(monthData.salary)}</span>
              <Pencil size={11} />
            </button>
          )}
        </div>

        {/* 3 Clean KPI Numbers */}
        <div className="grid grid-cols-3 divide-x divide-blue-200/60 dark:divide-white/10">
          <div className="px-2 py-3 text-center">
            <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Balance</span>
            <strong
              className={`mt-0.5 block text-base tabular-nums ${
                cashInHand < 0 ? 'text-rose-600 dark:text-red-400' : 'text-slate-950 dark:text-white'
              }`}
            >
              {formatINR(animBalance)}
            </strong>
          </div>
          <div className="px-2 py-3 text-center">
            <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Spent</span>
            <strong className="mt-0.5 block text-base tabular-nums text-rose-600 dark:text-red-400">
              {formatINR(animExpenses)}
            </strong>
          </div>
          <div className="px-2 py-3 text-center">
            <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Saved</span>
            <strong className="mt-0.5 block text-base tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatINR(animSavings)}
            </strong>
          </div>
        </div>

        {/* Sleek Stacked Shimmer Bar */}
        <div className="h-1.5 bg-blue-100/80 dark:bg-slate-800/90 flex overflow-hidden">
          <div
            className="progress-shimmer h-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-500"
            style={{ width: `${expensePct}%` }}
            title="Expenses"
          />
          <div
            className="progress-shimmer h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
            style={{ width: `${savingPct}%` }}
            title="Savings"
          />
        </div>

        {/* Clean Single-Line Footer (mirrors Budget / Proj line in Daily Expenses) */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
          {editingGoal ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = Math.max(0, Number(goalInput) || 0);
                updateMonth((cur) => ({ ...cur, savingsGoal: val }));
                setEditingGoal(false);
                notify('Savings goal updated');
              }}
              className="flex items-center gap-1.5 w-full"
            >
              <span className="shrink-0">Goal</span>
              <input
                autoFocus
                inputMode="decimal"
                type="number"
                min="0"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                placeholder="Target ₹"
                className="input-base !w-24 py-0.5 px-1.5 text-base sm:text-xs font-semibold"
              />
              <button
                type="submit"
                className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"
              >
                Save
              </button>
              <button type="button" onClick={() => setEditingGoal(false)} className="px-1.5 py-0.5 text-[11px]">
                Cancel
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setGoalInput(String(goal || ''));
                  setEditingGoal(true);
                }}
                className="inline-flex items-center gap-1 font-medium hover:text-emerald-600 dark:hover:text-emerald-400 transition"
              >
                <Target size={11} className="text-emerald-500" />
                <span>
                  {goal > 0 ? (
                    <>
                      Goal <b className="text-slate-900 dark:text-white">{formatINR(goal)}</b> ({goalPct}%)
                    </>
                  ) : (
                    'Set savings goal'
                  )}
                </span>
                <Pencil size={10} />
              </button>
              <span className="truncate">
                {isCurrentMonth && totalIncome > 0
                  ? cashInHand >= 0
                    ? `Safe ${formatINR(safeDaily)}/day`
                    : `Over ${formatINR(Math.abs(cashInHand))}`
                  : `Inflow ${formatINR(totalIncome)}`}
              </span>
            </>
          )}
        </div>
      </section>

      {/* 2. Quick Add 2x2 Grid (mirrors Daily Expenses route cards) */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="glass-pill text-xs font-bold">Quick add</h2>
          <button
            type="button"
            onClick={() => openAdd('expense')}
            className="glass-pill text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-sky-500/20 transition"
          >
            New entry
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {quickCards.map((c, idx) => {
            const Icon = c.icon;
            return (
              <button
                key={c.kind}
                type="button"
                onClick={() => openAdd(c.kind)}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="animate-item-in relative min-w-0 rounded-2xl border border-blue-200/75 bg-white/75 backdrop-blur-lg px-3 py-2.5 text-left shadow-[0_4px_14px_-2px_rgba(37,99,235,0.08)] hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(37,99,235,0.14)] hover:border-blue-400 active:scale-[0.98] dark:border-blue-400/20 dark:bg-[#070c18]/70 dark:shadow-[0_4px_16px_-4px_rgba(0,0,0,0.65)] dark:hover:border-sky-400/45 transition-all duration-200 flex items-center gap-2.5"
              >
                <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${c.iconBg}`}>
                  <Icon size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-zinc-100">
                    {c.title}
                  </span>
                  <span className={`block truncate text-[11px] font-medium ${c.subClass}`}>{c.sub}</span>
                </div>
                <Plus size={14} className="text-slate-400 dark:text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Smart Pending Recurring Banner (only shown when previous month has recurring bills not yet logged) */}
      {pendingRecurring.length > 0 && (
        <div className="animate-item-in overflow-hidden rounded-2xl border border-blue-200/80 dark:border-sky-500/30 bg-blue-50/75 backdrop-blur-md dark:bg-sky-950/30 text-xs">
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setRecurringExpanded((v) => !v)}
              aria-expanded={recurringExpanded}
              className="flex items-center gap-2 min-w-0 flex-1 text-left"
            >
              <Repeat size={14} className="text-blue-600 dark:text-sky-400 shrink-0" />
              <div className="min-w-0">
                <span className="block truncate font-semibold text-slate-900 dark:text-slate-100">
                  {pendingRecurring.length} monthly {pendingRecurring.length === 1 ? 'bill' : 'bills'} ready (
                  {formatINR(pendingRecurring.reduce((s, e) => s + e.amount, 0))})
                </span>
                <span className="block truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">
                  {pendingRecurring.map((e) => e.category).join(' · ')} · tap to {recurringExpanded ? 'hide' : 'preview'}
                </span>
              </div>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={applyPendingRecurring}
                className="rounded-lg bg-gradient-to-r from-blue-600 to-sky-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm active:scale-95 transition"
              >
                Apply
              </button>
              <button
                type="button"
                aria-label="Dismiss recurring bills"
                onClick={() => updateMonth((cur) => ({ ...cur, dismissedRecurring: true }))}
                className="p-1 text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          {recurringExpanded && (
            <div className="animate-accordion border-t border-blue-200/60 dark:border-sky-500/20 divide-y divide-blue-100/80 dark:divide-white/10 bg-white/75 dark:bg-black/25">
              {pendingRecurring.map((item) => {
                const meta = KIND_META[item.kind];
                return (
                  <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900 dark:text-slate-100">
                        {item.category}
                      </span>
                      <span className="block truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">
                        {shortDayLabel(clampDateToMonth(monthKey, item.date))} · {item.account}
                        {item.note ? ` · ${item.note}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <b className={`tabular-nums ${meta.textClass}`}>
                        {meta.sign}
                        {formatINR(item.amount)}
                      </b>
                      <button
                        type="button"
                        onClick={() => applySingleRecurring(item)}
                        className="rounded-lg border border-blue-200 dark:border-sky-500/35 bg-white dark:bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-sky-500/15 transition"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. Clean 1-Row Search + Collapsible Filter Drawer */}
      <div ref={ledgerTopRef} className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none z-10 absolute left-3 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-300" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search category, account or note"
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
              <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-blue-600 dark:bg-sky-500 text-white text-[10px] flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {filtersOpen && (
          <div className="animate-accordion panel !p-2.5 space-y-2 text-[11px]">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <span className="text-slate-600 dark:text-slate-300 font-medium shrink-0">Type:</span>
              {(['all', 'expense', 'saving', 'income', 'transfer'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilterKind(k)}
                  className={`chip !min-h-[28px] px-2.5 ${
                    filterKind === k
                      ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                      : ''
                  }`}
                >
                  {k === 'all' ? 'All' : KIND_META[k].plural}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              <span className="text-slate-600 dark:text-slate-300 font-medium shrink-0">Account:</span>
              <button
                type="button"
                onClick={() => setFilterAccount('all')}
                className={`chip !min-h-[28px] px-2.5 ${
                  filterAccount === 'all'
                    ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                    : ''
                }`}
              >
                All
              </button>
              {store.accounts.map((acc) => (
                <button
                  key={acc}
                  type="button"
                  onClick={() => setFilterAccount(acc)}
                  className={`chip !min-h-[28px] px-2.5 ${
                    filterAccount === acc
                      ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                      : ''
                  }`}
                >
                  {acc}
                </button>
              ))}
            </div>

            {usedCategories.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <span className="text-slate-600 dark:text-slate-300 font-medium shrink-0">Category:</span>
                <button
                  type="button"
                  onClick={() => setFilterCategory('all')}
                  className={`chip !min-h-[28px] px-2.5 ${
                    filterCategory === 'all'
                      ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                      : ''
                  }`}
                >
                  All
                </button>
                {usedCategories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFilterCategory(c)}
                    className={`chip !min-h-[28px] px-2.5 ${
                      filterCategory === c
                        ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                        : ''
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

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
              {filteredEntries.length} {filteredEntries.length === 1 ? 'match' : 'matches'} · Net{' '}
              <b className={filteredNet < 0 ? 'text-rose-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
                {formatINR(filteredNet)}
              </b>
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

      {/* 5. Clean Collapsible Day Accordions (mirrors Daily Expenses) */}
      {filteredEntries.length === 0 ? (
        <section className="flex min-h-[200px] flex-col items-center justify-center rounded-2xl border border-dashed border-blue-200/80 bg-white/60 backdrop-blur-md px-5 text-center dark:border-blue-400/20 dark:bg-[#070c18]/50">
          <div className="animate-gentle-bob mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-sky-500/15 dark:text-sky-400">
            <Wallet size={22} />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {hasActiveFilters ? 'No matching entries' : 'No wallet entries yet'}
          </h3>
          <p className="mt-1 max-w-[230px] text-xs leading-5 text-slate-600 dark:text-slate-300">
            {hasActiveFilters
              ? 'Try adjusting your search or active filters.'
              : 'Set your salary above and log expenses, savings, or transfers.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 min-h-[38px] rounded-xl border border-blue-200 dark:border-sky-500/30 px-4 text-xs font-semibold text-blue-600 dark:text-sky-400"
            >
              Reset filters
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAdd('expense')}
              className="mt-3 min-h-[40px] rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-4 text-sm font-semibold text-white shadow-md shadow-blue-500/25"
            >
              Add first entry
            </button>
          )}
        </section>
      ) : isDateGrouped ? (
        <div key={`wal-pg-${safePage}-${showAll}`} className="space-y-2">
          {visibleDayGroups.map(([date, dayItems], idx) => {
            const isOpen = openDay === date;
            const summaryCats = [...new Set(dayItems.map((e) => (e.kind === 'transfer' ? `${e.account}→${e.toAccount}` : e.category)))];
            const net = dayNetDisplay(dayItems);
            const hasRecurring = dayItems.some((e) => e.recurring);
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
                      {summaryCats.join(' · ')}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <span>
                        {dayItems.length} {dayItems.length === 1 ? 'entry' : 'entries'}
                      </span>
                      {hasRecurring && (
                        <span className="inline-flex items-center gap-0.5 text-blue-600 dark:text-sky-400">
                          · <Repeat size={10} />
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <b className={`text-sm tabular-nums ${net.className}`}>{net.text}</b>
                    <ChevronDown
                      size={14}
                      className={`text-slate-500 dark:text-slate-300 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="animate-accordion border-t border-slate-100 dark:border-white/10">
                    {dayItems.map((e) => {
                      const meta = KIND_META[e.kind];
                      return (
                        <div
                          key={e.id}
                          className="flex min-h-[52px] items-center gap-2.5 border-b px-3 py-2 last:border-0 border-slate-100 dark:border-white/5"
                        >
                          <KindBadgeIcon kind={e.kind} />
                          <button
                            type="button"
                            className="min-w-0 flex-1 text-left"
                            onClick={() => openAdd(e.kind, e)}
                          >
                            <span className="flex items-center gap-1.5 truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                              <span className="truncate">
                                {e.kind === 'transfer' ? `${e.account} → ${e.toAccount}` : e.category}
                              </span>
                              {e.recurring && (
                                <Repeat size={11} className="shrink-0 text-blue-600 dark:text-sky-400" />
                              )}
                            </span>
                            <span className="block truncate text-[11px] text-slate-600 dark:text-slate-300">
                              {e.kind !== 'transfer' ? e.account || 'Bank / UPI' : 'Transfer'}
                              {e.note ? ` · ${e.note}` : ''}
                            </span>
                          </button>
                          <b className={`ml-1 text-sm tabular-nums shrink-0 ${meta.textClass}`}>
                            {meta.sign}
                            {formatINR(e.amount)}
                          </b>
                          <button
                            type="button"
                            aria-label="Edit entry"
                            onClick={() => openAdd(e.kind, e)}
                            className="icon-btn !min-h-[34px] !min-w-[34px] text-slate-600 dark:text-slate-300 hover:text-blue-600"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete entry"
                            onClick={() => removeEntry(e)}
                            className="icon-btn !min-h-[34px] !min-w-[34px] text-rose-500 dark:text-red-400"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => openAdd('expense', undefined, date)}
                      className="flex w-full items-center justify-center gap-1 py-2 text-xs font-semibold text-blue-600 dark:text-sky-400 hover:bg-blue-50/60 dark:hover:bg-white/5 border-t border-blue-100/80 dark:border-white/10 transition"
                    >
                      <Plus size={14} />
                      Add entry for {shortDayLabel(date)}
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        /* Flat Amount-Sorted View when user sorts by Highest/Lowest */
        <section key={`wal-flat-${safePage}-${showAll}`} className="panel !p-0 overflow-hidden divide-y divide-blue-100/80 dark:divide-white/10">
          {visibleFlatEntries.map((e, idx) => {
            const meta = KIND_META[e.kind];
            return (
              <div
                key={e.id}
                style={{ animationDelay: `${Math.min(idx * 20, 140)}ms` }}
                className="animate-item-in flex items-center gap-2.5 px-3 py-2.5"
              >
                <KindBadgeIcon kind={e.kind} />
                <button
                  type="button"
                  onClick={() => openAdd(e.kind, e)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {e.kind === 'transfer' ? `${e.account} → ${e.toAccount}` : e.category}
                  </span>
                  <span className="block truncate text-[11px] text-slate-600 dark:text-slate-300">
                    {shortDayLabel(e.date)} · {e.kind !== 'transfer' ? e.account : 'Transfer'}
                    {e.note ? ` · ${e.note}` : ''}
                  </span>
                </button>
                <b className={`text-sm tabular-nums shrink-0 ${meta.textClass}`}>
                  {meta.sign}
                  {formatINR(e.amount)}
                </b>
                <button
                  type="button"
                  aria-label="Edit entry"
                  onClick={() => openAdd(e.kind, e)}
                  className="icon-btn !min-h-[34px] !min-w-[34px] text-slate-600 dark:text-slate-300 hover:text-blue-600"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Delete entry"
                  onClick={() => removeEntry(e)}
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
          {monthData.entries.length} {monthData.entries.length === 1 ? 'entry' : 'entries'} ·{' '}
          {formatINR(totalExpenses)} spent · {formatINR(totalSavings)} saved
        </p>
      </div>

      {/* 6. Clean Report at the Bottom */}
      <div ref={reportRef}>
        <WalletReport
          monthKey={monthKey}
          salary={monthData.salary}
          extraIncome={extraIncome}
          totalIncome={totalIncome}
          totalExpenses={totalExpenses}
          totalSavings={totalSavings}
          cashInHand={cashInHand}
          savingsGoal={goal}
          entries={monthData.entries}
          categoryBreakdown={categoryBreakdown}
          accountSummary={accountSummary}
          activeCategoryFilter={filterCategory}
          activeAccountFilter={filterAccount}
          hasPrevEntries={Boolean(prevMonthKey && (store.months[prevMonthKey]?.entries.length || 0) > 0)}
          prevMonthLabel={prevMonthKey ? formatMonthLabel(prevMonthKey) : ''}
          onToggleCategoryFilter={toggleCategoryFilter}
          onToggleAccountFilter={toggleAccountFilter}
          onEditGoal={() => {
            setGoalInput(String(goal || ''));
            setEditingGoal(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onAddAccount={handleAddAccount}
          onRemoveAccount={handleRemoveAccount}
          onExportCSV={exportLedgerCSV}
          onCopyPrevious={copyPreviousMonth}
          onBackupJSON={exportWalletJSON}
          onRestoreJSON={importWalletJSON}
          onClearMonth={() => setClearConfirm(true)}
        />
      </div>

      {/* Floating + Action Button (mirrors Daily Expenses) */}
      <button
        type="button"
        onClick={() => openAdd('expense')}
        aria-label="Add wallet entry"
        className="group fixed bottom-16 right-3 z-30 w-12 h-12 rounded-full bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 active:scale-90 text-white shadow-lg shadow-blue-500/35 flex items-center justify-center transition-all duration-200"
      >
        <Plus size={24} className="transition-transform duration-200 group-hover:rotate-90" />
      </button>

      {/* Add / Edit Bottom Sheet */}
      {sheetOpen && (
        <WalletEntrySheet
          monthKey={monthKey}
          initialKind={sheetKind}
          initialDate={sheetDate}
          editingEntry={editingEntry}
          categories={store.categories}
          accounts={store.accounts}
          onClose={() => {
            setSheetOpen(false);
            setEditingEntry(null);
          }}
          onSave={handleSaveEntry}
          onAddCategory={handleAddCategory}
          onDeleteCategory={handleDeleteCategory}
          onAddAccount={handleAddAccount}
          notify={notify}
          uidFn={uid}
        />
      )}

      {/* Undo Bar */}
      {undo && (
        <div className="animate-toast-in fixed bottom-16 left-1/2 -translate-x-1/2 z-[60] bg-gray-900 text-white rounded-lg px-3 py-2 text-sm flex items-center gap-3 shadow-lg whitespace-nowrap">
          <span className="max-w-[180px] truncate">{undo.label}</span>
          <button
            type="button"
            onClick={() => {
              undo.action();
              setUndo(null);
            }}
            className="font-bold flex items-center gap-1 text-blue-400"
          >
            <Undo2 size={14} /> Undo
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setUndo(null)}
            className="text-gray-400 hover:text-white"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Clear Month Confirmation */}
      {clearConfirm && (
        <div className="animate-fade-in fixed inset-0 z-[70] bg-black/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-3">
          <div className="animate-pop-in bg-white dark:bg-[#0a0a0c] border border-slate-200 dark:border-white/15 rounded-2xl p-4 w-full max-w-sm shadow-2xl">
            <b className="text-sm">Clear {formatMonthLabel(monthKey)} wallet entries?</b>
            <p className="text-xs text-gray-500 my-2">Entries can be restored right away with Undo.</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setClearConfirm(false)}
                className="flex-1 py-2 border dark:border-white/15 rounded-xl active:scale-95 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={clearMonthNow}
                className="flex-1 py-2 rounded-xl bg-red-600 text-white active:scale-95 transition"
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
