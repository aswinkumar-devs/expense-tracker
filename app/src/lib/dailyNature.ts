import { todayISO } from './utils';

export type NatureCategoryId =
  | 'mountains'
  | 'animals'
  | 'sun'
  | 'moon'
  | 'forest'
  | 'birds'
  | 'ocean'
  | 'aurora';

export interface NatureCategory {
  id: NatureCategoryId;
  label: string;
  caption: string;
  queries: string[];
}

export interface DailyNatureScene {
  date: string;
  categoryId: NatureCategoryId;
  label: string;
  caption: string;
  imageUrl?: string;
  credit?: string;
  source: 'live' | 'fallback';
}

const LS_KEY = 'dailyNatureScene.v1';

export const NATURE_CATEGORIES: NatureCategory[] = [
  {
    id: 'mountains',
    label: 'Mountain Peaks',
    caption: 'Quiet peaks rising above morning mist',
    queries: ['mountain sunrise peaks landscape', 'alpine mountain reflection lake'],
  },
  {
    id: 'animals',
    label: 'Wild Heart',
    caption: 'Gentle creatures moving softly through the wild',
    queries: ['wild red deer forest morning', 'wild fox wildlife nature'],
  },
  {
    id: 'sun',
    label: 'Golden Sun',
    caption: 'Warm golden sunlight spilling across the horizon',
    queries: ['golden sunrise rays nature landscape', 'sunset warm sky clouds hills'],
  },
  {
    id: 'moon',
    label: 'Moonlight',
    caption: 'Calm silver moonlight watching over a still night',
    queries: ['full moon night sky mountains', 'moonrise stars calm night'],
  },
  {
    id: 'forest',
    label: 'Forest & Falls',
    caption: 'Sunbeams drifting through ancient green woods',
    queries: ['sunlight forest mist trees', 'waterfall green forest nature'],
  },
  {
    id: 'birds',
    label: 'Soaring Skies',
    caption: 'Free wings gliding into endless golden skies',
    queries: ['eagle soaring mountains nature', 'birds flying sunset sky'],
  },
  {
    id: 'ocean',
    label: 'Ocean Calm',
    caption: 'Endless waves breathing gently with the tide',
    queries: ['ocean sunset waves golden sky', 'calm sea twilight horizon'],
  },
  {
    id: 'aurora',
    label: 'Aurora & Stars',
    caption: 'Starlight and dancing northern skies above snow peaks',
    queries: ['aurora borealis night mountains', 'milky way starry sky mountains'],
  },
];

function hashDate(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 33 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

function epochDay(dateISO: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  if (!y || !m || !d) return hashDate(dateISO);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function getNatureCategoryForDate(date = todayISO()): NatureCategory {
  // Coprime step (gcd(3, 8) = 1) guarantees a different nature theme every consecutive day
  const idx = (epochDay(date) * 3) % NATURE_CATEGORIES.length;
  return NATURE_CATEGORIES[idx];
}

export function getCachedDailyNature(date = todayISO()): DailyNatureScene | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyNatureScene>;
    if (parsed && parsed.date === date && parsed.categoryId && parsed.label) {
      return {
        date: parsed.date,
        categoryId: parsed.categoryId,
        label: parsed.label,
        caption: parsed.caption || '',
        imageUrl: typeof parsed.imageUrl === 'string' ? parsed.imageUrl : undefined,
        credit: typeof parsed.credit === 'string' ? parsed.credit : undefined,
        source: parsed.source === 'live' && parsed.imageUrl ? 'live' : 'fallback',
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function saveDailyNature(scene: DailyNatureScene) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(scene));
  } catch {
    // Ignore storage write errors
  }
}

export function ensureInitialDailyNature(date = todayISO()): DailyNatureScene {
  const cached = getCachedDailyNature(date);
  if (cached) return cached;
  const cat = getNatureCategoryForDate(date);
  const fallback: DailyNatureScene = {
    date,
    categoryId: cat.id,
    label: cat.label,
    caption: cat.caption,
    source: 'fallback',
  };
  saveDailyNature(fallback);
  return fallback;
}

const EXCLUDE_TITLE_RX =
  /\b(map|diagram|chart|logo|flag|stamp|coin|statue|painting|museum|fossil|specimen|herbarium|car|aircraft|train|portrait|drawing|sketch|illustration|poster|building|church|cathedral|mosque|temple|monument)\b/i;

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

interface CommonsPage {
  title?: string;
  imageinfo?: Array<{
    thumburl?: string;
    url?: string;
    width?: number;
    height?: number;
    mime?: string;
    extmetadata?: {
      ObjectName?: { value?: string };
      ImageDescription?: { value?: string };
      Artist?: { value?: string };
    };
  }>;
}

async function queryCommons(searchQuery: string, seed: number): Promise<{ url: string; caption: string; credit: string } | null> {
  const endpoint =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=20` +
    `&gsrsearch=${encodeURIComponent(searchQuery)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=960&format=json&origin=*`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5500);
  try {
    const res = await fetch(endpoint, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { query?: { pages?: Record<string, CommonsPage> } };
    const pages = Object.values(data.query?.pages || {});

    const valid = pages.filter((p) => {
      const info = p.imageinfo?.[0];
      if (!info) return false;
      if (!info.thumburl || !info.thumburl.startsWith('https://')) return false;
      if (!info.mime || !['image/jpeg', 'image/webp', 'image/png'].includes(info.mime)) return false;
      const w = info.width || 0;
      const h = info.height || 0;
      if (w < 800 || h < 450) return false;
      const ratio = w / h;
      if (ratio < 1.15 || ratio > 2.4) return false;
      const title = p.title || '';
      const desc = stripHtml(info.extmetadata?.ImageDescription?.value || '');
      if (EXCLUDE_TITLE_RX.test(title) || EXCLUDE_TITLE_RX.test(desc)) return false;
      return true;
    });

    if (valid.length === 0) return null;
    const picked = valid[seed % valid.length];
    const info = picked.imageinfo![0];
    const rawName = stripHtml(info.extmetadata?.ObjectName?.value || '');
    const cleanTitle = (picked.title || '')
      .replace(/^File:/i, '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    const caption = (rawName || cleanTitle).slice(0, 72);
    const artist = stripHtml(info.extmetadata?.Artist?.value || '').slice(0, 36);

    return {
      url: info.thumburl!,
      caption,
      credit: artist || 'Wikimedia Commons',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveDailyNature(date = todayISO()): Promise<DailyNatureScene | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const cat = getNatureCategoryForDate(date);
  const seed = hashDate(`${date}-pick`);
  const primaryQuery = cat.queries[seed % cat.queries.length];

  // Prefer reviewed Wikimedia Commons Quality images first, then fall back to general Commons photo search
  const hit =
    (await queryCommons(`incategory:"Quality_images" ${primaryQuery}`, seed)) ||
    (await queryCommons(primaryQuery, seed));

  if (!hit) return null;

  const scene: DailyNatureScene = {
    date,
    categoryId: cat.id,
    label: cat.label,
    caption: hit.caption || cat.caption,
    imageUrl: hit.url,
    credit: hit.credit,
    source: 'live',
  };
  saveDailyNature(scene);
  return scene;
}
