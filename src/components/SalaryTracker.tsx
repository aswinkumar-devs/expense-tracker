import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Copy,
  Download,
  Landmark,
  Pencil,
  PiggyBank,
  Plus,
  Search,
  Tag,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { formatINR, formatMonthLabel, MONTH_NAMES, todayISO, uid } from '../lib/utils';

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

type EntryKind = 'expense' | 'saving' | 'income' | 'transfer';

type SalaryEntry = {
  id: string;
  date: string;
  kind: EntryKind;
  category: string;
  account: string;
  toAccount?: string;
  amount: number;
  note?: string;
};

type CategoryMap = Record<'expense' | 'saving' | 'income', string[]>;

type SalaryMonthData = {
  salary: number;
  savingsGoal?: number;
  entries: SalaryEntry[];
};

type SalaryStoreV2 = {
  categories: CategoryMap;
  accounts: string[];
  months: Record<string, SalaryMonthData>;
};

const LS_KEY = 'salaryTracker.v1';

const DEFAULT_CATEGORIES: CategoryMap = {
  expense: ['Rent', 'Food', 'Bills', 'Groceries', 'Shopping', 'EMI', 'Medical', 'Other'],
  saving: ['Bank Savings', 'SIP / Mutual Fund', 'RD / FD', 'Emergency Fund', 'Gold', 'Other'],
  income: ['Bonus', 'Freelance', 'Cashback', 'Other'],
};

const DEFAULT_ACCOUNTS = ['Bank / UPI', 'Cash', 'Card'];

function loadSalaryStore(): SalaryStoreV2 {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { categories: DEFAULT_CATEGORIES, accounts: DEFAULT_ACCOUNTS, months: {} };
    const parsed = JSON.parse(raw);
    if (parsed && !parsed.months && typeof parsed === 'object') {
      return { categories: DEFAULT_CATEGORIES, accounts: DEFAULT_ACCOUNTS, months: parsed as Record<string, SalaryMonthData> };
    }
    return {
      categories: {
        expense: parsed.categories?.expense?.length ? parsed.categories.expense : DEFAULT_CATEGORIES.expense,
        saving: parsed.categories?.saving?.length ? parsed.categories.saving : DEFAULT_CATEGORIES.saving,
        income: parsed.categories?.income?.length ? parsed.categories.income : DEFAULT_CATEGORIES.income,
      },
      accounts: parsed.accounts?.length ? parsed.accounts : DEFAULT_ACCOUNTS,
      months: parsed.months || {},
    };
  } catch {
    return { categories: DEFAULT_CATEGORIES, accounts: DEFAULT_ACCOUNTS, months: {} };
  }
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
  const [addingAccount, setAddingAccount] = useState(false);
  const [newAccInput, setNewAccInput] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | EntryKind>('all');
  const [filterAccount, setFilterAccount] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [query, setQuery] = useState('');
  const [showBreakdown, setShowBreakdown] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<SalaryEntry | null>(null);
  const [kind, setKind] = useState<EntryKind>('expense');
  const [category, setCategory] = useState('Rent');
  const [account, setAccount] = useState(store.accounts[0] || 'Bank / UPI');
  const [toAccount, setToAccount] = useState(store.accounts[1] || store.accounts[0] || 'Cash');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [newCatInput, setNewCatInput] = useState('');
  const [addingCat, setAddingCat] = useState(false);
  const [kbInset, setKbInset] = useState<{ bottom: number; maxH?: number }>({ bottom: 0 });

  useEffect(() => {
    if (!sheetOpen) { setKbInset({ bottom: 0 }); return; }
    const vv = window.visualViewport;
    const update = () => {
      if (!vv) return;
      const bottom = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
      setKbInset({ bottom, maxH: Math.round(vv.height - 12) });
    };
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('keydown', onKey);
    };
  }, [sheetOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(store));
    } catch {
      // ignore storage quota errors
    }
  }, [store]);

  const prevMonthKey = useMemo(() => {
    const keys = Object.keys(store.months).filter((k) => k < monthKey).sort().reverse();
    return keys[0] || null;
  }, [store.months, monthKey]);

  const prevMonthSalary = prevMonthKey ? store.months[prevMonthKey]?.salary || 0 : 0;
  const prevMonthGoal = prevMonthKey ? store.months[prevMonthKey]?.savingsGoal || 0 : 0;
  const monthData: SalaryMonthData = store.months[monthKey] || {
    salary: prevMonthSalary,
    savingsGoal: prevMonthGoal,
    entries: [],
  };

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

  const extraIncome = monthData.entries.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0);
  const totalIncome = monthData.salary + extraIncome;
  const totalExpenses = monthData.entries.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0);
  const totalSavings = monthData.entries.filter((e) => e.kind === 'saving').reduce((s, e) => s + e.amount, 0);
  const cashInHand = totalIncome - totalExpenses - totalSavings;

  const expensePct = totalIncome > 0 ? Math.min(100, (totalExpenses / totalIncome) * 100) : 0;
  const savingPct = totalIncome > 0 ? Math.min(100 - expensePct, (totalSavings / totalIncome) * 100) : 0;
  const goal = monthData.savingsGoal || 0;
  const goalPct = goal > 0 ? Math.min(100, Math.round((totalSavings / goal) * 100)) : 0;

  // Account-wise net flow for the month (includes transfers)
  const accountSummary = useMemo(() => {
    const map = new Map<string, { inflow: number; outflow: number }>();
    for (const acc of store.accounts) map.set(acc, { inflow: 0, outflow: 0 });
    const primaryAcc = store.accounts[0] || 'Bank / UPI';
    if (monthData.salary > 0) {
      const cur = map.get(primaryAcc) || { inflow: 0, outflow: 0 };
      cur.inflow += monthData.salary;
      map.set(primaryAcc, cur);
    }
    for (const e of monthData.entries) {
      const acc = e.account || primaryAcc;
      const cur = map.get(acc) || { inflow: 0, outflow: 0 };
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
          const dest = map.get(e.toAccount) || { inflow: 0, outflow: 0 };
          dest.inflow += e.amount;
          map.set(e.toAccount, dest);
        }
      }
    }
    return [...map.entries()];
  }, [monthData, store.accounts]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { kind: 'expense' | 'saving'; total: number }>();
    for (const e of monthData.entries) {
      if (e.kind !== 'expense' && e.kind !== 'saving') continue;
      const key = `${e.kind}:${e.category}`;
      const cur = map.get(key) || { kind: e.kind, total: 0 };
      cur.total += e.amount;
      map.set(key, cur);
    }
    return [...map.entries()]
      .map(([key, v]) => ({ category: key.split(':').slice(1).join(':'), kind: v.kind, total: v.total }))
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

  const filteredTotal = useMemo(
    () => filteredEntries.reduce((s, e) => s + (e.kind === 'income' ? e.amount : e.kind === 'transfer' ? 0 : -e.amount), 0),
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

  const hasActiveFilters = filterKind !== 'all' || filterAccount !== 'all' || filterCategory !== 'all' || query.trim() !== '';

  function clearMonthEntries() {
    if (!monthData.entries.length) return;
    if (!confirm(`Clear all ${monthData.entries.length} wallet entries for ${formatMonthLabel(monthKey)}?`)) return;
    updateMonth((cur) => ({ ...cur, entries: [] }));
    notify('Wallet entries cleared', 'info');
  }

  function openAdd(targetKind: EntryKind, existing?: SalaryEntry) {
    const k = existing?.kind || targetKind;
    setEditingEntry(existing || null);
    setKind(k);
    if (k === 'transfer') {
      setCategory(existing?.category || 'Transfer');
      setAccount(existing?.account || store.accounts[0] || 'Bank / UPI');
      setToAccount(existing?.toAccount || store.accounts[1] || store.accounts[0] || 'Cash');
    } else {
      const cats = store.categories[k];
      setCategory(existing?.category || cats[0] || 'Other');
      setAccount(existing?.account || store.accounts[0] || 'Bank / UPI');
    }
    setAmount(existing ? String(existing.amount) : '');
    setDate(existing?.date || (monthKey === todayISO().slice(0, 7) ? todayISO() : `${monthKey}-01`));
    setNote(existing?.note || '');
    setAddingCat(false);
    setNewCatInput('');
    setSheetOpen(true);
  }

  function addCustomCategory() {
    if (kind === 'transfer') return;
    const name = newCatInput.trim();
    if (!name) return;
    if (store.categories[kind].some((c) => c.toLowerCase() === name.toLowerCase())) {
      setCategory(store.categories[kind].find((c) => c.toLowerCase() === name.toLowerCase()) || name);
      setAddingCat(false);
      setNewCatInput('');
      return;
    }
    setStore((prev) => ({
      ...prev,
      categories: { ...prev.categories, [kind]: [...prev.categories[kind], name] },
    }));
    setCategory(name);
    setNewCatInput('');
    setAddingCat(false);
    notify(`Category "${name}" added`);
  }

  function deleteCategory(catName: string) {
    if (kind === 'transfer' || store.categories[kind].length <= 1) return;
    setStore((prev) => {
      const nextCats = prev.categories[kind].filter((c) => c !== catName);
      if (category === catName) setCategory(nextCats[0] || 'Other');
      return { ...prev, categories: { ...prev.categories, [kind]: nextCats } };
    });
    notify(`Removed "${catName}"`, 'info');
  }

  function addAccount() {
    const name = newAccInput.trim();
    if (!name) return;
    if (store.accounts.some((a) => a.toLowerCase() === name.toLowerCase())) {
      notify('Account already exists', 'error');
      return;
    }
    setStore((prev) => ({ ...prev, accounts: [...prev.accounts, name] }));
    setNewAccInput('');
    setAddingAccount(false);
    notify(`Account "${name}" added`);
  }

  function saveEntry() {
    const num = Number(amount);
    if (!num || num <= 0) {
      notify('Enter an amount above ₹0', 'error');
      return;
    }
    if (kind === 'transfer' && account === toAccount) {
      notify('Select two different accounts for transfer', 'error');
      return;
    }
    const cat = kind === 'transfer' ? 'Transfer' : category.trim() || 'Other';
    if (kind !== 'transfer' && !store.categories[kind].some((c) => c.toLowerCase() === cat.toLowerCase())) {
      setStore((prev) => ({
        ...prev,
        categories: { ...prev.categories, [kind]: [...prev.categories[kind], cat] },
      }));
    }
    const entry: SalaryEntry = {
      id: editingEntry?.id || uid(),
      date: date || todayISO(),
      kind,
      category: cat,
      account: account || store.accounts[0] || 'Bank / UPI',
      toAccount: kind === 'transfer' ? toAccount : undefined,
      amount: num,
      note: note.trim() || undefined,
    };
    updateMonth((cur) => ({
      ...cur,
      entries: editingEntry
        ? cur.entries.map((e) => (e.id === editingEntry.id ? entry : e))
        : [...cur.entries, entry],
    }));
    setSheetOpen(false);
    setEditingEntry(null);
    notify(editingEntry ? 'Entry updated' : 'Entry added');
    onInsert?.(
      kind === 'expense' ? `-${formatINR(num)}` : kind === 'income' ? `+${formatINR(num)}` : formatINR(num),
      kind === 'transfer' ? `${account} → ${toAccount}` : cat
    );
  }

  function removeEntry(id: string) {
    updateMonth((cur) => ({ ...cur, entries: cur.entries.filter((e) => e.id !== id) }));
    notify('Entry deleted', 'info');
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
      date: `${monthKey}-${e.date.slice(8, 10)}`,
    }));
    updateMonth((cur) => ({ ...cur, entries: [...cur.entries, ...copied] }));
    notify(`Copied ${copied.length} entries from ${formatMonthLabel(prevMonthKey)}`);
  }

  function exportLedgerCSV() {
    const lines = [['Date', 'Type', 'Category', 'From Account', 'To Account', 'Amount', 'Note'].map(csvCell).join(',')];
    if (monthData.salary > 0) {
      lines.push([`${monthKey}-01`, 'Salary', 'Monthly Salary', store.accounts[0] || 'Bank / UPI', '', monthData.salary, ''].map(csvCell).join(','));
    }
    for (const e of [...monthData.entries].sort((a, b) => a.date.localeCompare(b.date))) {
      lines.push([e.date, e.kind, e.category, e.account || '', e.toAccount || '', e.amount, e.note || ''].map(csvCell).join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `salary-ledger-${monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Ledger CSV exported');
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
          notify('Wallet backup imported');
        } catch {
          notify('Invalid wallet backup file', 'error');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  const catOptions = kind === 'transfer' ? [] : store.categories[kind];

  return (
    <div className="space-y-3">
      {/* Overview Card */}
      <section className="hero-card overflow-hidden rounded-2xl border border-cyan-200/80 bg-gradient-to-br from-white via-sky-50/70 to-cyan-100/60 shadow-[0_8px_24px_-6px_rgba(6,182,212,0.16)] dark:border-cyan-500/25 dark:from-[#08090c] dark:via-[#0a0c10] dark:to-[#051821] dark:shadow-[0_10px_28px_-6px_rgba(6,182,212,0.22)]">
        <div className="flex items-center justify-between px-3 py-2 border-b border-indigo-100/80 dark:border-indigo-500/20">
          <div className="flex items-center gap-1.5">
            <Wallet size={15} className="text-indigo-600 dark:text-indigo-400" />
            <b className="text-xs">{formatMonthLabel(monthKey)} · Wallet</b>
          </div>
          {editingSalary ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = Math.max(0, Number(salaryInput) || 0);
                updateMonth((cur) => ({ ...cur, salary: val }));
                setEditingSalary(false);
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
              <button type="submit" className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold">
                Save
              </button>
              <button type="button" onClick={() => setEditingSalary(false)} className="px-1 text-[11px] text-slate-500">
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
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400"
            >
              <span>Salary {formatINR(monthData.salary)}</span>
              <Pencil size={11} />
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-200/70 dark:divide-indigo-500/20">
          <div className="px-2 py-3 text-center">
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">Expenses</span>
            <strong className="mt-0.5 block text-base text-rose-600 dark:text-red-400">
              {formatINR(totalExpenses)}
            </strong>
          </div>
          <div className="px-2 py-3 text-center">
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">Saved</span>
            <strong className="mt-0.5 block text-base text-emerald-600 dark:text-emerald-400">
              {formatINR(totalSavings)}
            </strong>
          </div>
          <div className="px-2 py-3 text-center">
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">Balance</span>
            <strong
              className={`mt-0.5 block text-base ${
                cashInHand < 0 ? 'text-rose-600 dark:text-red-400' : 'text-slate-950 dark:text-white'
              }`}
            >
              {formatINR(cashInHand)}
            </strong>
          </div>
        </div>

        {/* Stacked Allocation Bar */}
        <div className="h-2 bg-slate-100 dark:bg-slate-800/90 flex overflow-hidden">
          <div className="progress-shimmer h-full bg-gradient-to-r from-rose-500 to-pink-500 dark:from-red-500 dark:to-rose-500 transition-all duration-500" style={{ width: `${expensePct}%` }} title="Expenses" />
          <div className="progress-shimmer h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500" style={{ width: `${savingPct}%` }} title="Savings" />
        </div>

        <div className="flex items-center justify-between px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            Inflow <b className="text-slate-800 dark:text-slate-200">{formatINR(totalIncome)}</b>
          </span>
          <div className="flex items-center gap-3">
            {totalIncome > 0 && (
              <span>
                Saved <b className="text-emerald-600 dark:text-emerald-400">{Math.round((totalSavings / totalIncome) * 100)}%</b>
              </span>
            )}
            <button onClick={exportLedgerCSV} className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400">
              <Download size={11} /> CSV
            </button>
          </div>
        </div>
      </section>

      {/* Monthly Savings Goal */}
      <section className="panel !py-2 !px-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <Target size={13} className="text-emerald-500" /> Savings Goal
          </span>
          {editingGoal ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = Math.max(0, Number(goalInput) || 0);
                updateMonth((cur) => ({ ...cur, savingsGoal: val }));
                setEditingGoal(false);
                notify('Savings goal updated');
              }}
              className="flex items-center gap-1"
            >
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
              <button type="submit" className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold">
                Save
              </button>
              <button type="button" onClick={() => setEditingGoal(false)} className="px-1 text-slate-400">
                <X size={13} />
              </button>
            </form>
          ) : (
            <button
              onClick={() => {
                setGoalInput(String(goal || ''));
                setEditingGoal(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"
            >
              <span>{goal > 0 ? `${formatINR(totalSavings)} / ${formatINR(goal)} (${goalPct}%)` : 'Set goal'}</span>
              <Pencil size={11} />
            </button>
          )}
        </div>
        {goal > 0 && (
          <div className="mt-1.5 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all" style={{ width: `${goalPct}%` }} />
          </div>
        )}
      </section>

      {/* Account Balances Strip + Add Account */}
      <div className="space-y-1.5">
        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {accountSummary.map(([acc, s]) => {
            const net = s.inflow - s.outflow;
            return (
              <div key={acc} className="panel !py-2 !px-3 shrink-0 min-w-[115px]">
                <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                  <Landmark size={11} />
                  <span>{acc}</span>
                </div>
                <b className={`block text-xs mt-0.5 tabular-nums ${net < 0 ? 'text-rose-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>
                  {formatINR(net)}
                </b>
                <span className="block text-[10px] text-slate-400">Out {formatINR(s.outflow)}</span>
              </div>
            );
          })}
          <button
            onClick={() => setAddingAccount((v) => !v)}
            className="panel !py-2 !px-3 shrink-0 flex flex-col items-center justify-center text-[11px] font-medium text-indigo-600 dark:text-indigo-400 border-dashed"
          >
            <Plus size={14} />
            <span>Account</span>
          </button>
        </div>
        {addingAccount && (
          <div className="flex gap-1.5">
            <input
              autoFocus
              value={newAccInput}
              onChange={(e) => setNewAccInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addAccount();
                }
              }}
              placeholder="Account name (e.g. HDFC, GPay)…"
              className="input-base flex-1 py-1 text-base sm:text-xs"
            />
            <button onClick={addAccount} className="px-3 py-1 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
              Add
            </button>
          </div>
        )}
      </div>

      {/* Quick Action Buttons */}
      <div className="grid grid-cols-4 gap-1.5">
        <button
          onClick={() => openAdd('expense')}
          className="panel !p-2 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-red-400 hover:-translate-y-0.5 hover:border-rose-300 dark:hover:border-red-400/40 active:scale-95 transition-all"
        >
          <TrendingDown size={14} /> Expense
        </button>
        <button
          onClick={() => openAdd('saving')}
          className="panel !p-2 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:-translate-y-0.5 hover:border-emerald-300 dark:hover:border-emerald-500/40 active:scale-95 transition-all"
        >
          <PiggyBank size={14} /> Saving
        </button>
        <button
          onClick={() => openAdd('income')}
          className="panel !p-2 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:-translate-y-0.5 hover:border-indigo-300 dark:hover:border-indigo-500/40 active:scale-95 transition-all"
        >
          <TrendingUp size={14} /> Income
        </button>
        <button
          onClick={() => openAdd('transfer')}
          className="panel !p-2 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:-translate-y-0.5 hover:border-amber-300 dark:hover:border-amber-500/40 active:scale-95 transition-all"
        >
          <ArrowLeftRight size={14} /> Transfer
        </button>
      </div>

      {/* Category Breakdown Toggle */}
      {categoryBreakdown.length > 0 && (
        <section className="panel !p-0 overflow-hidden">
          <button
            onClick={() => setShowBreakdown((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <span className="inline-flex items-center gap-1.5">
              <Tag size={13} className="text-indigo-500" /> Category Breakdown ({categoryBreakdown.length})
            </span>
            <span className="text-[11px] text-indigo-600 dark:text-indigo-400">{showBreakdown ? 'Hide' : 'View'}</span>
          </button>
          {showBreakdown && (
            <div className="animate-accordion px-3 pb-3 pt-1 space-y-2 border-t border-indigo-100/70 dark:border-indigo-500/20">
              {categoryBreakdown.map((item, idx) => {
                const denom = Math.max(totalIncome, totalExpenses + totalSavings, 1);
                const pct = Math.min(100, Math.round((item.total / denom) * 100));
                return (
                  <div key={`${item.kind}-${item.category}`}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-700 dark:text-slate-300">
                        {item.category}{' '}
                        <span className="text-[10px] text-slate-400">({item.kind})</span>
                      </span>
                      <b className="tabular-nums">
                        {formatINR(item.total)} <span className="text-[10px] font-normal text-slate-400">({pct}%)</span>
                      </b>
                    </div>
                    <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`animate-bar-right h-full rounded-full ${item.kind === 'saving' ? 'bg-emerald-500' : 'bg-rose-500 dark:bg-red-500/90'}`}
                        style={{ width: `${pct}%`, animationDelay: `${idx * 35}ms` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Search & Multi-Filter */}
      <div className="space-y-2">
        <div className="flex gap-1.5">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search category, note, amount, account, date"
              className="input-base pl-8 pr-7 py-1.5 text-xs"
            />
            {query && (
              <button
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={13} />
              </button>
            )}
          </div>
          {prevMonthKey && (store.months[prevMonthKey]?.entries.length || 0) > 0 && (
            <button
              onClick={copyPreviousMonth}
              title="Copy previous month entries"
              className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/30 px-2.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300"
            >
              <Copy size={12} /> Copy prev
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(['all', 'expense', 'saving', 'income', 'transfer'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilterKind(f)}
              className={`chip !min-h-[30px] px-3 capitalize ${
                filterKind === f
                  ? 'ring-2 ring-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold'
                  : ''
              }`}
            >
              {f === 'all' ? 'All' : f === 'expense' ? 'Expenses' : f === 'saving' ? 'Savings' : f === 'income' ? 'Income' : 'Transfers'}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <select
            aria-label="Filter by account"
            value={filterAccount}
            onChange={(e) => setFilterAccount(e.target.value)}
            className="input-base py-1 px-2 text-[11px]"
          >
            <option value="all">All Accounts</option>
            {store.accounts.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select
            aria-label="Filter by category"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="input-base py-1 px-2 text-[11px]"
          >
            <option value="all">All Categories</option>
            {usedCategories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            aria-label="Sort entries"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="input-base py-1 px-2 text-[11px]"
          >
            <option value="date_desc">Newest first</option>
            <option value="date_asc">Oldest first</option>
            <option value="amount_desc">Highest ₹</option>
            <option value="amount_asc">Lowest ₹</option>
          </select>
        </div>
      </div>

      {/* Clean Grouped Ledger */}
      <section className="panel !p-0 overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-indigo-100/80 dark:border-indigo-500/20 bg-indigo-50/30 dark:bg-indigo-950/20 text-[11px]">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {filteredEntries.length} {filteredEntries.length === 1 ? 'record' : 'records'}
            {filteredEntries.length > 0 && (
              <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                · Net <b className={filteredTotal < 0 ? 'text-rose-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>{formatINR(filteredTotal)}</b>
              </span>
            )}
          </span>
          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                onClick={() => {
                  setFilterKind('all');
                  setFilterAccount('all');
                  setFilterCategory('all');
                  setQuery('');
                }}
                className="font-medium text-indigo-600 dark:text-indigo-400"
              >
                Reset
              </button>
            )}
            {monthData.entries.length > 0 && (
              <button onClick={clearMonthEntries} className="font-medium text-rose-500 dark:text-red-400 hover:text-rose-600">
                Clear all
              </button>
            )}
          </div>
        </div>
        {filteredEntries.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-400">
            {hasActiveFilters
              ? 'No matching records for these filters.'
              : 'Set your salary above and log where your expenses, savings & transfers go.'}
          </p>
        ) : (
          <div key={`${filterKind}-${filterAccount}-${filterCategory}-${sortBy}`}>
            {groupedByDate.map(([d, dayItems], idx) => {
              const dayLabel = `${Number(d.slice(8))} ${MONTH_NAMES[Number(d.slice(5, 7)) - 1].slice(0, 3)}`;
              const weekday = new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' });
              const dayOut = dayItems.filter((x) => x.kind === 'expense' || x.kind === 'saving').reduce((s, x) => s + x.amount, 0);
              return (
                <div key={d} style={{ animationDelay: `${Math.min(idx * 25, 150)}ms` }} className="animate-item-in border-b border-indigo-100/70 dark:border-indigo-500/15 last:border-0">
                  <div className="flex items-center justify-between px-3 py-1 bg-slate-50/80 dark:bg-[#0b1120]/60 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>{dayLabel} · {weekday}</span>
                    {dayOut > 0 && <span>Out {formatINR(dayOut)}</span>}
                  </div>
                  <div className="divide-y divide-indigo-100/50 dark:divide-indigo-500/10">
                    {dayItems.map((e) => (
                      <div key={e.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                                e.kind === 'expense'
                                  ? 'bg-rose-500 dark:bg-red-500/90'
                                  : e.kind === 'saving'
                                  ? 'bg-emerald-500'
                                  : e.kind === 'transfer'
                                  ? 'bg-amber-500'
                                  : 'bg-indigo-500'
                              }`}
                            />
                            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {e.kind === 'transfer' ? `${e.account} → ${e.toAccount}` : e.category}
                            </span>
                            {e.kind !== 'transfer' && (
                              <span className="rounded bg-slate-100 dark:bg-indigo-950/50 px-1.5 py-0.5 text-[10px] text-slate-500 dark:text-indigo-300 shrink-0">
                                {e.account || 'Bank / UPI'}
                              </span>
                            )}
                          </div>
                          {e.note && <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate pl-3.5 mt-0.5">{e.note}</p>}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <b
                            className={`tabular-nums ${
                              e.kind === 'expense'
                                ? 'text-rose-600 dark:text-red-400'
                                : e.kind === 'saving'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : e.kind === 'transfer'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-indigo-600 dark:text-indigo-400'
                            }`}
                          >
                            {e.kind === 'expense' ? '-' : e.kind === 'income' ? '+' : ''}
                            {formatINR(e.amount)}
                          </b>
                          <button
                            aria-label="Edit entry"
                            onClick={() => openAdd(e.kind, e)}
                            className="p-1 text-slate-500 hover:text-indigo-600 rounded"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            aria-label="Delete entry"
                            onClick={() => removeEntry(e.id)}
                            className="p-1 text-rose-500 dark:text-red-400 hover:bg-rose-50 dark:hover:bg-red-950/30 rounded"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Wallet JSON Backup / Restore */}
      <div className="flex items-center justify-end gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
        <button onClick={exportWalletJSON} className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400">
          <Download size={12} /> Backup JSON
        </button>
        <span>·</span>
        <button onClick={importWalletJSON} className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400">
          <Upload size={12} /> Restore JSON
        </button>
      </div>

      {/* Add / Edit Sheet */}
      {sheetOpen && (
        <div className="fixed inset-0 z-50">
          <button className="animate-fade-in absolute inset-0 bg-black/70 backdrop-blur-[2px]" aria-label="Close" onClick={() => setSheetOpen(false)} />
          <div
            style={{ bottom: kbInset.bottom, maxHeight: kbInset.maxH ? `${kbInset.maxH}px` : '88dvh' }}
            className="animate-sheet-up absolute inset-x-0 flex flex-col rounded-t-2xl bg-white dark:bg-[#0a0a0c] border-t border-slate-200 dark:border-white/15 shadow-2xl"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-white/10 shrink-0">
              <b className="text-sm">
                {editingEntry ? 'Edit' : 'Add'} {kind === 'expense' ? 'Expense' : kind === 'saving' ? 'Saving' : kind === 'transfer' ? 'Transfer' : 'Income'}
              </b>
              <button className="icon-btn !min-h-[32px] !min-w-[32px]" onClick={() => setSheetOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="overflow-y-auto px-3 py-2 space-y-2 flex-1">
              {kind !== 'transfer' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {catOptions.map((c) => (
                      <span
                        key={c}
                        className={`shrink-0 inline-flex items-center rounded-xl border text-xs transition ${
                          category === c
                            ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 font-semibold'
                            : 'border-indigo-100 dark:border-white/15 bg-slate-50 dark:bg-[#070709] text-slate-700 dark:text-zinc-300'
                        }`}
                      >
                        <button type="button" onClick={() => setCategory(c)} className="px-2.5 py-1">
                          {c}
                        </button>
                        {catOptions.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Delete ${c}`}
                            onClick={() => deleteCategory(c)}
                            className="pr-1.5 text-slate-400 hover:text-rose-500"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAddingCat((v) => !v)}
                      className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-dashed border-cyan-400 dark:border-cyan-500/40 px-2.5 py-1 text-xs font-medium text-cyan-600 dark:text-cyan-400"
                    >
                      <Plus size={12} /> New
                    </button>
                  </div>
                  {addingCat && (
                    <div className="flex gap-1.5">
                      <input
                        autoFocus
                        value={newCatInput}
                        onChange={(e) => setNewCatInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomCategory();
                          }
                        }}
                        placeholder="New category name…"
                        className="input-base flex-1 py-1 text-base sm:text-xs"
                      />
                      <button
                        type="button"
                        onClick={addCustomCategory}
                        className="px-3 py-1 rounded-xl bg-cyan-600 text-white text-xs font-semibold"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <div>
                    <span className="block text-[11px] text-slate-400 mb-1">From</span>
                    <select value={account} onChange={(e) => setAccount(e.target.value)} className="input-base py-1.5 text-xs">
                      {store.accounts.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-400 mb-1">To</span>
                    <select value={toAccount} onChange={(e) => setToAccount(e.target.value)} className="input-base py-1.5 text-xs">
                      {store.accounts.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {kind !== 'transfer' && (
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  <span className="text-[11px] text-slate-400 shrink-0">Account:</span>
                  {store.accounts.map((acc) => (
                    <button
                      key={acc}
                      type="button"
                      onClick={() => setAccount(acc)}
                      className={`chip !min-h-[30px] px-2.5 ${
                        account === acc
                          ? 'ring-2 ring-cyan-500 bg-cyan-50 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 font-semibold'
                          : ''
                      }`}
                    >
                      {acc}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-[1fr_132px] gap-1.5">
                <input
                  autoFocus={!addingCat}
                  inputMode="decimal"
                  type="number"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      saveEntry();
                    }
                  }}
                  placeholder="₹ Amount"
                  className="input-base text-base font-semibold py-1.5"
                />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="input-base text-base sm:text-sm py-1.5 px-2"
                />
              </div>

              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    saveEntry();
                  }
                }}
                placeholder="Note / details (optional)"
                className="input-base text-base sm:text-sm py-1.5"
              />
            </div>

            <div className="px-3 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-white/10 shrink-0">
              <button
                type="button"
                onClick={saveEntry}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 text-white text-sm font-semibold flex items-center justify-center gap-1 shadow-md shadow-cyan-500/20"
              >
                <Plus size={16} /> Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
