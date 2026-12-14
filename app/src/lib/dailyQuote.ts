import { todayISO } from './utils';

export interface DailyQuote {
  date: string;
  text: string;
  author: string;
  source: 'live' | 'fallback';
}

const LS_KEY = 'dailyKindQuote.v2';

const FALLBACK_QUOTES: Array<{ text: string; author: string }> = [
  {
    text: 'Being kind in a harsh world does not make you weak—it means your heart stayed strong enough not to turn cold.',
    author: 'Daily Reminder',
  },
  {
    text: 'The strongest souls often carry the softest hearts; feeling deeply is the price of genuinely caring.',
    author: 'Daily Reminder',
  },
  {
    text: 'Good people get hurt not because they are foolish, but because they refuse to stop caring and seeing the good in others.',
    author: 'Daily Reminder',
  },
  {
    text: 'It takes quiet courage to stay gentle after life has given you every reason to harden.',
    author: 'Daily Reminder',
  },
  {
    text: 'Your kindness was never wasted—even when unreturned, it proved who you are.',
    author: 'Daily Reminder',
  },
  {
    text: 'Being strong does not mean never getting hurt; it means staying kind even while you are still healing.',
    author: 'Daily Reminder',
  },
  {
    text: 'Do not apologize for caring deeply. The world is held together by people who still quietly give a damn.',
    author: 'Daily Reminder',
  },
  {
    text: 'You can protect your peace and still remain a good, caring person. Boundaries never erase your warmth.',
    author: 'Daily Reminder',
  },
  {
    text: 'Even when someone tests your patience or wounds your heart, never regret being the one who acted with grace.',
    author: 'Daily Reminder',
  },
  {
    text: 'Sometimes the people who help the most and smile the warmest carry quiet hurts nobody notices—be gentle with yourself today.',
    author: 'Daily Reminder',
  },
  {
    text: 'Never let temporary hurt convince you to lock away the goodness that makes you who you are.',
    author: 'Daily Reminder',
  },
  {
    text: 'A caring heart hurts harder, yet it is the same heart capable of deepest strength, empathy, and light.',
    author: 'Daily Reminder',
  },
  {
    text: 'You are allowed to feel tired, rest, and still be proud of every quiet kindness you gave today.',
    author: 'Daily Reminder',
  },
  {
    text: 'Strength is measured not by how much coldness you show, but by how much warmth you keep after being hurt.',
    author: 'Daily Reminder',
  },
];

function daySeed(dateISO: string): number {
  let hash = 0;
  for (let i = 0; i < dateISO.length; i++) {
    hash = (hash * 31 + dateISO.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function epochDay(dateISO: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  if (!y || !m || !d) return daySeed(dateISO);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function getFallbackDailyQuote(date = todayISO()): DailyQuote {
  const idx = (epochDay(date) * 5) % FALLBACK_QUOTES.length;
  const pick = FALLBACK_QUOTES[idx];
  return { date, text: pick.text, author: pick.author, source: 'fallback' };
}

export function getCachedDailyQuote(date = todayISO()): DailyQuote | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyQuote>;
    if (
      parsed &&
      parsed.date === date &&
      typeof parsed.text === 'string' &&
      parsed.text.trim().length > 0
    ) {
      return {
        date: parsed.date,
        text: parsed.text.trim(),
        author: typeof parsed.author === 'string' && parsed.author.trim() ? parsed.author.trim() : 'Daily Reminder',
        source: parsed.source === 'live' ? 'live' : 'fallback',
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function saveDailyQuote(q: DailyQuote) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(q));
  } catch {
    // Ignore storage write errors
  }
}

const AFFIRM_TERMS = [
  'kind', 'kindness', 'caring', 'care', 'gentle', 'gentleness',
  'compassion', 'compassionate', 'empathy', 'empathetic', 'goodness',
  'forgive', 'forgiveness', 'mercy', 'heal', 'healing', 'tender',
  'warmth', 'grace', 'patience', 'patient', 'helpful', 'kindly',
];

const RESILIENCE_TERMS = [
  'heart', 'strong', 'strength', 'courage', 'brave', 'soul',
  'good', 'hurt', 'hurts', 'pain', 'scars', 'tears', 'soft',
  'peace', 'hope', 'light', 'smile', 'love',
];

const REJECT_PATTERNS = [
  /\b(war|battle|enemy|enemies|weapon|kill|murder|death|die|hate|hatred|revenge|vengeance|destroy)\b/i,
  /\b(money|rich|wealth|wealthy|business|profit|politics|government|tax|taxes|power|fame)\b/i,
  /\b(trust no|trust nobody|never trust|everyone hurts|fake|liar|lie|lies|betray|betrayal|bitter)\b/i,
  /\b(stupid|fool|fools|foolish|idiot|selfish|greedy|coward|sin|hell|devil|no pain)\b/i,
];

function scoreThemeRelevance(text: string): number {
  const lower = ` ${text.toLowerCase()} `;
  for (const rx of REJECT_PATTERNS) {
    if (rx.test(lower)) return -999;
  }

  let affirmCount = 0;
  let score = 0;

  for (const w of AFFIRM_TERMS) {
    if (new RegExp(`\\b${w}\\b`).test(lower)) {
      affirmCount += 1;
      score += 4;
    }
  }
  if (affirmCount === 0) return -1;

  for (const w of RESILIENCE_TERMS) {
    if (new RegExp(`\\b${w}\\b`).test(lower)) score += 2;
  }
  return score;
}

function pickBestCandidate(
  candidates: Array<{ text: string; author: string }>,
  seed: number,
): { text: string; author: string } | null {
  const scored = candidates
    .map((c) => ({
      text: c.text.trim(),
      author: c.author.trim() || 'Unknown',
      score: scoreThemeRelevance(c.text),
    }))
    .filter((c) => c.text.length >= 28 && c.text.length <= 185 && c.score >= 6)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return null;
  const topPool = scored.slice(0, Math.min(4, scored.length));
  const chosen = topPool[seed % topPool.length];
  return { text: chosen.text, author: chosen.author };
}

async function fetchJsonWithTimeout(url: string, ms = 5000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveDailyQuote(date = todayISO()): Promise<DailyQuote | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const seed = daySeed(date);
  const skip = (seed * 73) % 1300;

  // 1. DummyJSON curated quotes (scan up to 2 pages so we only pick genuinely kind/good matches)
  for (const offset of [skip, (skip + 211) % 1300]) {
    try {
      const data = (await fetchJsonWithTimeout(
        `https://dummyjson.com/quotes?limit=100&skip=${offset}`,
      )) as { quotes?: Array<{ quote?: string; author?: string }> };
      const list = (data.quotes || [])
        .filter((q) => typeof q.quote === 'string')
        .map((q) => ({ text: q.quote as string, author: q.author || 'Unknown' }));
      const best = pickBestCandidate(list, seed);
      if (best) {
        const result: DailyQuote = { date, text: best.text, author: best.author, source: 'live' };
        saveDailyQuote(result);
        return result;
      }
    } catch {
      break;
    }
  }

  // 2. QuoteSlate tagged uplifting quotes
  try {
    const data = (await fetchJsonWithTimeout(
      'https://quoteslate.vercel.app/api/quotes/random?count=20&tags=wisdom,inspirational,life,happiness,love&maxLength=185',
    )) as Array<{ quote?: string; author?: string }> | { quote?: string; author?: string };
    const arr = Array.isArray(data) ? data : [data];
    const list = arr
      .filter((q) => typeof q?.quote === 'string')
      .map((q) => ({ text: q.quote as string, author: q.author || 'Unknown' }));
    const best = pickBestCandidate(list, seed);
    if (best) {
      const result: DailyQuote = { date, text: best.text, author: best.author, source: 'live' };
      saveDailyQuote(result);
      return result;
    }
  } catch {
    // Try next source
  }

  // 3. Quotable themed quotes
  try {
    const data = (await fetchJsonWithTimeout(
      'https://api.quotable.io/quotes/random?limit=8&tags=wisdom|love|inspirational|life&maxLength=180',
    )) as Array<{ content?: string; author?: string }>;
    if (Array.isArray(data)) {
      const list = data
        .filter((q) => typeof q?.content === 'string')
        .map((q) => ({ text: q.content as string, author: q.author || 'Unknown' }));
      const best = pickBestCandidate(list, seed);
      if (best) {
        const result: DailyQuote = { date, text: best.text, author: best.author, source: 'live' };
        saveDailyQuote(result);
        return result;
      }
    }
  } catch {
    // All live sources failed
  }

  return null;
}

export function ensureInitialDailyQuote(date = todayISO()): DailyQuote {
  const cached = getCachedDailyQuote(date);
  if (cached) return cached;
  const fallback = getFallbackDailyQuote(date);
  saveDailyQuote(fallback);
  return fallback;
}

export interface QuoteTheme {
  lightBg: string;
  darkBg: string;
  border: string;
  shadow: string;
  glow: string;
  bar: string;
  pillText: string;
  heart: string;
  author: string;
}

const QUOTE_THEMES: QuoteTheme[] = [
  {
    // 1. Velvet Plum & Rose Sunset
    lightBg: 'radial-gradient(circle at 12% 18%, rgba(251, 191, 36, 0.24) 0%, transparent 45%), radial-gradient(circle at 88% 82%, rgba(244, 114, 182, 0.28) 0%, transparent 48%), linear-gradient(135deg, #1e1b4b 0%, #3b1764 48%, #6b1d4f 100%)',
    darkBg: 'radial-gradient(circle at 15% 20%, rgba(251, 113, 133, 0.2) 0%, transparent 46%), radial-gradient(circle at 88% 85%, rgba(251, 191, 36, 0.16) 0%, transparent 48%), linear-gradient(135deg, #0d081d 0%, #240c2b 52%, #14081e 100%)',
    border: 'border-rose-300/35 dark:border-rose-400/25',
    shadow: 'shadow-[0_12px_28px_-8px_rgba(131,24,67,0.45)] dark:shadow-[0_14px_32px_-8px_rgba(244,63,94,0.22)]',
    glow: 'bg-amber-300/15',
    bar: 'from-amber-300 via-rose-400 to-fuchsia-300',
    pillText: 'text-amber-100',
    heart: 'fill-rose-400 text-rose-300',
    author: 'text-amber-200/90',
  },
  {
    // 2. Emerald Northern Lights
    lightBg: 'radial-gradient(circle at 14% 20%, rgba(52, 211, 153, 0.26) 0%, transparent 46%), radial-gradient(circle at 86% 80%, rgba(56, 189, 248, 0.26) 0%, transparent 48%), linear-gradient(135deg, #064e3b 0%, #0f4c5c 50%, #1e3a5f 100%)',
    darkBg: 'radial-gradient(circle at 16% 22%, rgba(16, 185, 129, 0.22) 0%, transparent 46%), radial-gradient(circle at 86% 84%, rgba(34, 211, 238, 0.18) 0%, transparent 48%), linear-gradient(135deg, #041b15 0%, #072026 52%, #081226 100%)',
    border: 'border-emerald-300/35 dark:border-emerald-400/25',
    shadow: 'shadow-[0_12px_28px_-8px_rgba(6,78,59,0.48)] dark:shadow-[0_14px_32px_-8px_rgba(16,185,129,0.24)]',
    glow: 'bg-emerald-300/15',
    bar: 'from-emerald-300 via-teal-300 to-cyan-300',
    pillText: 'text-emerald-100',
    heart: 'fill-emerald-400 text-emerald-200',
    author: 'text-teal-200/90',
  },
  {
    // 3. Midnight Sapphire & Cyan Aura
    lightBg: 'radial-gradient(circle at 18% 18%, rgba(34, 211, 238, 0.26) 0%, transparent 46%), radial-gradient(circle at 85% 84%, rgba(129, 140, 248, 0.28) 0%, transparent 48%), linear-gradient(135deg, #0c1e4a 0%, #162e6e 48%, #1e1b5e 100%)',
    darkBg: 'radial-gradient(circle at 14% 20%, rgba(56, 189, 248, 0.2) 0%, transparent 46%), radial-gradient(circle at 88% 82%, rgba(99, 102, 241, 0.22) 0%, transparent 48%), linear-gradient(135deg, #050b1d 0%, #091633 52%, #0c0a26 100%)',
    border: 'border-cyan-300/35 dark:border-cyan-400/25',
    shadow: 'shadow-[0_12px_28px_-8px_rgba(12,30,74,0.48)] dark:shadow-[0_14px_32px_-8px_rgba(34,211,238,0.22)]',
    glow: 'bg-cyan-300/15',
    bar: 'from-cyan-300 via-sky-300 to-indigo-300',
    pillText: 'text-cyan-100',
    heart: 'fill-cyan-400 text-cyan-200',
    author: 'text-sky-200/90',
  },
  {
    // 4. Warm Amber & Crimson Dusk
    lightBg: 'radial-gradient(circle at 15% 15%, rgba(253, 186, 116, 0.28) 0%, transparent 46%), radial-gradient(circle at 86% 85%, rgba(251, 113, 133, 0.26) 0%, transparent 48%), linear-gradient(135deg, #431407 0%, #7c2d12 46%, #7f1d1d 100%)',
    darkBg: 'radial-gradient(circle at 16% 18%, rgba(251, 146, 60, 0.2) 0%, transparent 46%), radial-gradient(circle at 86% 84%, rgba(244, 63, 94, 0.18) 0%, transparent 48%), linear-gradient(135deg, #1b0b04 0%, #2b1008 52%, #24080e 100%)',
    border: 'border-amber-300/35 dark:border-amber-400/25',
    shadow: 'shadow-[0_12px_28px_-8px_rgba(124,45,18,0.46)] dark:shadow-[0_14px_32px_-8px_rgba(251,146,60,0.22)]',
    glow: 'bg-orange-300/15',
    bar: 'from-amber-200 via-orange-400 to-rose-400',
    pillText: 'text-amber-100',
    heart: 'fill-amber-400 text-amber-200',
    author: 'text-orange-200/90',
  },
  {
    // 5. Cosmic Violet & Starlight Teal
    lightBg: 'radial-gradient(circle at 15% 22%, rgba(192, 132, 252, 0.28) 0%, transparent 46%), radial-gradient(circle at 85% 80%, rgba(45, 212, 191, 0.24) 0%, transparent 48%), linear-gradient(135deg, #2e1065 0%, #3b0764 46%, #134e4a 100%)',
    darkBg: 'radial-gradient(circle at 16% 20%, rgba(168, 85, 247, 0.2) 0%, transparent 46%), radial-gradient(circle at 86% 82%, rgba(45, 212, 191, 0.18) 0%, transparent 48%), linear-gradient(135deg, #0d061f 0%, #1a0b2e 52%, #071e22 100%)',
    border: 'border-violet-300/35 dark:border-violet-400/25',
    shadow: 'shadow-[0_12px_28px_-8px_rgba(59,7,100,0.48)] dark:shadow-[0_14px_32px_-8px_rgba(168,85,247,0.22)]',
    glow: 'bg-violet-300/15',
    bar: 'from-violet-300 via-fuchsia-300 to-teal-300',
    pillText: 'text-violet-100',
    heart: 'fill-fuchsia-400 text-fuchsia-200',
    author: 'text-teal-200/90',
  },
  {
    // 6. Berry Magenta & Cobalt Glow
    lightBg: 'radial-gradient(circle at 12% 16%, rgba(244, 114, 182, 0.28) 0%, transparent 45%), radial-gradient(circle at 88% 82%, rgba(96, 165, 250, 0.26) 0%, transparent 48%), linear-gradient(135deg, #701a75 0%, #4c1d95 50%, #1d4ed8 100%)',
    darkBg: 'radial-gradient(circle at 14% 20%, rgba(232, 121, 249, 0.2) 0%, transparent 46%), radial-gradient(circle at 86% 82%, rgba(59, 130, 246, 0.2) 0%, transparent 48%), linear-gradient(135deg, #1d0622 0%, #170b2e 52%, #071530 100%)',
    border: 'border-pink-300/35 dark:border-fuchsia-400/25',
    shadow: 'shadow-[0_12px_28px_-8px_rgba(112,26,117,0.46)] dark:shadow-[0_14px_32px_-8px_rgba(232,121,249,0.2)]',
    glow: 'bg-pink-300/15',
    bar: 'from-pink-300 via-fuchsia-300 to-sky-300',
    pillText: 'text-pink-100',
    heart: 'fill-pink-400 text-pink-200',
    author: 'text-sky-200/90',
  },
  {
    // 7. Deep Forest & Golden Moss
    lightBg: 'radial-gradient(circle at 14% 18%, rgba(250, 204, 21, 0.22) 0%, transparent 45%), radial-gradient(circle at 86% 84%, rgba(74, 222, 128, 0.24) 0%, transparent 48%), linear-gradient(135deg, #14532d 0%, #065f46 50%, #1e3a3a 100%)',
    darkBg: 'radial-gradient(circle at 16% 20%, rgba(250, 204, 21, 0.16) 0%, transparent 45%), radial-gradient(circle at 86% 84%, rgba(52, 211, 153, 0.2) 0%, transparent 48%), linear-gradient(135deg, #06180d 0%, #051f18 52%, #0a1919 100%)',
    border: 'border-lime-300/30 dark:border-emerald-400/25',
    shadow: 'shadow-[0_12px_28px_-8px_rgba(20,83,45,0.46)] dark:shadow-[0_14px_32px_-8px_rgba(52,211,153,0.2)]',
    glow: 'bg-lime-300/15',
    bar: 'from-amber-200 via-lime-300 to-emerald-300',
    pillText: 'text-lime-100',
    heart: 'fill-lime-400 text-lime-200',
    author: 'text-amber-200/90',
  },
  {
    // 8. Slate Marine & Rosegold Mist
    lightBg: 'radial-gradient(circle at 14% 18%, rgba(253, 164, 175, 0.25) 0%, transparent 46%), radial-gradient(circle at 88% 82%, rgba(103, 232, 249, 0.24) 0%, transparent 48%), linear-gradient(135deg, #0f172a 0%, #1e293b 45%, #4a1942 100%)',
    darkBg: 'radial-gradient(circle at 14% 20%, rgba(251, 113, 133, 0.18) 0%, transparent 46%), radial-gradient(circle at 86% 84%, rgba(56, 189, 248, 0.18) 0%, transparent 48%), linear-gradient(135deg, #060a14 0%, #0d1424 52%, #1d0a1a 100%)',
    border: 'border-rose-200/35 dark:border-sky-400/25',
    shadow: 'shadow-[0_12px_28px_-8px_rgba(15,23,42,0.48)] dark:shadow-[0_14px_32px_-8px_rgba(251,113,133,0.2)]',
    glow: 'bg-rose-300/15',
    bar: 'from-rose-300 via-amber-200 to-cyan-300',
    pillText: 'text-rose-100',
    heart: 'fill-rose-400 text-rose-200',
    author: 'text-cyan-200/90',
  },
];

export function getDailyQuoteTheme(date = todayISO()): QuoteTheme {
  // Coprime step (gcd(5, 8) = 1) guarantees a distinct gradient every single day without repeats
  const idx = (epochDay(date) * 5 + 3) % QUOTE_THEMES.length;
  return QUOTE_THEMES[idx];
}
