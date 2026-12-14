import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlarmClock,
  AlignLeft,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { MONTH_NAMES, todayISO, uid } from '../lib/utils';
import {
  type AppNotifPermission,
  fireAppNotification,
  getAppNotifPermission,
  requestAppNotifPermission,
  syncScheduledTodoNotifications,
} from '../lib/nativeMobile';

export type TodoRepeat = 'none' | 'daily' | 'monthly';
export type TodoPriority = 'low' | 'medium' | 'high';

export type TodoItem = {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  repeat: TodoRepeat;
  priority: TodoPriority;
  done: boolean;
  notifiedAt?: string;
  note?: string;
};

const LS_KEY = 'todoReminders.v1';

export function loadTodos(): TodoItem[] {
  try {
    const raw = localStorage.getItem(LS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTodos(items: TodoItem[]): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function nowLocalKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nextOccurrenceDate(dateStr: string, repeat: TodoRepeat): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (repeat === 'daily') d.setDate(d.getDate() + 1);
  else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateLabel(dateStr: string): string {
  const today = todayISO();
  if (dateStr === today) return 'Today';
  if (dateStr === addDaysISO(today, 1)) return 'Tomorrow';
  const monthIdx = Number(dateStr.slice(5, 7)) - 1;
  const monthName = MONTH_NAMES[monthIdx]?.slice(0, 3) || '';
  return `${Number(dateStr.slice(8))} ${monthName} ${dateStr.slice(0, 4)}`;
}

async function fireSystemNotification(
  title: string,
  body: string,
  extra?: { summaryText?: string; largeBody?: string; inboxList?: string[] }
) {
  await fireAppNotification(title, body, {
    summaryText: extra?.summaryText ?? 'Task Reminder',
    largeBody: extra?.largeBody ?? body,
    inboxList: extra?.inboxList,
  });
}

/**
 * Background reminder watcher: fires notifications when tasks hit their scheduled date/time,
 * even while the user is on another tab.
 */
export function useTodoReminderWatcher(
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void
): number {
  const [dueCount, setDueCount] = useState(0);

  useEffect(() => {
    function check() {
      const items = loadTodos();
      const nowKey = nowLocalKey();
      let changed = false;
      let due = 0;

      const updated = items.map((item) => {
        if (item.done) return item;
        const targetKey = `${item.date}T${item.time || '09:00'}`;
        if (targetKey <= nowKey) {
          due += 1;
          if (!item.notifiedAt) {
            changed = true;
            fireSystemNotification(`⏰ ${item.title}`, item.note || `Due ${item.date} at ${item.time || '09:00'}`, {
              summaryText: 'Task Reminder',
              largeBody: `${item.title}${item.note ? `\n📝 ${item.note}` : ''}\n🕒 Due ${item.date} · ${item.time || '09:00'}`,
            });
            notify(`Reminder: ${item.title}`, 'info');
            return { ...item, notifiedAt: nowKey };
          }
        }
        return item;
      });

      setDueCount(due);
      if (changed) {
        saveTodos(updated);
        window.dispatchEvent(new Event('todo-reminders-updated'));
      }
    }

    check();
    const id = setInterval(check, 3000);
    const onVisible = () => {
      if (!document.hidden) check();
    };
    window.addEventListener('todo-reminders-updated', check);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      window.removeEventListener('todo-reminders-updated', check);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [notify]);

  return dueCount;
}

export function TodoReminder({
  notify,
  onInsert,
}: {
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onInsert?: (label: string, sub?: string) => void;
}) {
  const [items, setItems] = useState<TodoItem[]>(loadTodos);
  const [filter, setFilter] = useState<'pending' | 'today' | 'done' | 'all'>('pending');
  const [perm, setPerm] = useState<AppNotifPermission>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );

  useEffect(() => {
    void getAppNotifPermission().then(setPerm);
    const onPermChange = () => void getAppNotifPermission().then(setPerm);
    window.addEventListener('notif-permission-updated', onPermChange);
    return () => window.removeEventListener('notif-permission-updated', onPermChange);
  }, []);

  // Task detail / action sheet (prevents accidental one-tap done)
  const [viewing, setViewing] = useState<TodoItem | null>(null);
  const [undo, setUndo] = useState<{ label: string; restore: () => void } | null>(null);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5500);
    return () => clearTimeout(t);
  }, [undo]);

  // Add / Edit 3-step flow state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<TodoItem | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('09:00');
  const [repeat, setRepeat] = useState<TodoRepeat>('none');
  const [priority, setPriority] = useState<TodoPriority>('medium');
  const [kbInset, setKbInset] = useState<{ bottom: number; maxH?: number }>({ bottom: 0 });

  useEffect(() => {
    if (!sheetOpen && !viewing) {
      setKbInset({ bottom: 0 });
      return;
    }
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
      if (e.key === 'Escape') {
        setSheetOpen(false);
        setViewing(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('keydown', onKey);
    };
  }, [sheetOpen, viewing]);

  useEffect(() => {
    saveTodos(items);
    void syncScheduledTodoNotifications(items);
    window.dispatchEvent(new Event('todo-reminders-updated'));
  }, [items]);

  useEffect(() => {
    const sync = () => setItems(loadTodos());
    window.addEventListener('todo-reminders-updated', sync);
    return () => window.removeEventListener('todo-reminders-updated', sync);
  }, []);

  useEffect(() => {
    const onOpenTodo = () => {
      setViewing(null);
      setEditing(null);
      setTitle('');
      setNote('');
      setDate(todayISO());
      setTime('09:00');
      setRepeat('none');
      setPriority('medium');
      setStep(1);
      setSheetOpen(true);
    };
    window.addEventListener('open-todo-entry', onOpenTodo);
    return () => window.removeEventListener('open-todo-entry', onOpenTodo);
  }, []);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (sheetOpen) {
        e.preventDefault();
        setSheetOpen(false);
      } else if (viewing) {
        e.preventDefault();
        setViewing(null);
      }
    };
    window.addEventListener('android-overlay-back', onBack);
    return () => window.removeEventListener('android-overlay-back', onBack);
  }, [sheetOpen, viewing]);

  async function requestPermission() {
    const res = await requestAppNotifPermission();
    setPerm(res);
    if (res === 'granted') {
      notify('Notifications enabled!');
      fireSystemNotification('Reminders Active', 'You will be notified when tasks are due.');
    } else if (res === 'denied') {
      notify('Notification permission denied in app settings', 'error');
    } else if (res === 'unsupported') {
      notify('Notifications are not supported on this device', 'error');
    }
  }

  function openForm(item?: TodoItem) {
    setViewing(null);
    setEditing(item || null);
    setTitle(item?.title || '');
    setNote(item?.note || '');
    setDate(item?.date || todayISO());
    setTime(item?.time || '09:00');
    setRepeat(item?.repeat || 'none');
    setPriority(item?.priority || 'medium');
    setStep(1);
    setSheetOpen(true);
  }

  function goToStep(next: 1 | 2 | 3) {
    if (next > 1 && !title.trim()) {
      notify('Enter a task title first', 'error');
      setStep(1);
      return;
    }
    setStep(next);
  }

  function saveTask() {
    const clean = title.trim();
    if (!clean) {
      notify('Enter a task title', 'error');
      setStep(1);
      return;
    }
    const nextItem: TodoItem = {
      id: editing?.id || uid(),
      title: clean,
      note: note.trim() || undefined,
      date: date || todayISO(),
      time: time || '09:00',
      repeat,
      priority,
      done: editing?.done || false,
      notifiedAt: undefined, // re-arm reminder if edited
    };
    setItems((prev) =>
      editing ? prev.map((x) => (x.id === editing.id ? nextItem : x)) : [nextItem, ...prev]
    );
    setSheetOpen(false);
    setEditing(null);
    notify(editing ? 'Task updated' : 'Task & reminder saved');
    onInsert?.(editing ? 'Task Updated' : 'Reminder Set', clean);
  }

  function toggleDone(item: TodoItem) {
    if (!item.done && item.repeat !== 'none') {
      const nextDate = nextOccurrenceDate(item.date, item.repeat);
      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id ? { ...x, date: nextDate, notifiedAt: undefined, done: false } : x
        )
      );
      setViewing(null);
      notify(`Completed! Next ${item.repeat} reminder set for ${nextDate}`, 'success');
      return;
    }
    const nextDone = !item.done;
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, done: nextDone } : x)));
    setViewing(null);
    notify(nextDone ? 'Task marked as done' : 'Task reopened as pending', 'success');
  }

  function snoozeTask(item: TodoItem, mode: '15m' | '1h' | 'tomorrow') {
    let nextDate = item.date;
    let nextTime = item.time || '09:00';
    if (mode === 'tomorrow') {
      nextDate = addDaysISO(todayISO(), 1);
    } else {
      const mins = mode === '15m' ? 15 : 60;
      const schedMs = new Date(`${item.date}T${nextTime}:00`).getTime();
      const baseMs = Math.max(Date.now(), Number.isFinite(schedMs) ? schedMs : Date.now());
      const d = new Date(baseMs + mins * 60 * 1000);
      nextDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      nextTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    setItems((prev) =>
      prev.map((x) =>
        x.id === item.id ? { ...x, date: nextDate, time: nextTime, notifiedAt: undefined, done: false } : x
      )
    );
    setViewing(null);
    const label = mode === 'tomorrow' ? `Tomorrow · ${nextTime}` : `${formatDateLabel(nextDate)} · ${nextTime}`;
    notify(`Snoozed to ${label}`, 'info');
    onInsert?.('Snoozed', `${item.title} (${label})`);
  }

  function removeTask(item: TodoItem) {
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    setViewing(null);
    setUndo({
      label: `Deleted "${item.title}"`,
      restore: () => {
        setItems((prev) => (prev.some((x) => x.id === item.id) ? prev : [item, ...prev]));
        notify('Task restored', 'success');
      },
    });
  }

  const today = todayISO();
  const nowKey = nowLocalKey();

  const pendingCount = items.filter((i) => !i.done).length;
  const todayCount = items.filter((i) => !i.done && i.date === today).length;
  const doneCount = items.filter((i) => i.done).length;

  const filtered = useMemo(() => {
    return items
      .filter((i) => {
        if (filter === 'pending') return !i.done;
        if (filter === 'today') return !i.done && i.date === today;
        if (filter === 'done') return i.done;
        return true;
      })
      .sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        return `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`);
      });
  }, [items, filter, today]);

  return (
    <div className="w-full min-w-0 space-y-3">
      {/* Notification Permission Banner */}
      {perm !== 'granted' ? (
        <section className="panel flex items-center justify-between gap-2 border-amber-200 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/30">
          <div className="flex items-center gap-2 min-w-0">
            <BellOff size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="min-w-0">
              <b className="block text-xs text-slate-900 dark:text-slate-100">
                {perm === 'denied' ? 'Notifications blocked' : 'Enable reminder alerts'}
              </b>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {perm === 'denied'
                  ? 'Allow notifications in browser site settings'
                  : 'Get alerted when tasks reach their due time'}
              </span>
            </div>
          </div>
          {perm !== 'denied' && perm !== 'unsupported' && (
            <button
              onClick={requestPermission}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
            >
              Allow
            </button>
          )}
        </section>
      ) : (
        <div className="glass-bar">
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
            <BellRing size={12} /> Notifications active
          </span>
          <button
            onClick={() =>
              fireSystemNotification(
                'Reminders Active ✨',
                'Your scheduled task alerts are working with Expense Tracker.',
                {
                  summaryText: 'Smart Task Alert',
                  inboxList: [
                    '• Branded logo heads-up banners',
                    '• Scheduled alerts even in background',
                  ],
                }
              )
            }
            className="text-blue-600 dark:text-sky-400 font-semibold"
          >
            Test alert
          </button>
        </div>
      )}

      {/* Summary Card */}
      <section className="hero-card overflow-hidden rounded-2xl border border-blue-200/80 bg-gradient-to-br from-white/90 via-blue-50/75 to-sky-100/70 backdrop-blur-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.16)] dark:border-blue-400/25 dark:from-[#081020]/85 dark:via-[#0b152a]/75 dark:to-[#071c33]/75 dark:shadow-[0_10px_28px_-6px_rgba(37,99,235,0.22)]">
        <div className="grid grid-cols-3 divide-x divide-blue-200/60 dark:divide-white/10">
          <div className="px-2 py-2.5 text-center">
            <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Pending</span>
            <strong className="mt-0.5 block text-base text-slate-950 dark:text-white">{pendingCount}</strong>
          </div>
          <div className="px-2 py-2.5 text-center">
            <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Today</span>
            <strong className="mt-0.5 block text-base text-blue-600 dark:text-sky-400">{todayCount}</strong>
          </div>
          <div className="px-2 py-2.5 text-center">
            <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">Done</span>
            <strong className="mt-0.5 block text-base text-emerald-600 dark:text-emerald-400">{doneCount}</strong>
          </div>
        </div>
      </section>

      {/* Filter & Add Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1.5 overflow-x-auto">
          {(['pending', 'today', 'done', 'all'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`chip !min-h-[32px] px-3 capitalize ${
                filter === f
                  ? 'ring-2 ring-blue-500 dark:ring-sky-400 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                  : ''
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        <button
          onClick={() => openForm()}
          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-sm shadow-blue-500/25 active:scale-95 transition"
        >
          <Plus size={14} /> Add Task
        </button>
      </div>

      {/* Task List — tapping a task opens its detail & action sheet (never auto-completes) */}
      <section className="panel !p-0 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <Bell size={24} className="mx-auto text-blue-500 dark:text-sky-400" />
            <p className="text-xs text-slate-600 dark:text-slate-300">No tasks in this view. Tap Add Task to create one.</p>
          </div>
        ) : (
          <div key={filter} className="divide-y divide-blue-100/80 dark:divide-white/10">
            {filtered.map((item, idx) => {
              const isOverdue = !item.done && `${item.date}T${item.time}` <= nowKey;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setViewing(item)}
                  style={{ animationDelay: `${Math.min(idx * 25, 150)}ms` }}
                  className={`animate-item-in w-full text-left flex items-start gap-2.5 px-3 py-2.5 text-xs hover:bg-blue-50/50 dark:hover:bg-white/[0.03] active:bg-blue-50/75 dark:active:bg-white/[0.06] transition ${
                    item.done ? 'opacity-65' : isOverdue ? 'bg-rose-50/45 dark:bg-rose-950/20' : ''
                  }`}
                >
                  <span className="mt-0.5 shrink-0" aria-hidden="true">
                    {item.done ? (
                      <CheckCircle2 size={17} className="text-emerald-500" />
                    ) : isOverdue ? (
                      <Circle size={17} className="text-rose-500 animate-pulse" />
                    ) : (
                      <Circle size={17} className="text-blue-500 dark:text-sky-400" />
                    )}
                  </span>

                  {/* Ordered: 1. Title -> 2. Description/Note -> 3. Date & Time */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`font-semibold text-sm ${
                          item.done ? 'line-through text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.title}
                      </span>
                      {item.priority === 'high' && !item.done && (
                        <span className="rounded bg-rose-100 dark:bg-red-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-red-400">
                          High
                        </span>
                      )}
                      {item.repeat !== 'none' && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-blue-50 dark:bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-sky-300">
                          <Repeat size={10} /> {item.repeat}
                        </span>
                      )}
                    </div>

                    {item.note && (
                      <p className="text-[11px] leading-relaxed text-slate-700 dark:text-zinc-200 line-clamp-2">
                        {item.note}
                      </p>
                    )}

                    <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          isOverdue ? 'text-rose-600 dark:text-red-400 font-semibold' : ''
                        }`}
                      >
                        <Clock size={11} /> {formatDateLabel(item.date)} · {item.time}
                        {isOverdue ? ' (Due)' : ''}
                      </span>
                    </div>
                  </div>

                  <ChevronRight size={16} className="mt-1 shrink-0 text-slate-500 dark:text-slate-400" />
                </button>
              );
            })}
          </div>
        )}
      </section>

      {doneCount > 0 && (
        <div className="flex justify-end">
          <button
            onClick={() => {
              const snapshot = items.filter((i) => i.done);
              setItems((prev) => prev.filter((i) => !i.done));
              setUndo({
                label: `Cleared ${snapshot.length} completed`,
                restore: () => {
                  setItems((prev) => [...prev, ...snapshot.filter((s) => !prev.some((p) => p.id === s.id))]);
                  notify('Completed tasks restored', 'success');
                },
              });
            }}
            className="glass-pill text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-rose-600"
          >
            Clear completed ({doneCount})
          </button>
        </div>
      )}

      {/* Task Detail & Deliberate Action Sheet */}
      {viewing &&
        createPortal(
          <div className="fixed inset-0 z-50">
            <button
              className="animate-fade-in absolute inset-0 bg-black/70 backdrop-blur-[2px]"
              aria-label="Close"
              onClick={() => setViewing(null)}
            />
          <div
            style={{ bottom: kbInset.bottom, maxHeight: kbInset.maxH ? `${kbInset.maxH}px` : '88dvh' }}
            className="animate-sheet-up absolute inset-x-0 flex flex-col rounded-t-2xl bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl border-t border-blue-200/80 dark:border-blue-400/20 shadow-2xl"
          >
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-blue-100/80 dark:border-white/10 shrink-0">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    viewing.done
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : `${viewing.date}T${viewing.time}` <= nowKey
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                        : 'bg-blue-50 text-blue-700 dark:bg-sky-500/15 dark:text-sky-300'
                  }`}
                >
                  {viewing.done
                    ? 'Completed'
                    : `${viewing.date}T${viewing.time}` <= nowKey
                      ? 'Due Now'
                      : 'Scheduled'}
                </span>
                {viewing.priority === 'high' && (
                  <span className="rounded-full bg-rose-100 dark:bg-red-950/50 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-red-400">
                    High priority
                  </span>
                )}
                {viewing.repeat !== 'none' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] text-slate-600 dark:text-slate-300 capitalize">
                    <Repeat size={10} /> {viewing.repeat}
                  </span>
                )}
              </div>
              <button className="icon-btn !min-h-[32px] !min-w-[32px]" onClick={() => setViewing(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="overflow-y-auto px-3.5 py-3 space-y-3 flex-1">
              {/* 1. Title */}
              <div>
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-0.5">
                  Task Title
                </span>
                <h3
                  className={`text-base font-bold ${
                    viewing.done ? 'line-through text-slate-500' : 'text-slate-950 dark:text-white'
                  }`}
                >
                  {viewing.title}
                </h3>
              </div>

              {/* 2. Description / Note */}
              <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/45 dark:bg-blue-950/20 px-3 py-2.5">
                <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  <AlignLeft size={11} /> Description / Note
                </span>
                <p className="text-xs leading-relaxed text-slate-800 dark:text-zinc-200 whitespace-pre-wrap">
                  {viewing.note || <span className="text-slate-500 dark:text-slate-400 italic">No description added.</span>}
                </p>
              </div>

              {/* 3. Date & Time */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/35 dark:bg-blue-950/15 px-3 py-2 flex items-center gap-2">
                  <Calendar size={15} className="text-blue-600 dark:text-sky-400 shrink-0" />
                  <div>
                    <span className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">Date</span>
                    <b className="text-xs text-slate-900 dark:text-zinc-100">{formatDateLabel(viewing.date)}</b>
                  </div>
                </div>
                <div className="rounded-xl border border-blue-100/80 dark:border-blue-400/15 bg-blue-50/35 dark:bg-blue-950/15 px-3 py-2 flex items-center gap-2">
                  <Clock size={15} className="text-blue-600 dark:text-sky-400 shrink-0" />
                  <div>
                    <span className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">Time</span>
                    <b className="text-xs text-slate-900 dark:text-zinc-100">{viewing.time}</b>
                  </div>
                </div>
              </div>

              {/* Quick Snooze (only for pending tasks) */}
              {!viewing.done && (
                <div className="rounded-xl border border-amber-200/80 dark:border-amber-500/25 bg-amber-50/50 dark:bg-amber-950/20 px-3 py-2.5 space-y-1.5">
                  <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    <AlarmClock size={12} /> Quick Snooze Reminder
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      ['15m', '+15 min'],
                      ['1h', '+1 hour'],
                      ['tomorrow', 'Tomorrow'],
                    ] as const).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => snoozeTask(viewing, mode)}
                        className="rounded-lg border border-amber-200/90 dark:border-amber-500/30 bg-white/90 dark:bg-black/40 py-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/30 active:scale-95 transition"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-3.5 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom))] border-t border-blue-100/80 dark:border-white/10 space-y-2 shrink-0">
              <button
                type="button"
                onClick={() => toggleDone(viewing)}
                className={`w-full py-2.5 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.99] transition ${
                  viewing.done
                    ? 'bg-gradient-to-r from-blue-600 to-sky-500'
                    : 'bg-gradient-to-r from-emerald-600 to-teal-500'
                }`}
              >
                {viewing.done ? (
                  <>
                    <RotateCcw size={15} /> Reopen as Pending
                  </>
                ) : viewing.repeat !== 'none' ? (
                  <>
                    <Check size={16} /> Complete &amp; Schedule Next
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} /> Mark as Done
                  </>
                )}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openForm(viewing)}
                  className="py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 active:scale-95 transition"
                >
                  <Pencil size={13} /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => removeTask(viewing)}
                  className="py-2 rounded-xl border border-rose-200 dark:border-rose-500/25 text-rose-600 dark:text-red-400 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-rose-50 dark:hover:bg-red-950/30 active:scale-95 transition"
                >
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Add / Edit Task Guided Flow Sheet: 1. Title -> 2. Description -> 3. Date & Time */}
      {sheetOpen &&
        createPortal(
          <div className="fixed inset-0 z-50">
            <button
              className="animate-fade-in absolute inset-0 bg-black/70 backdrop-blur-[2px]"
              aria-label="Close"
              onClick={() => setSheetOpen(false)}
            />
          <div
            style={{ bottom: kbInset.bottom, maxHeight: kbInset.maxH ? `${kbInset.maxH}px` : '88dvh' }}
            className="animate-sheet-up absolute inset-x-0 flex flex-col rounded-t-2xl bg-white/95 dark:bg-[#070c18]/95 backdrop-blur-xl border-t border-blue-200/80 dark:border-blue-400/20 shadow-2xl"
          >
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-blue-100/80 dark:border-white/10 shrink-0">
              <div>
                <b className="text-sm block text-slate-900 dark:text-white">{editing ? 'Edit Task' : 'New Task'}</b>
                {!editing && (
                  <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
                    Step {step} of 3 · {step === 1 ? 'Title' : step === 2 ? 'Description' : 'Date & Time'}
                  </span>
                )}
              </div>
              <button className="icon-btn !min-h-[32px] !min-w-[32px]" onClick={() => setSheetOpen(false)}>
                <X size={16} />
              </button>
            </div>

            {/* Step Tabs (when creating) */}
            {!editing && (
              <div className="grid grid-cols-3 gap-1.5 px-3.5 pt-2.5 shrink-0">
                {([
                  [1, '1. Title'],
                  [2, '2. Description'],
                  [3, '3. Date & Time'],
                ] as const).map(([s, label]) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => goToStep(s)}
                    className={`rounded-xl py-1.5 text-[11px] font-semibold transition ${
                      step === s
                        ? 'bg-blue-600 dark:bg-sky-500 text-white shadow-sm'
                        : step > s
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'bg-blue-50/75 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="overflow-y-auto px-3.5 py-3 space-y-3 flex-1">
              {/* Step 1 / Section 1: Title */}
              {(editing || step === 1) && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    1. Task Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    autoFocus={!editing || step === 1}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !editing) {
                        e.preventDefault();
                        goToStep(2);
                      }
                    }}
                    placeholder="e.g. Pay Wi-Fi bill, Call bank..."
                    className="input-base text-base font-medium py-2"
                  />
                </div>
              )}

              {/* Step 2 / Section 2: Description / Note */}
              {(editing || step === 2) && (
                <div className="space-y-1.5">
                  {!editing && title.trim() && (
                    <div className="rounded-lg bg-slate-100/80 dark:bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300 truncate">
                      Task: {title.trim()}
                    </div>
                  )}
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    2. Description / Note <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <textarea
                    autoFocus={!editing && step === 2}
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Write details, steps, or notes about this task..."
                    className="input-base text-sm py-2 resize-none leading-relaxed"
                  />
                </div>
              )}

              {/* Step 3 / Section 3: Date & Time */}
              {(editing || step === 3) && (
                <div className="space-y-2.5">
                  {!editing && title.trim() && (
                    <div className="rounded-lg bg-slate-100/80 dark:bg-white/5 px-2.5 py-1.5 space-y-0.5">
                      <b className="block text-xs text-slate-800 dark:text-zinc-200 truncate">{title.trim()}</b>
                      {note.trim() && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{note.trim()}</p>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      3. Date &amp; Time
                    </label>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setDate(todayISO())}
                        className={`chip !min-h-[24px] px-2 text-[10px] ${date === todayISO() ? 'ring-1 ring-blue-500 text-blue-700 dark:text-sky-300 font-semibold' : ''}`}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setDate(addDaysISO(todayISO(), 1))}
                        className={`chip !min-h-[24px] px-2 text-[10px] ${date === addDaysISO(todayISO(), 1) ? 'ring-1 ring-blue-500 text-blue-700 dark:text-sky-300 font-semibold' : ''}`}
                      >
                        Tomorrow
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="input-base text-base sm:text-sm py-2 px-2"
                    />
                    <input
                      type="time"
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="input-base text-base sm:text-sm py-2 px-2"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                    <div className="flex items-center gap-1">
                      {(['none', 'daily', 'monthly'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRepeat(r)}
                          className={`chip !min-h-[30px] px-2.5 capitalize ${
                            repeat === r
                              ? 'ring-2 ring-blue-500 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                              : ''
                          }`}
                        >
                          {r === 'none' ? 'Once' : r}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      {(['low', 'medium', 'high'] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPriority(p)}
                          className={`chip !min-h-[30px] px-2 capitalize ${
                            priority === p
                              ? 'ring-2 ring-blue-500 bg-blue-50 dark:bg-sky-500/20 text-blue-700 dark:text-sky-300 font-semibold'
                              : ''
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Controls */}
            <div className="px-3.5 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))] border-t border-blue-100/80 dark:border-white/10 shrink-0">
              {editing ? (
                <button
                  type="button"
                  onClick={saveTask}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-sm font-semibold flex items-center justify-center gap-1"
                >
                  <Check size={16} /> Save Changes
                </button>
              ) : (
                <div className="flex gap-2">
                  {step > 1 && (
                    <button
                      type="button"
                      onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                      className="px-4 py-2.5 rounded-xl border border-blue-200/75 dark:border-white/15 text-xs font-semibold flex items-center gap-1 active:scale-95 transition"
                    >
                      <ArrowLeft size={14} /> Back
                    </button>
                  )}
                  {step < 3 ? (
                    <button
                      type="button"
                      onClick={() => goToStep(step === 1 ? 2 : 3)}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.99] transition"
                    >
                      {step === 1 ? 'Next: Description' : note.trim() ? 'Next: Date & Time' : 'Skip to Date & Time'}
                      <ArrowRight size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={saveTask}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.99] transition"
                    >
                      <Plus size={16} /> Save Reminder
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Undo Delete Toast */}
      {undo &&
        createPortal(
          <div className="animate-toast-in fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] bg-slate-900 dark:bg-zinc-900 text-white border border-white/10 rounded-xl px-3.5 py-2 text-xs flex items-center gap-3 shadow-xl">
            <span className="truncate">{undo.label}</span>
            <button
              type="button"
              onClick={() => {
                undo.restore();
                setUndo(null);
              }}
              className="font-bold flex items-center gap-1 text-cyan-400 hover:text-cyan-300 shrink-0"
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setUndo(null)}
              className="text-slate-400 hover:text-white shrink-0"
            >
              <X size={14} />
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
