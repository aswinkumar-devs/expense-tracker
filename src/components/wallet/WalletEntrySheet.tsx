import { useEffect, useState } from 'react';
import { ArrowLeftRight, PiggyBank, Plus, Repeat, TrendingDown, TrendingUp, X } from 'lucide-react';
import type { CategoryMap, EntryKind, SalaryEntry } from './types';
import { formatINR, todayISO } from '../../lib/utils';

const AMOUNT_PRESETS = [
  { label: '+100', value: 100 },
  { label: '+500', value: 500 },
  { label: '+1k', value: 1000 },
  { label: '+5k', value: 5000 },
];

const KIND_TABS: Array<{ kind: EntryKind; label: string; icon: typeof TrendingDown; activeClass: string }> = [
  {
    kind: 'expense',
    label: 'Expense',
    icon: TrendingDown,
    activeClass: 'bg-rose-500 text-white shadow-sm shadow-rose-500/25',
  },
  {
    kind: 'saving',
    label: 'Saving',
    icon: PiggyBank,
    activeClass: 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/25',
  },
  {
    kind: 'income',
    label: 'Income',
    icon: TrendingUp,
    activeClass: 'bg-blue-600 text-white shadow-sm shadow-blue-500/25',
  },
  {
    kind: 'transfer',
    label: 'Transfer',
    icon: ArrowLeftRight,
    activeClass: 'bg-amber-500 text-white shadow-sm shadow-amber-500/25',
  },
];

type Props = {
  monthKey: string;
  initialKind: EntryKind;
  initialDate?: string;
  editingEntry: SalaryEntry | null;
  categories: CategoryMap;
  accounts: string[];
  onClose: () => void;
  onSave: (entry: SalaryEntry, isEdit: boolean) => void;
  onAddCategory: (kind: 'expense' | 'saving' | 'income', name: string) => void;
  onDeleteCategory: (kind: 'expense' | 'saving' | 'income', name: string) => void;
  onAddAccount: (name: string) => boolean;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  uidFn: () => string;
};

export function WalletEntrySheet({
  monthKey,
  initialKind,
  initialDate,
  editingEntry,
  categories,
  accounts,
  onClose,
  onSave,
  onAddCategory,
  onDeleteCategory,
  onAddAccount,
  notify,
  uidFn,
}: Props) {
  const startKind: EntryKind = editingEntry?.kind || initialKind;
  const [kind, setKind] = useState<EntryKind>(startKind);
  const [category, setCategory] = useState(() => {
    if (startKind === 'transfer') return editingEntry?.category || 'Transfer';
    return editingEntry?.category || categories[startKind][0] || 'Other';
  });
  const [account, setAccount] = useState(() => editingEntry?.account || accounts[0] || 'Bank / UPI');
  const [toAccount, setToAccount] = useState(
    () => editingEntry?.toAccount || accounts[1] || accounts[0] || 'Cash'
  );
  const [amount, setAmount] = useState(() => (editingEntry ? String(editingEntry.amount) : ''));
  const [date, setDate] = useState(
    () =>
      editingEntry?.date ||
      initialDate ||
      (monthKey === todayISO().slice(0, 7) ? todayISO() : `${monthKey}-01`)
  );
  const [note, setNote] = useState(() => editingEntry?.note || '');
  const [recurring, setRecurring] = useState(() => Boolean(editingEntry?.recurring));

  const [addingCat, setAddingCat] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [addingAcc, setAddingAcc] = useState(false);
  const [newAccInput, setNewAccInput] = useState('');
  const [kbInset, setKbInset] = useState<{ bottom: number; maxH?: number }>({ bottom: 0 });

  useEffect(() => {
    const vv = window.visualViewport;
    const update = () => {
      if (!vv) return;
      const bottom = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
      setKbInset({ bottom, maxH: Math.round(vv.height - 12) });
    };
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  function switchKind(next: EntryKind) {
    setKind(next);
    setAddingCat(false);
    if (next === 'transfer') {
      setCategory('Transfer');
      if (account === toAccount) {
        const alt = accounts.find((a) => a !== account);
        if (alt) setToAccount(alt);
      }
    } else {
      const opts = categories[next];
      if (!opts.includes(category)) setCategory(opts[0] || 'Other');
    }
  }

  function addPreset(delta: number) {
    const cur = Math.max(0, Number(amount) || 0);
    setAmount(String(cur + delta));
  }

  function handleCreateCategory() {
    if (kind === 'transfer') return;
    const trimmed = newCatInput.trim();
    if (!trimmed) return;
    const existing = categories[kind].find((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setCategory(existing);
    } else {
      onAddCategory(kind, trimmed);
      setCategory(trimmed);
    }
    setNewCatInput('');
    setAddingCat(false);
  }

  function handleCreateAccount() {
    const trimmed = newAccInput.trim();
    if (!trimmed) return;
    if (onAddAccount(trimmed)) {
      setAccount(trimmed);
      setNewAccInput('');
      setAddingAcc(false);
    }
  }

  function handleSubmit() {
    const num = Number(amount);
    if (!num || num <= 0) {
      notify('Enter an amount above ₹0', 'error');
      return;
    }
    if (num > 10000000) {
      notify('Amount exceeds safe limit', 'error');
      return;
    }
    if (kind === 'transfer' && account === toAccount) {
      notify('Choose two different accounts for transfer', 'error');
      return;
    }
    const cat = kind === 'transfer' ? 'Transfer' : category.trim() || 'Other';
    if (kind !== 'transfer' && !categories[kind].some((c) => c.toLowerCase() === cat.toLowerCase())) {
      onAddCategory(kind, cat);
    }
    const entry: SalaryEntry = {
      id: editingEntry?.id || uidFn(),
      date: date || todayISO(),
      kind,
      category: cat,
      account: account || accounts[0] || 'Bank / UPI',
      toAccount: kind === 'transfer' ? toAccount : undefined,
      amount: num,
      note: note.trim() || undefined,
      recurring: kind === 'transfer' ? false : recurring || undefined,
    };
    onSave(entry, Boolean(editingEntry));
  }

  const catOptions = kind === 'transfer' ? [] : categories[kind];
  const parsedAmount = Number(amount) || 0;

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        className="animate-fade-in absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        aria-label="Close entry sheet"
        onClick={onClose}
      />
      <div
        style={{ bottom: kbInset.bottom, maxHeight: kbInset.maxH ? `${kbInset.maxH}px` : '90dvh' }}
        className="animate-sheet-up absolute inset-x-0 mx-auto max-w-lg flex flex-col rounded-t-2xl bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl border-t border-x border-blue-200/80 dark:border-blue-400/20 shadow-2xl"
      >
        {/* Sheet Header */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-blue-100/80 dark:border-white/10 shrink-0">
          <b className="text-sm text-slate-900 dark:text-white">{editingEntry ? 'Edit Entry' : 'New Wallet Entry'}</b>
          <button type="button" className="icon-btn !min-h-[32px] !min-w-[32px]" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-3 py-2.5 space-y-2.5 flex-1">
          {/* 4-Way Kind Switcher */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-blue-50/85 dark:bg-white/5 border border-blue-100/70 dark:border-white/10">
            {KIND_TABS.map((t) => {
              const Icon = t.icon;
              const active = kind === t.kind;
              return (
                <button
                  key={t.kind}
                  type="button"
                  onClick={() => switchKind(t.kind)}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                    active ? t.activeClass : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon size={12} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Amount + Quick Add Chips */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-[1fr_132px] gap-1.5">
              <input
                autoFocus={!addingCat && !addingAcc}
                inputMode="decimal"
                type="number"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                placeholder="₹ Amount"
                className="input-base text-base font-semibold py-1.5"
              />
              <input
                aria-label="Entry date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input-base text-base sm:text-xs py-1.5 px-2"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {AMOUNT_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => addPreset(p.value)}
                  className="chip !min-h-[28px] px-2.5 text-[11px] font-semibold text-blue-600 dark:text-sky-300"
                >
                  {p.label}
                </button>
              ))}
              {amount && (
                <button
                  type="button"
                  onClick={() => setAmount('')}
                  className="ml-auto text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500 px-1"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Category / Transfer Accounts */}
          {kind !== 'transfer' ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {catOptions.map((c) => (
                  <span
                    key={c}
                    className={`shrink-0 inline-flex items-center rounded-xl border text-xs transition ${
                      category === c
                        ? 'border-blue-500 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                        : 'border-blue-200/75 dark:border-blue-400/20 bg-white/80 dark:bg-[#0a1222] text-slate-700 dark:text-zinc-300'
                    }`}
                  >
                    <button type="button" onClick={() => setCategory(c)} className="px-2.5 py-1">
                      {c}
                    </button>
                    {catOptions.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete ${c}`}
                        onClick={() => {
                          onDeleteCategory(kind, c);
                          if (category === c) {
                            setCategory(catOptions.find((x) => x !== c) || 'Other');
                          }
                        }}
                        className="pr-1.5 text-slate-500 hover:text-rose-500"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setAddingCat((v) => !v)}
                  className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-dashed border-blue-400 dark:border-sky-400/40 px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-sky-400"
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
                        handleCreateCategory();
                      }
                    }}
                    placeholder="New category name…"
                    className="input-base flex-1 py-1 text-base sm:text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleCreateCategory}
                    className="px-3 py-1 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">From account</span>
                <select value={account} onChange={(e) => setAccount(e.target.value)} className="input-base py-1.5 text-xs">
                  {accounts.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">To account</span>
                <select value={toAccount} onChange={(e) => setToAccount(e.target.value)} className="input-base py-1.5 text-xs">
                  {accounts.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Account Chips */}
          {kind !== 'transfer' && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 shrink-0">Account:</span>
                {accounts.map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    onClick={() => setAccount(acc)}
                    className={`chip !min-h-[30px] px-2.5 ${
                      account === acc
                        ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                        : ''
                    }`}
                  >
                    {acc}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAddingAcc((v) => !v)}
                  className="shrink-0 inline-flex items-center gap-0.5 rounded-xl border border-dashed border-blue-300 dark:border-sky-400/30 px-2 py-1 text-[11px] font-medium text-blue-600 dark:text-sky-400"
                >
                  <Plus size={11} /> Account
                </button>
              </div>
              {addingAcc && (
                <div className="flex gap-1.5">
                  <input
                    autoFocus
                    value={newAccInput}
                    onChange={(e) => setNewAccInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCreateAccount();
                      }
                    }}
                    placeholder="Account name (e.g. HDFC, GPay)…"
                    className="input-base flex-1 py-1 text-base sm:text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleCreateAccount}
                    className="px-3 py-1 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Note + Monthly Repeat Toggle */}
          <div className="space-y-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Reason / note (e.g. Swiggy, Rent, Electricity…)"
              className="input-base text-base sm:text-sm py-1.5"
            />
            {kind !== 'transfer' && (
              <button
                type="button"
                onClick={() => setRecurring((r) => !r)}
                aria-pressed={recurring}
                className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                  recurring
                    ? 'border-blue-300 bg-blue-50/75 text-blue-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300'
                    : 'border-blue-100/80 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Repeat size={13} />
                  Repeat every month (fixed bill / SIP)
                </span>
                <span
                  className={`inline-block w-8 h-[18px] rounded-full p-0.5 transition-colors ${
                    recurring ? 'bg-blue-600 dark:bg-sky-500' : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                      recurring ? 'translate-x-3.5' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Footer Save */}
        <div className="px-3 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))] border-t border-blue-100/80 dark:border-white/10 shrink-0">
          <button
            type="button"
            onClick={handleSubmit}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/25 transition"
          >
            <Plus size={16} />
            <span>
              {editingEntry ? 'Update' : 'Save'}{' '}
              {parsedAmount > 0 ? formatINR(parsedAmount) : ''}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
