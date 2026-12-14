import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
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
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { currentMonthKey, downloadFile, formatINR, formatMonthLabel, MONTH_NAMES, todayISO, uid } from '../lib/utils';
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
  const meta = KIND_META[kind] ?? KIND_META.family;
  const Icon =
    kind === 'expense'
      ? TrendingDown
      : kind === 'saving'
      ? PiggyBank
      : kind === 'income'
      ? TrendingUp
      : Users;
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
  const fam = entries.filter((e) => e.kind === 'family').reduce((s, e) => s + e.amount, 0);

  if (inc > 0 && exp === 0 && sav === 0 && fam === 0) {
    return { text: `+${formatINR(inc)}`, className: 'text-blue-600 dark:text-sky-400' };
  }
  if (sav > 0 && exp === 0 && inc === 0 && fam === 0) {
    return { text: formatINR(sav), className: 'text-emerald-600 dark:text-emerald-400' };
  }
  if (fam > 0 && exp === 0 && inc === 0 && sav === 0) {
    return { text: `-${formatINR(fam)}`, className: 'text-amber-600 dark:text-amber-400' };
  }
  if (exp > 0 && inc === 0 && sav === 0 && fam === 0) {
    return { text: `-${formatINR(exp)}`, className: 'text-rose-600 dark:text-red-400' };
  }
  const net = inc - exp - sav - fam;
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

  const [addMenuOpen, setAddMenuOpen] = useState(false);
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
    setAddMenuOpen(false);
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

  useEffect(() => {
    const onOpenWallet = () => {
      setAddMenuOpen((o) => !o);
    };
    window.addEventListener('open-wallet-entry', onOpenWallet);
    return () => window.removeEventListener('open-wallet-entry', onOpenWallet);
  }, []);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (clearConfirm) {
        e.preventDefault();
        setClearConfirm(false);
      } else if (sheetOpen) {
        e.preventDefault();
        setSheetOpen(false);
        setEditingEntry(null);
      } else if (addMenuOpen) {
        e.preventDefault();
        setAddMenuOpen(false);
      }
    };
    window.addEventListener('android-overlay-back', onBack);
    return () => window.removeEventListener('android-overlay-back', onBack);
  }, [clearConfirm, sheetOpen, addMenuOpen]);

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
  const totalFamily = useMemo(
    () => monthData.entries.filter((e) => e.kind === 'family').reduce((s, e) => s + e.amount, 0),
    [monthData.entries]
  );
  const cashInHand = totalIncome - totalExpenses - totalSavings - totalFamily;

  const isCurrentMonth = monthKey === currentMonthKey();
  const remainingDays = isCurrentMonth ? Math.max(1, daysInMonth(monthKey) - new Date().getDate() + 1) : 1;
  const safeDaily = Math.max(0, cashInHand) / remainingDays;

  const animBalance = useAnimatedNumber(cashInHand, 260, 9999);
  const animExpenses = useAnimatedNumber(totalExpenses, 260, 9999);
  const animFamily = useAnimatedNumber(totalFamily, 260, 9999);
  const animSavings = useAnimatedNumber(totalSavings, 260, 9999);
  const animSafeOrTotal = useAnimatedNumber(isCurrentMonth && totalIncome > 0 ? safeDaily : totalIncome, 260, 9999);

  const expensePct = totalIncome > 0 ? Math.min(100, (totalExpenses / totalIncome) * 100) : 0;
  const familyPct = totalIncome > 0 ? Math.min(100 - expensePct, (totalFamily / totalIncome) * 100) : 0;
  const savingPct = totalIncome > 0 ? Math.min(100 - expensePct - familyPct, (totalSavings / totalIncome) * 100) : 0;
  const goal = monthData.savingsGoal || 0;
  const goalPct = goal > 0 ? Math.min(100, Math.round((totalSavings / goal) * 100)) : 0;

  const counts = useMemo(() => {
    const c = { expense: 0, saving: 0, income: 0, family: 0 };
    for (const e of monthData.entries) if (e.kind in c) c[e.kind]++;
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
      if (e.kind === 'expense' || e.kind === 'saving' || e.kind === 'family') {
        cur.outflow += e.amount;
        map.set(acc, cur);
      } else if (e.kind === 'income') {
        cur.inflow += e.amount;
        map.set(acc, cur);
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
    const map = new Map<string, { kind: 'expense' | 'saving' | 'family'; total: number; count: number }>();
    for (const e of monthData.entries) {
      if (e.kind !== 'expense' && e.kind !== 'saving' && e.kind !== 'family') continue;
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
        (s, e) => s + (e.kind === 'income' ? e.amount : -e.amount),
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
      entry.kind === 'expense' || entry.kind === 'family'
        ? `-${formatINR(entry.amount)}`
        : entry.kind === 'income'
        ? `+${formatINR(entry.amount)}`
        : formatINR(entry.amount),
      entry.category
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

  function handleAddCategory(targetKind: EntryKind, name: string) {
    setStore((prev) => ({
      ...prev,
      categories: { ...prev.categories, [targetKind]: [...prev.categories[targetKind], name] },
    }));
    notify(`Category "${name}" added`);
  }

  function handleDeleteCategory(targetKind: EntryKind, name: string) {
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
    downloadFile(`wallet-ledger-${monthKey}.csv`, lines.join('\n'), 'text/csv;charset=utf-8;');
    notify('Wallet CSV exported');
  }

  function exportWalletJSON() {
    downloadFile(`wallet-backup-${todayISO()}.json`, JSON.stringify(store, null, 2), 'application/json');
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
      kind: 'family',
      title: 'Family Contrib.',
      sub: counts.family > 0 ? `${formatINR(totalFamily)} · ${counts.family}` : 'Parents / home',
      icon: Users,
      iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
      subClass: 'text-amber-600/90 dark:text-amber-400',
    },
  ];

  function jumpToReport() {
    reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const PAGE_SIZE = 5;
  const isDateGrouped = !hasActiveFilters && (sortBy === 'date_desc' || sortBy === 'date_asc');
  const totalListItems = isDateGrouped ? groupedByDate.length : filteredEntries.length;
  const totalPages = Math.max(1, Math.ceil(totalListItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleDayGroups = showAll
    ? groupedByDate
    : groupedByDate.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const visibleFlatEntries = showAll
    ? filteredEntries
    : filteredEntries.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const unitLabel = isDateGrouped ? 'days' : 'entries';

  return (
    <div className="w-full min-w-0 space-y-3">
      {/* 1. Vibrant Cobalt-Periwinkle Hero Card */}
      <section
        key={flashKey}
        className={`${flashKey > 0 ? 'animate-card-flash' : ''} hero-card relative overflow-hidden rounded-[24px] border border-white/40 backdrop-blur-xl text-white shadow-[0_14px_34px_-8px_rgba(79,70,229,0.4),inset_0_1px_0_rgba(255,255,255,0.45)] ${
          cashInHand < 0
            ? 'bg-gradient-to-br from-rose-600/85 via-rose-500/80 to-red-400/80 shadow-rose-500/35'
            : 'bg-gradient-to-br from-indigo-500/90 via-blue-500/85 to-sky-400/85 dark:border-indigo-300/35 dark:from-indigo-600/90 dark:via-blue-600/85 dark:to-sky-500/80'
        }`}
      >
        <span aria-hidden="true" className="animate-bubble-a pointer-events-none absolute -top-12 -right-8 w-40 h-40 rounded-full bg-white/15" />
        <span aria-hidden="true" className="animate-bubble-b pointer-events-none absolute -bottom-14 right-12 w-36 h-36 rounded-full bg-sky-200/20" />

        <div className="relative z-10 px-4 pt-3.5 pb-3 space-y-3 [text-shadow:0_1px_2px_rgba(15,23,42,0.22)]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="block text-[11px] font-medium text-indigo-100/90">
                {formatMonthLabel(monthKey)} · Net balance
              </span>
              <strong className="mt-0.5 block text-[28px] font-extrabold leading-tight tracking-tight tabular-nums text-white">
                {formatINR(animBalance)}
              </strong>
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
                className="flex items-center gap-1 bg-white/20 backdrop-blur-md rounded-xl p-1"
              >
                <input
                  autoFocus
                  inputMode="decimal"
                  type="number"
                  min="0"
                  value={salaryInput}
                  onChange={(e) => setSalaryInput(e.target.value)}
                  placeholder="Salary"
                  className="w-20 rounded-lg bg-white/95 text-slate-900 py-0.5 px-1.5 text-xs font-semibold outline-none"
                />
                <button
                  type="submit"
                  className="px-2 py-0.5 rounded-lg bg-white text-blue-700 text-[11px] font-bold"
                >
                  Save
                </button>
                <button
                  type="button"
                  aria-label="Cancel salary edit"
                  onClick={() => setEditingSalary(false)}
                  className="px-1 text-white/85"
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
                className="inline-flex items-center gap-1 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/25 px-2.5 py-1 text-[11px] font-semibold text-white transition"
              >
                <span>Salary {formatINR(monthData.salary)}</span>
                <Pencil size={10} />
              </button>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <div>
              <span className="block text-[10px] font-medium text-indigo-100/90">Spent</span>
              <b className="text-xs sm:text-sm font-bold tabular-nums text-rose-100">{formatINR(animExpenses)}</b>
            </div>
            <div>
              <span className="block text-[10px] font-medium text-indigo-100/90">Family</span>
              <b className="text-xs sm:text-sm font-bold tabular-nums text-amber-200">{formatINR(animFamily)}</b>
            </div>
            <div>
              <span className="block text-[10px] font-medium text-indigo-100/90">Saved</span>
              <b className="text-xs sm:text-sm font-bold tabular-nums text-emerald-200">{formatINR(animSavings)}</b>
            </div>
            <div>
              <span className="block text-[10px] font-medium text-indigo-100/90">Safe / day</span>
              <b className="text-xs sm:text-sm font-bold tabular-nums text-white">
                {formatINR(animSafeOrTotal)}
              </b>
            </div>
          </div>

          <div className="h-1.5 rounded-full bg-white/20 flex overflow-hidden">
            <div
              className="progress-shimmer h-full bg-gradient-to-r from-rose-400 via-rose-300 to-red-200 transition-all duration-500"
              style={{ width: `${expensePct}%` }}
              title="Expenses"
            />
            <div
              className="progress-shimmer h-full bg-gradient-to-r from-amber-300 via-orange-200 to-amber-100 transition-all duration-500"
              style={{ width: `${familyPct}%` }}
              title="Family Contribution"
            />
            <div
              className="progress-shimmer h-full bg-gradient-to-r from-emerald-300 via-teal-200 to-white transition-all duration-500"
              style={{ width: `${savingPct}%` }}
              title="Savings"
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-blue-50">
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
                <span className="shrink-0 font-semibold">Goal</span>
                <input
                  autoFocus
                  inputMode="decimal"
                  type="number"
                  min="0"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder="Target ₹"
                  className="w-24 rounded-lg bg-white/95 text-slate-900 py-0.5 px-1.5 text-xs font-semibold outline-none"
                />
                <button
                  type="submit"
                  className="px-2 py-0.5 rounded-lg bg-emerald-400 text-slate-950 text-[11px] font-bold"
                >
                  Save
                </button>
                <button type="button" onClick={() => setEditingGoal(false)} className="px-1.5 py-0.5 text-[11px] text-white/85">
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
                  className="inline-flex items-center gap-1 font-semibold text-white hover:text-emerald-200 transition"
                >
                  <Target size={11} className="text-emerald-200" />
                  <span>
                    {goal > 0 ? `Goal ${formatINR(goal)} (${goalPct}%)` : 'Set savings goal'}
                  </span>
                  <Pencil size={10} />
                </button>
                <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {monthData.entries.length} {monthData.entries.length === 1 ? 'entry' : 'entries'}
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 2. Quick Add 2x2 Grid (mirrors Daily Expenses route cards) */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="glass-pill text-xs font-bold">Quick add</h2>
          <button
            type="button"
            onClick={jumpToReport}
            className="glass-pill text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-sky-500/20 transition"
          >
            ↓ Report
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
                ? 'border-blue-300 bg-blue-50/90 text-blue-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300'
                : 'border-blue-200/75 bg-white/80 backdrop-blur-lg text-slate-700 dark:border-blue-400/20 dark:bg-[#070c18]/75 dark:text-slate-200'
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
              {(['all', 'expense', 'family', 'saving', 'income'] as const).map((k) => (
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
              : 'Set your salary above and log expenses, savings, or family support.'}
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
            const summaryCats = [...new Set(dayItems.map((e) => e.category))];
            const dayNotes = [...new Set(dayItems.map((e) => e.note?.trim()).filter(Boolean))];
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
                    <span className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <span className="shrink-0">
                        {dayItems.length} {dayItems.length === 1 ? 'entry' : 'entries'}
                      </span>
                      {hasRecurring && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-blue-600 dark:text-sky-400">
                          · <Repeat size={10} />
                        </span>
                      )}
                      {dayNotes.length > 0 && (
                        <span className="truncate text-indigo-700 dark:text-sky-300">
                          · {dayNotes.join(' · ')}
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
                      const meta = KIND_META[e.kind] ?? KIND_META.family;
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
                              <span className="truncate">{e.category}</span>
                              {e.recurring && (
                                <Repeat size={11} className="shrink-0 text-blue-600 dark:text-sky-400" />
                              )}
                            </span>
                            <span className="block truncate text-[11px] text-slate-600 dark:text-slate-300">
                              {e.account || 'Bank / UPI'}
                            </span>
                            {e.note && (
                              <span className="mt-0.5 block text-[11px] font-medium text-indigo-700 dark:text-sky-300 break-words">
                                {e.kind === 'expense' || e.kind === 'family' ? 'Reason: ' : 'Note: '}
                                {e.note}
                              </span>
                            )}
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
            const meta = KIND_META[e.kind] ?? KIND_META.family;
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
                    {e.category}
                  </span>
                  <span className="block truncate text-[11px] text-slate-600 dark:text-slate-300">
                    {shortDayLabel(e.date)} · {e.account || 'Bank / UPI'}
                  </span>
                  {e.note && (
                    <span className="mt-0.5 block text-[11px] font-medium text-indigo-700 dark:text-sky-300 break-words">
                      {e.kind === 'expense' || e.kind === 'family' ? 'Reason: ' : 'Note: '}
                      {e.note}
                    </span>
                  )}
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
          totalFamily={totalFamily}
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

      {/* Wallet Quick Add Chooser */}
      {addMenuOpen &&
        createPortal(
          <div className="fixed inset-0 z-50">
            <button
              type="button"
              className="animate-fade-in absolute inset-0 bg-black/60 backdrop-blur-[2px]"
              aria-label="Close wallet add menu"
              onClick={() => setAddMenuOpen(false)}
            />
            <div className="animate-sheet-up absolute inset-x-0 bottom-0 mx-auto max-w-lg rounded-t-[28px] bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl border-t border-x border-blue-200/80 dark:border-blue-400/20 px-4 pt-3 pb-[calc(18px+env(safe-area-inset-bottom))] shadow-2xl">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/25 mx-auto mb-3.5" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white text-center mb-4">Add to Wallet</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      kind: 'expense' as EntryKind,
                      title: 'Expense',
                      sub: 'Bills, food, rent',
                      icon: <TrendingDown size={17} />,
                      grad: 'from-rose-500 via-red-500 to-rose-700',
                      shadow: 'shadow-rose-500/25',
                    },
                    {
                      kind: 'saving' as EntryKind,
                      title: 'Saving',
                      sub: 'SIP, FD, reserve',
                      icon: <PiggyBank size={17} />,
                      grad: 'from-emerald-500 via-emerald-600 to-teal-700',
                      shadow: 'shadow-emerald-500/25',
                    },
                    {
                      kind: 'income' as EntryKind,
                      title: 'Extra Income',
                      sub: 'Bonus, freelance',
                      icon: <TrendingUp size={17} />,
                      grad: 'from-indigo-500 via-violet-500 to-purple-700',
                      shadow: 'shadow-indigo-500/25',
                    },
                    {
                      kind: 'family' as EntryKind,
                      title: 'Family Contrib.',
                      sub: 'Parents, home',
                      icon: <Users size={17} />,
                      grad: 'from-amber-500 via-orange-500 to-amber-700',
                      shadow: 'shadow-amber-500/25',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      openAdd(item.kind);
                    }}
                    className={`relative overflow-hidden min-h-[100px] rounded-2xl bg-gradient-to-br ${item.grad} p-3 text-left text-white shadow-md ${item.shadow} flex flex-col justify-between hover:-translate-y-0.5 active:scale-95 transition-all`}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-4 -right-4 w-14 h-14 rounded-full bg-white/15 blur-sm"
                    />
                    <span className="relative z-10 w-8 h-8 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                      {item.icon}
                    </span>
                    <div className="relative z-10 mt-2">
                      <b className="block text-[13px] font-bold leading-tight">{item.title}</b>
                      <span className="block text-[10.5px] text-white/85 leading-tight mt-0.5 truncate">{item.sub}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Add / Edit Bottom Sheet */}
      {sheetOpen &&
        createPortal(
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
          />,
          document.body,
        )}

      {/* Undo Bar */}
      {undo &&
        createPortal(
          <div className="animate-toast-in fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] bg-gray-900 text-white rounded-lg px-3 py-2 text-sm flex items-center gap-3 shadow-lg whitespace-nowrap">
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
          </div>,
          document.body,
        )}

      {/* Clear Month Confirmation */}
      {clearConfirm &&
        createPortal(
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
          </div>,
          document.body,
        )}
    </div>
  );
}
