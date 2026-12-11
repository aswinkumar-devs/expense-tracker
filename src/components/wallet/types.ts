import { MONTH_NAMES } from '../../lib/utils';

export type EntryKind = 'expense' | 'saving' | 'income' | 'family';

export type SalaryEntry = {
  id: string;
  date: string;
  kind: EntryKind;
  category: string;
  account: string;
  toAccount?: string;
  amount: number;
  note?: string;
  recurring?: boolean;
};

export type CategoryMap = Record<EntryKind, string[]>;

export type SalaryMonthData = {
  salary: number;
  savingsGoal?: number;
  entries: SalaryEntry[];
  dismissedRecurring?: boolean;
};

export type SalaryStoreV2 = {
  categories: CategoryMap;
  accounts: string[];
  months: Record<string, SalaryMonthData>;
};

export type SortOrder = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

export const LS_KEY = 'salaryTracker.v1';

export const DEFAULT_CATEGORIES: CategoryMap = {
  expense: ['Rent', 'Food', 'Bills', 'Groceries', 'Shopping', 'EMI', 'Medical', 'Other'],
  saving: ['Bank Savings', 'SIP / Mutual Fund', 'RD / FD', 'Emergency Fund', 'Gold', 'Other'],
  income: ['Bonus', 'Freelance', 'Cashback', 'Other'],
  family: ['Parents', 'Home Expenses', 'Siblings', 'Education', 'Medical', 'Gift', 'Other'],
};

export const DEFAULT_ACCOUNTS = ['Bank / UPI', 'Cash', 'Card'];

export const KIND_META: Record<
  EntryKind,
  {
    label: string;
    plural: string;
    sign: string;
    textClass: string;
    dotClass: string;
    badgeClass: string;
  }
> = {
  expense: {
    label: 'Expense',
    plural: 'Expenses',
    sign: '-',
    textClass: 'text-rose-600 dark:text-red-400',
    dotClass: 'bg-rose-500 dark:bg-red-500',
    badgeClass: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400',
  },
  saving: {
    label: 'Saving',
    plural: 'Savings',
    sign: '',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
  },
  income: {
    label: 'Income',
    plural: 'Income',
    sign: '+',
    textClass: 'text-blue-600 dark:text-sky-400',
    dotClass: 'bg-blue-600 dark:bg-sky-400',
    badgeClass: 'bg-blue-50 text-blue-700 dark:bg-sky-500/15 dark:text-sky-300',
  },
  family: {
    label: 'Family Contribution',
    plural: 'Family',
    sign: '-',
    textClass: 'text-amber-600 dark:text-amber-400',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  },
};

export function loadSalaryStore(): SalaryStoreV2 {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { categories: DEFAULT_CATEGORIES, accounts: DEFAULT_ACCOUNTS, months: {} };
    const parsed = JSON.parse(raw);
    if (parsed && !parsed.months && typeof parsed === 'object') {
      return {
        categories: DEFAULT_CATEGORIES,
        accounts: DEFAULT_ACCOUNTS,
        months: parsed as Record<string, SalaryMonthData>,
      };
    }
    return {
      categories: {
        expense: parsed.categories?.expense?.length ? parsed.categories.expense : DEFAULT_CATEGORIES.expense,
        saving: parsed.categories?.saving?.length ? parsed.categories.saving : DEFAULT_CATEGORIES.saving,
        income: parsed.categories?.income?.length ? parsed.categories.income : DEFAULT_CATEGORIES.income,
        family: parsed.categories?.family?.length ? parsed.categories.family : DEFAULT_CATEGORIES.family,
      },
      accounts: parsed.accounts?.length ? parsed.accounts : DEFAULT_ACCOUNTS,
      months: parsed.months || {},
    };
  } catch {
    return { categories: DEFAULT_CATEGORIES, accounts: DEFAULT_ACCOUNTS, months: {} };
  }
}

export function clampDateToMonth(targetMonthKey: string, sourceDate: string): string {
  const [y, m] = targetMonthKey.split('-').map(Number);
  const maxDays = new Date(y, m, 0).getDate();
  const srcDay = Math.max(1, Math.min(maxDays, Number(sourceDate.slice(8, 10)) || 1));
  return `${targetMonthKey}-${String(srcDay).padStart(2, '0')}`;
}

export function daysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function shortDayLabel(isoDate: string): string {
  const mIdx = Number(isoDate.slice(5, 7)) - 1;
  return `${Number(isoDate.slice(8))} ${MONTH_NAMES[mIdx]?.slice(0, 3) || ''}`;
}
