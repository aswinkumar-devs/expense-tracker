import { useEffect, useState } from 'react';
import { Bird, Moon, Mountain, PawPrint, Sparkles, Sun, Trees, Waves } from 'lucide-react';
import {
  type DailyNatureScene,
  type NatureCategoryId,
  ensureInitialDailyNature,
  fetchLiveDailyNature,
} from '../lib/dailyNature';
import { todayISO } from '../lib/utils';

function CategoryIcon({ id }: { id: NatureCategoryId }) {
  switch (id) {
    case 'mountains':
      return <Mountain size={11} className="text-sky-200" />;
    case 'animals':
      return <PawPrint size={11} className="text-amber-200" />;
    case 'sun':
      return <Sun size={11} className="text-amber-300" />;
    case 'moon':
      return <Moon size={11} className="text-indigo-200" />;
    case 'forest':
      return <Trees size={11} className="text-emerald-200" />;
    case 'birds':
      return <Bird size={11} className="text-amber-200" />;
    case 'ocean':
      return <Waves size={11} className="text-cyan-200" />;
    case 'aurora':
      return <Sparkles size={11} className="text-teal-200" />;
  }
}

function ScenicArtwork({ id }: { id: NatureCategoryId }) {
  const sky =
    id === 'moon' || id === 'aurora'
      ? ['#090d24', '#162147', '#0f3644']
      : id === 'sun' || id === 'birds'
        ? ['#7c2d12', '#c2410c', '#f59e0b']
        : id === 'ocean'
          ? ['#0c4a6e', '#0284c7', '#fb923c']
          : id === 'forest'
            ? ['#064e3b', '#047857', '#34d399']
            : id === 'animals'
              ? ['#1e293b', '#365314', '#a16207']
              : ['#0f172a', '#1d4ed8', '#38bdf8'];

  const showStars = id === 'moon' || id === 'aurora';
  const showMoon = id === 'moon';
  const showAurora = id === 'aurora';
  const showSun = id === 'sun' || id === 'birds' || id === 'ocean' || id === 'mountains';

  return (
    <svg
      viewBox="0 0 400 170"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
    >
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={sky[0]} />
          <stop offset="55%" stopColor={sky[1]} />
          <stop offset="100%" stopColor={sky[2]} />
        </linearGradient>
        <radialGradient id={`orb-${id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={showMoon ? '#fef9c3' : '#fde68a'} stopOpacity="0.95" />
          <stop offset="45%" stopColor={showMoon ? '#e0e7ff' : '#fb923c'} stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`aurora-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.65" />
          <stop offset="50%" stopColor="#34d399" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.55" />
        </linearGradient>
      </defs>

      <rect width="400" height="170" fill={`url(#sky-${id})`} />

      {showStars &&
        [
          [36, 22, 1.3],
          [78, 40, 0.9],
          [128, 18, 1.5],
          [184, 34, 1],
          [242, 20, 1.4],
          [295, 42, 0.9],
          [352, 24, 1.5],
          [62, 64, 1],
          [320, 62, 1.1],
        ].map(([cx, cy, r], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill="#fff" opacity="0.82" />
        ))}

      {showAurora && (
        <path
          d="M-10,72 Q70,22 160,55 T320,38 T420,62 L420,96 Q310,66 210,88 T-10,95 Z"
          fill={`url(#aurora-${id})`}
        />
      )}

      {(showSun || showMoon) && (
        <g>
          <circle
            cx={showMoon ? 305 : id === 'ocean' ? 200 : 285}
            cy={id === 'sun' ? 76 : 50}
            r={showMoon ? 44 : 58}
            fill={`url(#orb-${id})`}
          />
          <circle
            cx={showMoon ? 305 : id === 'ocean' ? 200 : 285}
            cy={id === 'sun' ? 76 : 50}
            r={showMoon ? 16 : 19}
            fill={showMoon ? '#fefce8' : '#fef3c7'}
            opacity="0.95"
          />
        </g>
      )}

      {/* Distant mountain ridge */}
      <path
        d="M0,126 L58,82 L112,110 L176,66 L244,108 L306,74 L366,102 L400,86 L400,170 L0,170 Z"
        fill="rgba(15,23,42,0.38)"
      />

      {/* Midground hills or ocean horizon */}
      {id === 'ocean' ? (
        <g>
          <rect x="0" y="108" width="400" height="62" fill="rgba(7,89,133,0.72)" />
          <path d="M0,122 Q50,114 100,122 T200,122 T300,122 T400,122" stroke="rgba(255,255,255,0.38)" strokeWidth="1.5" fill="none" />
          <path d="M20,138 Q75,131 130,138 T240,138 T350,138" stroke="rgba(253,186,116,0.45)" strokeWidth="1.5" fill="none" />
        </g>
      ) : (
        <path
          d="M0,142 L48,108 L108,132 L185,96 L262,130 L336,100 L400,124 L400,170 L0,170 Z"
          fill="rgba(15,23,42,0.62)"
        />
      )}

      {/* Birds silhouette */}
      {(id === 'birds' || id === 'sun' || id === 'ocean' || id === 'mountains') && (
        <g stroke="#fff" strokeWidth="1.7" strokeLinecap="round" fill="none" opacity="0.78">
          <path d="M112,48 Q119,42 124,48 Q129,42 136,48" />
          <path d="M142,38 Q147,33 151,38 Q155,33 160,38" />
          <path d="M88,58 Q92,54 96,58 Q100,54 104,58" />
        </g>
      )}

      {/* Wildlife / Trees foreground */}
      {(id === 'animals' || id === 'forest' || id === 'aurora') && (
        <g fill="rgba(5,10,18,0.88)">
          {/* Pines */}
          <polygon points="34,168 46,118 58,168" />
          <polygon points="56,168 70,108 84,168" />
          <polygon points="338,168 352,114 366,168" />
          <polygon points="362,168 376,124 390,168" />
        </g>
      )}

      {id === 'animals' && (
        /* Gentle stag silhouette on ridge */
        <g transform="translate(212,92)" fill="rgba(5,10,18,0.92)">
          <ellipse cx="14" cy="22" rx="11" ry="6" />
          <rect x="6" y="25" width="2.4" height="14" rx="1" />
          <rect x="11" y="25" width="2.2" height="14" rx="1" />
          <rect x="18" y="25" width="2.2" height="14" rx="1" />
          <rect x="21" y="24" width="2.4" height="15" rx="1" />
          <path d="M21,18 L27,8 L32,8 L30,12 L25,21 Z" />
          <path d="M27,8 L25,2 M27,5 L23,4 M29,8 L31,1 M29,5 L33,4" stroke="rgba(5,10,18,0.92)" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

export function DailyNatureBanner({ compact = false }: { compact?: boolean }) {
  const [scene, setScene] = useState<DailyNatureScene>(() => ensureInitialDailyNature());
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const syncToday = () => {
      const today = todayISO();
      const current = ensureInitialDailyNature(today);
      if (active) setScene(current);
      if (current.source === 'live' && current.imageUrl) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      fetchLiveDailyNature(today).then((live) => {
        if (active && live) {
          setImgFailed(false);
          setImgLoaded(false);
          setScene(live);
        }
      });
    };
    syncToday();
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncToday();
    };
    window.addEventListener('online', syncToday);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.removeEventListener('online', syncToday);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const showPhoto = Boolean(scene.imageUrl && !imgFailed);

  return (
    <figure className={`relative ${compact ? 'flex-1 min-h-[120px] max-h-[480px]' : 'h-40'} w-full overflow-hidden rounded-2xl border border-blue-200/75 shadow-[0_10px_26px_-8px_rgba(15,23,42,0.24)] dark:border-blue-400/20 dark:shadow-[0_12px_30px_-8px_rgba(56,189,248,0.18)]`}>
      <ScenicArtwork id={scene.categoryId} />

      {showPhoto && (
        <img
          src={scene.imageUrl}
          alt={scene.caption || scene.label}
          loading="lazy"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/30"
      />

      <div className={`relative z-10 flex h-full flex-col justify-between ${compact ? 'p-2.5' : 'p-3'}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 backdrop-blur-md border border-white/20 px-2.5 py-0.5 text-[10px] font-semibold text-white">
            <CategoryIcon id={scene.categoryId} />
            {scene.label}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 backdrop-blur-md px-2 py-0.5 text-[9px] font-medium text-white/85">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                scene.source === 'live' && imgLoaded
                  ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                  : 'bg-sky-300'
              }`}
            />
            {scene.source === 'live' && imgLoaded ? 'Nature · Live' : 'Daily Nature'}
          </span>
        </div>

        <figcaption className="flex items-end justify-between gap-2">
          <p className="text-[11px] font-medium leading-snug text-white/95 line-clamp-2 drop-shadow-sm">
            {scene.caption}
          </p>
          {scene.credit && imgLoaded && !imgFailed && (
            <span className="shrink-0 text-[9px] text-white/70 max-w-[110px] truncate">
              {scene.credit}
            </span>
          )}
        </figcaption>
      </div>
    </figure>
  );
}
