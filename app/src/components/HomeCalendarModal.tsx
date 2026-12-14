import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  PiggyBank,
  Plus,
  Receipt,
  Repeat,
  Route,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { ColumnDef, ExpenseRow, MonthData } from '../lib/types';
import { formatDateShort, formatINR, MONTH_NAMES, shiftMonth, todayISO, uid } from '../lib/utils';

type EventTag = 'event' | 'note' | 'birthday' | 'bill' | 'work';

export type CalendarEvent = {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  time?: string;
  tag: EventTag;
};

type WalletEntry = {
  id: string;
  date: string;
  kind: 'expense' | 'saving' | 'income' | 'family';
  category: string;
  account: string;
  toAccount?: string;
  amount: number;
  note?: string;
  recurring?: boolean;
};

type TodoEntry = {
  id: string;
  title: string;
  date: string;
  time: string;
  done: boolean;
  priority?: 'low' | 'medium' | 'high';
};

const LS_CALENDAR_EVENTS = 'calendarEvents.v1';

const EVENT_TAG_META: Record<EventTag, { label: string; badge: string }> = {
  event: {
    label: 'Event',
    badge: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300',
  },
  note: {
    label: 'Note',
    badge: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
  },
  birthday: {
    label: 'Birthday',
    badge: 'bg-pink-50 text-pink-600 dark:bg-pink-500/15 dark:text-pink-300',
  },
  bill: {
    label: 'Bill Due',
    badge: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  },
  work: {
    label: 'Work',
    badge: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
};

function shiftDateISO(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadCalendarEvents(): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(LS_CALENDAR_EVENTS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCalendarEvents(events: CalendarEvent[]): void {
  try {
    localStorage.setItem(LS_CALENDAR_EVENTS, JSON.stringify(events));
  } catch {
    // ignore storage quota errors
  }
}

function loadWalletEntriesForMonth(monthKey: string): WalletEntry[] {
  try {
    const raw = localStorage.getItem('salaryTracker.v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const months = parsed.months || parsed;
    const list = months?.[monthKey]?.entries;
    return Array.isArray(list) ? (list as WalletEntry[]) : [];
  } catch {
    return [];
  }
}

function loadTodosList(): TodoEntry[] {
  try {
    const raw = localStorage.getItem('todoReminders.v1');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as TodoEntry[]) : [];
  } catch {
    return [];
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type Props = {
  initialMonthKey: string;
  storeMonths: Record<string, MonthData>;
  columns: ColumnDef[];
  onClose: () => void;
  onNavigate: (tab: 'expenses' | 'salary' | 'todos') => void;
  onLogExpenseForDate: (date: string) => void;
  onEventsChanged?: () => void;
};

export function HomeCalendarModal({
  initialMonthKey,
  storeMonths,
  columns,
  onClose,
  onNavigate,
  onLogExpenseForDate,
  onEventsChanged,
}: Props) {
  const today = todayISO();
  const [viewMonthKey, setViewMonthKey] = useState(initialMonthKey);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>(loadCalendarEvents);

  const [addingEvent, setAddingEvent] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventTag, setEventTag] = useState<EventTag>('event');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedDate) {
          setSelectedDate(null);
          setAddingEvent(false);
        } else {
          onClose();
        }
      }
    };
    const onAndroidBack = (e: Event) => {
      e.preventDefault();
      if (addingEvent) {
        setAddingEvent(false);
      } else if (selectedDate) {
        setSelectedDate(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('android-overlay-back', onAndroidBack);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('android-overlay-back', onAndroidBack);
    };
  }, [onClose, selectedDate, addingEvent]);

  const [year, monthNum] = viewMonthKey.split('-').map(Number);
  const totalDays = new Date(year, monthNum, 0).getDate();
  const startWeekday = new Date(year, monthNum - 1, 1).getDay();

  const monthExpenseRows: ExpenseRow[] = useMemo(
    () => storeMonths[viewMonthKey]?.rows || [],
    [storeMonths, viewMonthKey]
  );

  const monthWalletEntries: WalletEntry[] = useMemo(
    () => loadWalletEntriesForMonth(viewMonthKey),
    [viewMonthKey]
  );

  const allTodos: TodoEntry[] = useMemo(() => loadTodosList(), []);

  const dayMarkers = useMemo(() => {
    const map = new Map<
      string,
      {
        expTotal: number;
        walletOut: number;
        walletHasSavOrInc: boolean;
        eventCount: number;
      }
    >();
    const ensure = (d: string) => {
      let cur = map.get(d);
      if (!cur) {
        cur = { expTotal: 0, walletOut: 0, walletHasSavOrInc: false, eventCount: 0 };
        map.set(d, cur);
      }
      return cur;
    };

    for (const r of monthExpenseRows) {
      ensure(r.date).expTotal += r.amount;
    }
    for (const w of monthWalletEntries) {
      const cur = ensure(w.date);
      if (w.kind === 'expense') cur.walletOut += w.amount;
      else cur.walletHasSavOrInc = true;
    }
    for (const t of allTodos) {
      if (t.date.startsWith(viewMonthKey)) {
        ensure(t.date).eventCount++;
      }
    }
    for (const ev of events) {
      if (ev.date.startsWith(viewMonthKey)) {
        ensure(ev.date).eventCount++;
      }
    }
    return map;
  }, [monthExpenseRows, monthWalletEntries, allTodos, events, viewMonthKey]);

  const monthSummary = useMemo(() => {
    const expTotal = monthExpenseRows.reduce((s, r) => s + r.amount, 0);
    const walletOut = monthWalletEntries
      .filter((w) => w.kind === 'expense')
      .reduce((s, w) => s + w.amount, 0);
    const eventTotal =
      allTodos.filter((t) => t.date.startsWith(viewMonthKey)).length +
      events.filter((ev) => ev.date.startsWith(viewMonthKey)).length;
    return { expTotal, walletOut, eventTotal, combinedSpend: expTotal + walletOut };
  }, [monthExpenseRows, monthWalletEntries, allTodos, events, viewMonthKey]);

  const dayExpenses = useMemo(
    () =>
      selectedDate
        ? monthExpenseRows
            .filter((r) => r.date === selectedDate)
            .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
        : [],
    [monthExpenseRows, selectedDate]
  );
  const dayExpenseTotal = useMemo(
    () => dayExpenses.reduce((s, r) => s + r.amount, 0),
    [dayExpenses]
  );

  const dayWallet = useMemo(
    () => (selectedDate ? monthWalletEntries.filter((w) => w.date === selectedDate) : []),
    [monthWalletEntries, selectedDate]
  );
  const dayWalletOut = useMemo(
    () => dayWallet.filter((w) => w.kind === 'expense' || w.kind === 'family').reduce((s, w) => s + w.amount, 0),
    [dayWallet]
  );
  const dayWalletSaved = useMemo(
    () => dayWallet.filter((w) => w.kind === 'saving').reduce((s, w) => s + w.amount, 0),
    [dayWallet]
  );
  const dayWalletIn = useMemo(
    () => dayWallet.filter((w) => w.kind === 'income').reduce((s, w) => s + w.amount, 0),
    [dayWallet]
  );

  const dayTodos = useMemo(
    () =>
      selectedDate
        ? allTodos
            .filter((t) => t.date === selectedDate)
            .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
        : [],
    [allTodos, selectedDate]
  );

  const dayEvents = useMemo(
    () =>
      selectedDate
        ? events
            .filter((ev) => ev.date === selectedDate)
            .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))
        : [],
    [events, selectedDate]
  );

  function switchViewMonth(nextMonthKey: string) {
    setViewMonthKey(nextMonthKey);
    setSelectedDate(null);
    setAddingEvent(false);
  }

  function stepDay(delta: number) {
    if (!selectedDate) return;
    const nextIso = shiftDateISO(selectedDate, delta);
    setSelectedDate(nextIso);
    const nextMonth = nextIso.slice(0, 7);
    if (nextMonth !== viewMonthKey) setViewMonthKey(nextMonth);
    setAddingEvent(false);
  }

  function openTodayReport() {
    const curMonth = today.slice(0, 7);
    setViewMonthKey(curMonth);
    setSelectedDate(today);
    setAddingEvent(false);
  }

  function handleAddEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDate) return;
    const title = eventTitle.trim();
    if (!title) return;
    const next: CalendarEvent = {
      id: uid(),
      date: selectedDate,
      title,
      time: eventTime.trim() || undefined,
      tag: eventTag,
    };
    const updated = [...events, next];
    setEvents(updated);
    saveCalendarEvents(updated);
    onEventsChanged?.();
    setEventTitle('');
    setEventTime('');
    setAddingEvent(false);
  }

  function handleDeleteEvent(id: string) {
    const updated = events.filter((ev) => ev.id !== id);
    setEvents(updated);
    saveCalendarEvents(updated);
    onEventsChanged?.();
  }

  const selectedDateObj = selectedDate ? new Date(`${selectedDate}T00:00:00`) : null;
  const selectedWeekdayLong = selectedDateObj
    ? selectedDateObj.toLocaleDateString('en-IN', { weekday: 'long' })
    : '';
  const selectedMonthShort = selectedDate
    ? MONTH_NAMES[Number(selectedDate.slice(5, 7)) - 1]?.slice(0, 3)
    : '';
  const selectedFullLabel = selectedDate
    ? `${selectedWeekdayLong}, ${Number(selectedDate.slice(8))} ${selectedMonthShort} ${selectedDate.slice(0, 4)}`
    : '';

  const totalCombinedSpend = dayExpenseTotal + dayWalletOut;
  const isFutureDate = Boolean(selectedDate && selectedDate > today);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close calendar"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-slate-950/60 backdrop-blur-[3px]"
      />

      {/* Detached Floating Card */}
      <div className="animate-pop-in relative z-10 w-full max-w-[396px] max-h-[86dvh] flex flex-col rounded-[28px] bg-white dark:bg-[#0a101d] border border-blue-200/70 dark:border-blue-500/25 shadow-[0_24px_64px_-12px_rgba(37,99,235,0.32)] dark:shadow-[0_24px_64px_-12px_rgba(0,0,0,0.85)] overflow-hidden">
        <div className="overflow-y-auto p-3 flex-1">
          {!selectedDate ? (
            /* STAGE 1: Pure Notched Calendar UI */
            <div key={`cal-${viewMonthKey}`} className="animate-tab-left space-y-3">
              {/* Concave-Notched Cool Blue Hero Card */}
              <div className="relative">
                {/* Seamless concave cutout mask placed outside card (-2px top/right overlap prevents any 1px blue hairline) */}
                <svg
                  viewBox="0 0 72 72"
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-[2px] -right-[2px] z-10 w-[72px] h-[72px] text-white dark:text-[#0a101d]"
                >
                  <path
                    d="M 0 0 L 0 2 Q 19 2 19 21 L 19 24 A 29 29 0 0 0 48 53 L 51 53 Q 70 53 70 72 L 72 72 L 72 0 Z"
                    fill="currentColor"
                  />
                </svg>

                {/* Detached Circular Close Button inside the concave top-right notch */}
                <button
                  type="button"
                  aria-label="Close calendar"
                  onClick={onClose}
                  className="group absolute top-0 right-0 z-20 w-[44px] h-[44px] rounded-full bg-gradient-to-br from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white shadow-lg shadow-blue-600/35 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-90 transition"
                >
                  <X size={18} strokeWidth={2.5} className="transition-transform duration-200 group-hover:rotate-90" />
                </button>

                <section className="hero-card quote-sheen relative rounded-[26px] bg-gradient-to-br from-blue-700 via-blue-600 to-sky-500 text-white p-4 pr-5 overflow-hidden shadow-[0_12px_28px_-6px_rgba(37,99,235,0.45)]">
                  {/* Seamless animated ocean-like translucent waves */}
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                    <svg
                      viewBox="0 0 720 150"
                      preserveAspectRatio="none"
                      className="animate-wave-slow absolute bottom-0 left-0 w-[200%] h-full"
                    >
                      <path
                        d="M 0 96 Q 90 62 180 96 T 360 96 T 540 96 T 720 96 L 720 160 L 0 160 Z"
                        fill="#ffffff"
                        fillOpacity="0.13"
                      />
                    </svg>
                    <svg
                      viewBox="0 0 720 150"
                      preserveAspectRatio="none"
                      className="animate-wave-reverse absolute bottom-0 left-0 w-[200%] h-full"
                    >
                      <path
                        d="M 0 112 Q 90 142 180 112 T 360 112 T 540 112 T 720 112 L 720 160 L 0 160 Z"
                        fill="#0c4a6e"
                        fillOpacity="0.22"
                      />
                    </svg>
                  </div>

                  {/* Card Content */}
                  <div className="relative z-10 space-y-2.5">
                    <div className="flex items-center gap-1.5 pr-14 text-xs font-medium text-blue-100">
                      <span>Calendar</span>
                      <span className="opacity-60">·</span>
                      <div className="inline-flex items-center gap-0.5 rounded-full bg-white/15 px-1.5 py-0.5">
                        <button
                          type="button"
                          aria-label="Previous month"
                          onClick={() => switchViewMonth(shiftMonth(viewMonthKey, -1))}
                          className="p-0.5 rounded-full hover:bg-white/20 active:scale-90 transition"
                        >
                          <ChevronLeft size={13} />
                        </button>
                        <span className="px-1 text-[11px] font-semibold text-white">
                          {MONTH_NAMES[monthNum - 1]?.slice(0, 3)} {year}
                        </span>
                        <button
                          type="button"
                          aria-label="Next month"
                          onClick={() => switchViewMonth(shiftMonth(viewMonthKey, 1))}
                          className="p-0.5 rounded-full hover:bg-white/20 active:scale-90 transition"
                        >
                          <ChevronRight size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="pr-10">
                      <h2 className="text-2xl font-extrabold tracking-tight leading-none text-white">
                        {MONTH_NAMES[monthNum - 1]}
                      </h2>
                      <p className="mt-1 text-xs font-medium text-blue-100/90">
                        {totalDays} days · {dayMarkers.size} active{' '}
                        {dayMarkers.size === 1 ? 'day' : 'days'}
                      </p>
                    </div>

                    {/* Bottom Pill Badge (matching bright yellow/white pill in reference) */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={openTodayReport}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-300 hover:bg-amber-200 text-slate-950 px-2.5 py-1 text-[11px] font-bold shadow-sm active:scale-95 transition"
                        >
                          <span>{formatDateShort(today)}</span>
                          <ArrowUpRight size={12} strokeWidth={2.5} />
                        </button>
                        <span className="text-[11px] font-medium text-blue-50 truncate">
                          {viewMonthKey === today.slice(0, 7)
                            ? 'Today report'
                            : 'Tap to view today'}
                        </span>
                      </div>
                      {monthSummary.eventTotal > 0 && (
                        <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white">
                          {monthSummary.eventTotal} events
                        </span>
                      )}
                    </div>
                  </div>
                </section>
              </div>

              {/* Clean White & Blue Calendar Grid */}
              <section className="rounded-2xl border border-blue-100/90 dark:border-white/10 bg-blue-50/35 dark:bg-white/[0.02] p-2.5 space-y-2">
                {/* Weekday Header */}
                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAYS.map((w, idx) => (
                    <span
                      key={w}
                      className={`text-[10px] font-bold uppercase tracking-wider py-1 ${
                        idx === 0
                          ? 'text-rose-500/85 dark:text-rose-400/85'
                          : idx === 6
                          ? 'text-blue-600/85 dark:text-sky-400/85'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {w}
                    </span>
                  ))}
                </div>

                {/* Days Grid (Clean Round Date Circles, no amounts) */}
                <div className="grid grid-cols-7 gap-y-2 gap-x-1 place-items-center py-1">
                  {Array.from({ length: startWeekday }).map((_, i) => (
                    <div key={`empty-${i}`} className="w-10 h-10" />
                  ))}
                  {Array.from({ length: totalDays }).map((_, i) => {
                    const dayNum = i + 1;
                    const iso = `${viewMonthKey}-${String(dayNum).padStart(2, '0')}`;
                    const isToday = iso === today;
                    const markers = dayMarkers.get(iso);
                    const hasAny =
                      Boolean(markers?.expTotal) ||
                      Boolean(markers?.walletOut) ||
                      Boolean(markers?.walletHasSavOrInc) ||
                      Boolean(markers?.eventCount);
                    const isSun = (startWeekday + i) % 7 === 0;
                    const cellIndex = startWeekday + i;
                    const waveDelay = (Math.floor(cellIndex / 7) + (cellIndex % 7)) * 22;

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => {
                          setSelectedDate(iso);
                          setAddingEvent(false);
                        }}
                        style={{ animationDelay: `${waveDelay}ms` }}
                        aria-label={`View ${formatDateShort(iso)} report`}
                        className={`animate-wave-pop relative w-10 h-10 rounded-full flex flex-col items-center justify-center transition-all duration-150 hover:scale-105 active:scale-95 ${
                          isToday
                            ? 'bg-gradient-to-br from-blue-600 to-sky-500 text-white font-extrabold ring-4 ring-blue-500/20 dark:ring-blue-400/25 shadow-[0_6px_16px_-2px_rgba(37,99,235,0.45)]'
                            : hasAny
                            ? 'bg-blue-50/90 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 font-bold hover:border-blue-400'
                            : 'hover:bg-white dark:hover:bg-white/10 font-semibold'
                        }`}
                      >
                        {isToday && (
                          <span
                            aria-hidden="true"
                            className="animate-today-ripple pointer-events-none absolute inset-0 rounded-full border-2 border-blue-500/60 dark:border-sky-400/60"
                          />
                        )}
                        <span
                          className={`text-xs leading-none ${
                            isToday
                              ? 'text-white'
                              : isSun
                              ? 'text-rose-500 dark:text-rose-400'
                              : hasAny
                              ? 'text-blue-700 dark:text-sky-300'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {dayNum}
                        </span>

                        {hasAny && (
                          <span className="absolute bottom-1 flex items-center gap-0.5">
                            {markers && markers.expTotal > 0 && (
                              <span
                                className={`w-1 h-1 rounded-full ${
                                  isToday ? 'bg-white' : 'bg-sky-500'
                                }`}
                              />
                            )}
                            {markers && (markers.walletOut > 0 || markers.walletHasSavOrInc) && (
                              <span
                                className={`w-1 h-1 rounded-full ${
                                  isToday
                                    ? 'bg-emerald-200'
                                    : markers.walletOut > 0
                                    ? 'bg-rose-500'
                                    : 'bg-emerald-500'
                                }`}
                              />
                            )}
                            {markers && markers.eventCount > 0 && (
                              <span
                                className={`w-1 h-1 rounded-full ${
                                  isToday ? 'bg-amber-200' : 'bg-amber-500'
                                }`}
                              />
                            )}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Dot Legend */}
                <div className="pt-2 border-t border-blue-100/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500" /> Daily
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Wallet
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Event
                    </span>
                  </div>
                  <span className="text-blue-600 dark:text-sky-400 font-semibold">
                    Tap date for report →
                  </span>
                </div>
              </section>
            </div>
          ) : (
            /* STAGE 2: Specific Date Full Report */
            <div key={selectedDate} className="animate-tab-right space-y-2.5">
              {/* Top Navigation Bar */}
              <div className="flex items-center justify-between gap-2 pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(null);
                    setAddingEvent(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-50 dark:bg-blue-500/15 px-2.5 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/25 active:scale-95 transition"
                >
                  <ArrowLeft size={14} /> Calendar
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous day"
                    onClick={() => stepDay(-1)}
                    className="icon-btn !min-h-[30px] !min-w-[30px]"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <b className="text-xs font-bold text-slate-800 dark:text-white px-1">
                    {formatDateShort(selectedDate)}
                  </b>
                  <button
                    type="button"
                    aria-label="Next day"
                    onClick={() => stepDay(1)}
                    className="icon-btn !min-h-[30px] !min-w-[30px]"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
                <button
                  type="button"
                  aria-label="Close calendar"
                  onClick={onClose}
                  className="group w-8 h-8 rounded-full bg-blue-50/90 dark:bg-white/10 hover:bg-blue-100 dark:hover:bg-white/20 text-slate-600 dark:text-slate-200 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-90 transition-all duration-200"
                >
                  <X size={15} strokeWidth={2.4} className="transition-transform duration-200 group-hover:rotate-90" />
                </button>
              </div>

              {/* Day Hero Banner (Notched with Detached Circular Add Button) */}
              <div className="relative">
                <svg
                  viewBox="0 0 72 72"
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-[2px] -right-[2px] z-10 w-[72px] h-[72px] text-white dark:text-[#0a101d]"
                >
                  <path
                    d="M 0 0 L 0 2 Q 19 2 19 21 L 19 24 A 29 29 0 0 0 48 53 L 51 53 Q 70 53 70 72 L 72 72 L 72 0 Z"
                    fill="currentColor"
                  />
                </svg>

                <button
                  type="button"
                  aria-label={isFutureDate ? 'Add note' : 'Add event'}
                  title={isFutureDate ? 'Add note' : 'Add event'}
                  onClick={() => {
                    if (isFutureDate) setEventTag('note');
                    setAddingEvent((v) => !v);
                  }}
                  className={`group absolute top-0 right-0 z-20 w-[44px] h-[44px] rounded-full bg-gradient-to-br from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white shadow-lg shadow-blue-600/35 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-90 transition ${addingEvent ? 'rotate-45' : ''}`}
                >
                  <Plus size={19} strokeWidth={2.5} className="transition-transform duration-200 group-hover:rotate-90" />
                </button>

                <section className="hero-card quote-sheen relative rounded-[24px] bg-gradient-to-br from-blue-600 via-blue-600 to-sky-500 text-white p-3.5 space-y-2.5 overflow-hidden shadow-md shadow-blue-600/20">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                    <svg
                      viewBox="0 0 720 150"
                      preserveAspectRatio="none"
                      className="animate-wave-slow absolute bottom-0 left-0 w-[200%] h-full"
                    >
                      <path
                        d="M 0 100 Q 90 66 180 100 T 360 100 T 540 100 T 720 100 L 720 160 L 0 160 Z"
                        fill="#ffffff"
                        fillOpacity="0.11"
                      />
                    </svg>
                  </div>
                  <div className="relative z-10 flex items-center justify-between gap-2 pr-14">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <b className="text-sm text-white truncate">{selectedFullLabel}</b>
                        {selectedDate === today && (
                          <span className="shrink-0 rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                            Today
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-blue-100">
                        {isFutureDate
                          ? 'Future date · Notes & reminders only'
                          : totalCombinedSpend > 0
                          ? `Combined day spend: ${formatINR(totalCombinedSpend)}`
                          : 'No spending recorded on this date'}
                      </p>
                    </div>
                  </div>

                {/* Summary Stats */}
                {isFutureDate ? (
                  <div className="relative z-10 flex items-center justify-between gap-2 pt-2 border-t border-white/15 text-[11px]">
                    <span className="text-blue-100">Only notes &amp; reminders can be added for future dates</span>
                    <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 font-bold text-amber-300 tabular-nums">
                      {dayEvents.length + dayTodos.length} planned
                    </span>
                  </div>
                ) : (
                  <div className="relative z-10 grid grid-cols-3 gap-1.5 pt-2 border-t border-white/15 text-center text-[11px]">
                    <div className="rounded-xl bg-white/15 backdrop-blur-sm px-2 py-1.5">
                      <span className="block text-[10px] text-blue-100">Daily Exp</span>
                      <b className="text-xs text-white tabular-nums">{formatINR(dayExpenseTotal)}</b>
                    </div>
                    <div className="rounded-xl bg-white/15 backdrop-blur-sm px-2 py-1.5">
                      <span className="block text-[10px] text-blue-100">Wallet Out</span>
                      <b className="text-xs text-white tabular-nums">{formatINR(dayWalletOut)}</b>
                    </div>
                    <div className="rounded-xl bg-white/15 backdrop-blur-sm px-2 py-1.5">
                      <span className="block text-[10px] text-blue-100">Events &amp; Tasks</span>
                      <b className="text-xs text-amber-300 tabular-nums">
                        {dayEvents.length + dayTodos.length}
                      </b>
                    </div>
                  </div>
                )}

                {/* Inline Add Calendar Event / Note Form */}
                {addingEvent && (
                  <form
                    onSubmit={handleAddEvent}
                    className="relative z-10 animate-accordion rounded-xl bg-white dark:bg-[#0b1120] text-slate-900 dark:text-white p-2.5 space-y-2 shadow-sm"
                  >
                    <div className="grid grid-cols-[1fr_102px] gap-1.5">
                      <input
                        autoFocus
                        value={eventTitle}
                        onChange={(e) => setEventTitle(e.target.value)}
                        placeholder={isFutureDate ? 'Write a note or reminder…' : 'Event title (e.g. Trip, Bill due)…'}
                        className="input-base py-1.5 text-base sm:text-xs"
                      />
                      <input
                        type="time"
                        value={eventTime}
                        onChange={(e) => setEventTime(e.target.value)}
                        className="input-base py-1.5 px-2 text-base sm:text-xs"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 overflow-x-auto">
                        {(Object.keys(EVENT_TAG_META) as EventTag[]).map((tagKey) => (
                          <button
                            key={tagKey}
                            type="button"
                            onClick={() => setEventTag(tagKey)}
                            className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                              eventTag === tagKey
                                ? 'ring-2 ring-blue-500 ' + EVENT_TAG_META[tagKey].badge
                                : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {EVENT_TAG_META[tagKey].label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="submit"
                        className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                )}
                </section>
              </div>

              {/* Events & Reminders */}
              <section className="panel space-y-2">
                <div className="flex items-center justify-between">
                  <b className="text-xs flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                    <Sparkles size={13} className="text-amber-500" />
                    Events &amp; Reminders ({dayEvents.length + dayTodos.length})
                  </b>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('todos');
                    }}
                    className="text-[11px] font-semibold text-blue-600 dark:text-sky-400"
                  >
                    Tasks →
                  </button>
                </div>
                {dayEvents.length === 0 && dayTodos.length === 0 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-blue-100/80 dark:border-white/10">
                    No events or reminders on {formatDateShort(selectedDate)}.
                  </p>
                ) : (
                  <div className="divide-y divide-blue-100/80 dark:divide-white/10 pt-1 border-t border-blue-100/80 dark:border-white/10">
                    {dayEvents.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                        <div className="min-w-0 flex-1 flex items-center gap-2">
                          <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${EVENT_TAG_META[ev.tag].badge}`}>
                            {EVENT_TAG_META[ev.tag].label}
                          </span>
                          <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                            {ev.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {ev.time && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                              <Clock size={10} /> {ev.time}
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label="Delete event"
                            onClick={() => handleDeleteEvent(ev.id)}
                            className="p-1 text-slate-500 hover:text-rose-500 rounded"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                    {dayTodos.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                        <span className="flex items-center gap-1.5 min-w-0">
                          {t.done ? (
                            <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                          ) : (
                            <Circle size={13} className="text-amber-500 shrink-0" />
                          )}
                          <span
                            className={`truncate font-medium ${
                              t.done ? 'line-through text-slate-500' : 'text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {t.title}
                          </span>
                        </span>
                        <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 shrink-0">{t.time}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {!isFutureDate && (
                <>
                  {/* Daily Expenses for Day */}
                  <section className="panel space-y-2">
                    <div className="flex items-center justify-between">
                      <b className="text-xs flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                        <Receipt size={13} className="text-blue-600 dark:text-sky-400" />
                        Daily Expenses ({dayExpenses.length})
                      </b>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onLogExpenseForDate(selectedDate);
                          }}
                          className="font-semibold text-emerald-600 dark:text-emerald-400"
                        >
                          + Log
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigate('expenses');
                          }}
                          className="font-semibold text-blue-600 dark:text-sky-400"
                        >
                          Open →
                        </button>
                      </div>
                    </div>
                    {dayExpenses.length === 0 ? (
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-blue-100/80 dark:border-white/10">
                        No daily expenses logged on {formatDateShort(selectedDate)}.
                      </p>
                    ) : (
                      <div className="divide-y divide-blue-100/80 dark:divide-white/10 pt-1 border-t border-blue-100/80 dark:border-white/10">
                        {dayExpenses.map((r) => {
                          const col = columns.find((c) => c.id === r.columnId);
                          return (
                            <div key={r.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                              <div className="min-w-0 flex-1 flex items-center gap-2">
                                <Route size={12} className="text-blue-600 dark:text-sky-400 shrink-0" />
                                <div className="min-w-0">
                                  <span className="block truncate font-medium text-slate-800 dark:text-slate-100">
                                    {col?.shortLabel || col?.label || 'Other'}
                                  </span>
                                  {(r.time || r.note) && (
                                    <span className="block truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                      {[r.time, r.note].filter(Boolean).join(' · ')}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <b className="tabular-nums text-slate-900 dark:text-white shrink-0">
                                {formatINR(r.amount)}
                              </b>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Wallet Activity for Day */}
                  <section className="panel space-y-2">
                    <div className="flex items-center justify-between">
                      <b className="text-xs flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                        <Wallet size={13} className="text-blue-600 dark:text-sky-400" />
                        Wallet Activity ({dayWallet.length})
                      </b>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate('salary');
                        }}
                        className="text-[11px] font-semibold text-blue-600 dark:text-sky-400"
                      >
                        Open →
                      </button>
                    </div>
                    {dayWallet.length === 0 ? (
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-blue-100/80 dark:border-white/10">
                        No wallet transactions on {formatDateShort(selectedDate)}.
                      </p>
                    ) : (
                      <>
                        <div className="divide-y divide-blue-100/80 dark:divide-white/10 pt-1 border-t border-blue-100/80 dark:border-white/10">
                          {dayWallet.map((w) => {
                            const Icon =
                              w.kind === 'expense'
                                ? TrendingDown
                                : w.kind === 'saving'
                                ? PiggyBank
                                : w.kind === 'income'
                                ? TrendingUp
                                : Users;
                            const colorClass =
                              w.kind === 'expense'
                                ? 'text-rose-600 dark:text-red-400'
                                : w.kind === 'saving'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : w.kind === 'income'
                                ? 'text-blue-600 dark:text-sky-400'
                                : 'text-amber-600 dark:text-amber-400';
                            const sign =
                              w.kind === 'expense' || w.kind === 'family' ? '-' : w.kind === 'income' ? '+' : '';
                            return (
                              <div key={w.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                                <div className="min-w-0 flex-1 flex items-center gap-2">
                                  <Icon size={12} className={`${colorClass} shrink-0`} />
                                  <div className="min-w-0">
                                    <span className="flex items-center gap-1 truncate font-medium text-slate-800 dark:text-slate-100">
                                      <span className="truncate">{w.category}</span>
                                      {w.recurring && <Repeat size={10} className="text-blue-500 shrink-0" />}
                                    </span>
                                    <span className="block truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                      {w.account}
                                      {w.note ? ` · ${w.note}` : ''}
                                    </span>
                                  </div>
                                </div>
                                <b className={`tabular-nums shrink-0 ${colorClass}`}>
                                  {sign}
                                  {formatINR(w.amount)}
                                </b>
                              </div>
                            );
                          })}
                        </div>
                        {(dayWalletSaved > 0 || dayWalletIn > 0) && (
                          <div className="flex items-center justify-end gap-3 pt-1 border-t border-blue-100/80 dark:border-white/10 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                            {dayWalletIn > 0 && (
                              <span>
                                In <b className="text-blue-600 dark:text-sky-400">+{formatINR(dayWalletIn)}</b>
                              </span>
                            )}
                            {dayWalletSaved > 0 && (
                              <span>
                                Saved <b className="text-emerald-600 dark:text-emerald-400">{formatINR(dayWalletSaved)}</b>
                              </span>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </section>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
