import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export type MobileLockSupport = {
  available: boolean;
  hasBiometric: boolean;
  hasDeviceLock: boolean;
  mode: string;
};

export type LaunchLockState = {
  lockEnabled: boolean;
  unlocked: boolean;
  promptActive: boolean;
  launchFlow?: boolean;
  recentlyUnlocked?: boolean;
};

export type LockStateEvent = {
  unlocked: boolean;
  cancelled?: boolean;
  promptActive?: boolean;
  error?: string;
};

interface MobileLockPluginInterface {
  isAvailable(): Promise<MobileLockSupport>;
  setLockConfig(options: { enabled: boolean }): Promise<void>;
  getLaunchLockState(): Promise<LaunchLockState>;
  authenticate(options?: {
    title?: string;
    subtitle?: string;
    description?: string;
  }): Promise<{ unlocked: boolean }>;
  addListener(
    eventName: 'lockStateChanged',
    listenerFunc: (event: LockStateEvent) => void
  ): Promise<PluginListenerHandle>;
}

const MobileLock = registerPlugin<MobileLockPluginInterface>('MobileLock');

export const NOTIF_CHANNEL_ID = 'expense_alerts';
export const DAILY_CHECKIN_NOTIF_ID = 300001;
export const MAX_DAILY_CHECKIN_SLOTS = 20;
const TODO_NOTIF_BASE_ID = 400000;
const LS_NOTIF_ASKED = 'bet-notif-asked-v1';

let suppressAutoLockUntil = 0;

export function suppressAutoLock(ms = 6000): void {
  suppressAutoLockUntil = Math.max(suppressAutoLockUntil, Date.now() + ms);
}

export function isNativeMobile(): boolean {
  return Capacitor.isNativePlatform();
}

export async function hideNativeSplash(): Promise<void> {
  if (!isNativeMobile()) return;
  try {
    await SplashScreen.hide();
  } catch {
    // ignore if already hidden
  }
}

export async function syncStatusBarTheme(dark: boolean): Promise<void> {
  if (!isNativeMobile()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: dark ? '#050a18' : '#f4f7ff' });
  } catch {
    // ignore on platforms without StatusBar control
  }
}

export function subscribeAndroidBackButton(onBack: () => boolean): () => void {
  if (!isNativeMobile()) return () => {};
  const handlePromise = CapApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onBack();
    if (!handled && !canGoBack) {
      CapApp.exitApp();
    }
  });
  return () => {
    handlePromise.then((h) => h.remove()).catch(() => {});
  };
}

export function subscribeAppBackgroundLock(onShouldLock: () => void, delayMs = 2500): () => void {
  if (!isNativeMobile()) return () => {};
  let backgroundAt = 0;
  const handlePromise = CapApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) {
      if (Date.now() < suppressAutoLockUntil) return;
      backgroundAt = Date.now();
    } else if (backgroundAt > 0) {
      const elapsed = Date.now() - backgroundAt;
      backgroundAt = 0;
      if (elapsed >= delayMs && Date.now() >= suppressAutoLockUntil) {
        void getLaunchLockState().then((st) => {
          if (st.promptActive || st.recentlyUnlocked) return;
          if (Date.now() < suppressAutoLockUntil) return;
          onShouldLock();
        });
      }
    }
  });
  return () => {
    handlePromise.then((h) => h.remove()).catch(() => {});
  };
}

export async function checkMobileLockSupport(): Promise<MobileLockSupport> {
  if (!isNativeMobile()) {
    return { available: false, hasBiometric: false, hasDeviceLock: false, mode: 'web' };
  }
  try {
    return await MobileLock.isAvailable();
  } catch {
    return { available: false, hasBiometric: false, hasDeviceLock: false, mode: 'error' };
  }
}

export async function syncMobileLockConfig(enabled: boolean): Promise<void> {
  if (!isNativeMobile()) return;
  try {
    await MobileLock.setLockConfig({ enabled });
  } catch {
    // ignore if unavailable
  }
}

export async function getLaunchLockState(): Promise<LaunchLockState> {
  if (!isNativeMobile()) {
    return { lockEnabled: false, unlocked: true, promptActive: false };
  }
  try {
    return await MobileLock.getLaunchLockState();
  } catch {
    return { lockEnabled: false, unlocked: true, promptActive: false };
  }
}

export function subscribeMobileLockState(onChange: (ev: LockStateEvent) => void): () => void {
  if (!isNativeMobile()) return () => {};
  const handlePromise = MobileLock.addListener('lockStateChanged', onChange);
  return () => {
    handlePromise.then((h) => h.remove()).catch(() => {});
  };
}

export async function authenticateWithMobileLock(
  title = 'Unlock Expense Tracker',
  subtitle = 'Use your fingerprint, face, or mobile screen lock'
): Promise<{ unlocked: boolean; cancelled?: boolean; inProgress?: boolean; error?: string }> {
  if (!isNativeMobile()) {
    return { unlocked: true };
  }
  suppressAutoLock(15000);
  try {
    const res = await MobileLock.authenticate({
      title,
      subtitle,
      description: 'Verify identity to access your finances',
    });
    suppressAutoLock(2500);
    return { unlocked: Boolean(res?.unlocked) };
  } catch (err) {
    suppressAutoLock(2500);
    const msg = err instanceof Error ? err.message : String(err || 'Authentication cancelled');
    const inProgress = msg.toLowerCase().includes('already in progress');
    const cancelled = msg.toLowerCase().includes('cancel');
    return { unlocked: false, cancelled, inProgress, error: msg };
  }
}

export type AppNotifPermission = NotificationPermission | 'unsupported';

let channelInitPromise: Promise<void> | null = null;

export function initNotificationChannel(): Promise<void> {
  if (!isNativeMobile()) return Promise.resolve();
  if (!channelInitPromise) {
    channelInitPromise = (async () => {
      try {
        await LocalNotifications.createChannel({
          id: NOTIF_CHANNEL_ID,
          name: 'Expense & Reminder Alerts',
          description: 'Smart expense reminders, budget alerts, and task alerts',
          importance: 5,
          visibility: 1,
          lights: true,
          lightColor: '#2563EB',
          vibration: true,
        });
        await LocalNotifications.registerActionTypes({
          types: [
            {
              id: 'EXPENSE_ALERT',
              actions: [
                { id: 'open', title: 'Open Tracker' },
                { id: 'dismiss', title: 'Dismiss', destructive: true },
              ],
            },
          ],
        });
      } catch {
        // ignore if unsupported
      }
    })();
  }
  return channelInitPromise;
}

export async function getAppNotifPermission(): Promise<AppNotifPermission> {
  if (isNativeMobile()) {
    try {
      const { display } = await LocalNotifications.checkPermissions();
      if (display === 'granted') return 'granted';
      if (display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

export async function requestAppNotifPermission(): Promise<AppNotifPermission> {
  suppressAutoLock(10000);
  if (isNativeMobile()) {
    try {
      await initNotificationChannel();
      const { display } = await LocalNotifications.requestPermissions();
      const mapped: AppNotifPermission =
        display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'default';
      window.dispatchEvent(new Event('notif-permission-updated'));
      return mapped;
    } catch {
      return 'unsupported';
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  try {
    const res = await Notification.requestPermission();
    window.dispatchEvent(new Event('notif-permission-updated'));
    return res;
  } catch {
    return Notification.permission;
  }
}

export type RichNotifOptions = {
  id?: number;
  summaryText?: string;
  largeBody?: string;
  inboxList?: string[];
  scheduleAt?: Date;
};

export type ExactAlarmStatus = 'granted' | 'denied' | 'prompt' | 'unsupported';

export function parseDailyTime(raw: string): {
  hour: number;
  minute: number;
  normalized: string;
  label12h: string;
} {
  const match = /^(\d{1,2}):(\d{2})$/.exec((raw || '').trim());
  let hour = 20;
  let minute = 30;
  if (match) {
    const h = Number(match[1]);
    const min = Number(match[2]);
    if (Number.isInteger(h) && Number.isInteger(min) && h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      hour = h;
      minute = min;
    }
  }
  const normalized = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const label12h = `${h12}:${String(minute).padStart(2, '0')} ${period}`;
  return { hour, minute, normalized, label12h };
}

export async function checkExactAlarmSetting(): Promise<ExactAlarmStatus> {
  if (!isNativeMobile()) return 'unsupported';
  try {
    const res = await LocalNotifications.checkExactNotificationSetting();
    const s = res?.exact_alarm;
    if (s === 'granted') return 'granted';
    if (s === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unsupported';
  }
}

export async function openExactAlarmSettings(): Promise<ExactAlarmStatus> {
  if (!isNativeMobile()) return 'unsupported';
  suppressAutoLock(15000);
  try {
    const res = await LocalNotifications.changeExactNotificationSetting();
    const s = res?.exact_alarm;
    if (s === 'granted') return 'granted';
    if (s === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unsupported';
  }
}

export async function fireAppNotification(
  title: string,
  body: string,
  options: RichNotifOptions = {}
): Promise<void> {
  if (isNativeMobile()) {
    try {
      await initNotificationChannel();
      const { display } = await LocalNotifications.checkPermissions();
      if (display !== 'granted') return;
      const notif: LocalNotificationSchema = {
        id: options.id ?? (Date.now() % 1800000000) + 10,
        title,
        body,
        largeBody: options.largeBody ?? body,
        summaryText: options.summaryText ?? 'Expense Tracker',
        inboxList: options.inboxList,
        channelId: NOTIF_CHANNEL_ID,
        smallIcon: 'ic_stat_expense',
        largeIcon: 'ic_notif_logo',
        iconColor: '#2563EB',
        actionTypeId: 'EXPENSE_ALERT',
        autoCancel: true,
        // Omit schedule for instant notifications so Android posts immediately via NotificationManager.notify
        ...(options.scheduleAt ? { schedule: { at: options.scheduleAt, allowWhileIdle: true } } : {}),
      };
      await LocalNotifications.schedule({ notifications: [notif] });
      return;
    } catch {
      // ignore if blocked
    }
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body: options.largeBody ?? body,
          icon: './icons/icon-192.png',
          badge: './icons/icon-96.png',
          tag: `et-${title}`,
        });
        return;
      }
    }
    new Notification(title, { body: options.largeBody ?? body, icon: './icons/icon-192.png' });
  } catch {
    // ignore if blocked
  }
}

export async function ensureFirstOpenNotificationPrompt(): Promise<void> {
  try {
    if (localStorage.getItem(LS_NOTIF_ASKED) === '1') return;
    localStorage.setItem(LS_NOTIF_ASKED, '1');
    const current = await getAppNotifPermission();
    if (current === 'granted') return;
    if (current === 'unsupported') return;
    const result = await requestAppNotifPermission();
    if (result === 'granted') {
      await fireAppNotification(
        'Expense Tracker Alerts Ready ✨',
        'Smart reminders, budget warnings & spend summaries are active.',
        {
          id: 300000,
          summaryText: 'Smart Finance Alerts',
          inboxList: [
            '• Timely task & bill due reminders',
            '• Instant budget threshold alerts',
            '• Clean monthly spend & wallet recaps',
          ],
        }
      );
    }
  } catch {
    // ignore storage/permission blocks
  }
}

function hashId(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return TODO_NOTIF_BASE_ID + (Math.abs(h) % 90000);
}

export async function syncScheduledTodoNotifications(
  items: Array<{ id: string; title: string; note?: string; date: string; time: string; done: boolean }>
): Promise<void> {
  if (!isNativeMobile()) return;
  try {
    await initNotificationChannel();
    const { display } = await LocalNotifications.checkPermissions();
    if (display !== 'granted') return;

    const pending = await LocalNotifications.getPending();
    const existingTodoIds = pending.notifications
      .filter((n) => n.id >= TODO_NOTIF_BASE_ID && n.id < TODO_NOTIF_BASE_ID + 100000)
      .map((n) => ({ id: n.id }));
    if (existingTodoIds.length > 0) {
      await LocalNotifications.cancel({ notifications: existingTodoIds });
    }

    const nowMs = Date.now();
    const futureTasks: LocalNotificationSchema[] = [];
    for (const item of items) {
      if (item.done) continue;
      const dt = new Date(`${item.date}T${item.time || '09:00'}:00`);
      if (Number.isNaN(dt.getTime()) || dt.getTime() <= nowMs + 5000) continue;
      futureTasks.push({
        id: hashId(item.id),
        title: `⏰ Reminder: ${item.title}`,
        body: item.note?.trim() || `Scheduled for ${item.date} at ${item.time || '09:00'}`,
        largeBody: `${item.title}${item.note?.trim() ? `\n📝 ${item.note.trim()}` : ''}\n🕒 Scheduled ${item.date} · ${item.time || '09:00'}`,
        summaryText: 'Task Reminder',
        channelId: NOTIF_CHANNEL_ID,
        smallIcon: 'ic_stat_expense',
        largeIcon: 'ic_notif_logo',
        iconColor: '#2563EB',
        actionTypeId: 'EXPENSE_ALERT',
        autoCancel: true,
        schedule: { at: dt, allowWhileIdle: true },
      });
      if (futureTasks.length >= 25) break;
    }

    if (futureTasks.length > 0) {
      await LocalNotifications.schedule({ notifications: futureTasks });
    }
  } catch {
    // ignore scheduling issues silently
  }
}

export function normalizeDailyTimesList(times: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of times) {
    if (!/^\d{1,2}:\d{2}$/.test((t || '').trim())) continue;
    const { normalized } = parseDailyTime(t);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
      if (out.length >= MAX_DAILY_CHECKIN_SLOTS) break;
    }
  }
  return out.length > 0 ? out : ['20:30'];
}

export async function scheduleDailyCheckInNotifications(
  enabled: boolean,
  times: string[]
): Promise<boolean> {
  if (!isNativeMobile()) return false;
  try {
    await initNotificationChannel();
    const cancelList = Array.from({ length: MAX_DAILY_CHECKIN_SLOTS }, (_, idx) => ({
      id: DAILY_CHECKIN_NOTIF_ID + idx,
    }));
    await LocalNotifications.cancel({ notifications: cancelList });
    if (!enabled) return true;
    const { display } = await LocalNotifications.checkPermissions();
    if (display !== 'granted') return false;

    const cleanTimes = normalizeDailyTimesList(times);
    const notifications: LocalNotificationSchema[] = cleanTimes.map((rawTime, idx) => {
      const { hour, minute, label12h } = parseDailyTime(rawTime);
      return {
        id: DAILY_CHECKIN_NOTIF_ID + idx,
        title: 'Daily Expense Check-In 💳',
        body: "Log today's bus fares and wallet expenses to stay on budget.",
        largeBody:
          "Take 10 seconds to record today's trips, food, or savings in Expense Tracker.",
        summaryText: `Daily Check-In · ${label12h}`,
        channelId: NOTIF_CHANNEL_ID,
        smallIcon: 'ic_stat_expense',
        largeIcon: 'ic_notif_logo',
        iconColor: '#2563EB',
        actionTypeId: 'EXPENSE_ALERT',
        autoCancel: true,
        schedule: {
          on: { hour, minute },
          repeats: true,
          allowWhileIdle: true,
        },
      };
    });

    await LocalNotifications.schedule({ notifications });
    return true;
  } catch {
    return false;
  }
}

export async function scheduleDailyCheckInNotification(
  enabled: boolean,
  timeHHMM = '20:30'
): Promise<boolean> {
  return scheduleDailyCheckInNotifications(enabled, [timeHHMM]);
}

export async function nativeExportOrDownload(
  filename: string,
  content: string,
  mimeType = 'text/csv;charset=utf-8;'
): Promise<boolean> {
  if (isNativeMobile()) {
    suppressAutoLock(15000);
    try {
      const saved = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: filename,
        text: `${filename} exported from Expense Tracker`,
        url: saved.uri,
        dialogTitle: `Save or share ${filename}`,
      });
      suppressAutoLock(2500);
      return true;
    } catch {
      suppressAutoLock(2500);
      // fall back to blob download if share cancelled
    }
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}
