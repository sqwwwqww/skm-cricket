import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { getInitials } from '../../lib/cricketStats';
import { useCricketData } from '../../context/DataContext';
import { useTheme } from '../../context/ThemeContext';

export function CountUp({ value, decimals = 0, duration = 650, className = '' }) {
  const [display, setDisplay] = useState(0);
  const numeric = typeof value === 'number' ? value : Number(value);

  useEffect(() => {
    if (Number.isNaN(numeric)) return;
    let rafId;
    const start = performance.now();
    const from = 0;

    const tick = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (numeric - from) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [numeric, duration]);

  if (Number.isNaN(numeric)) return <span className={className}>{value}</span>;
  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString('en-IN');

  return <span className={`tabular-nums ${className}`}>{formatted}</span>;
}

const AVATAR_TONES = [
  'bg-accent/15 text-accent-text border-accent/30',
  'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
  'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
  'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
  'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30',
];

export function PlayerAvatar({ name, avatarUrl, size = 'md', className = '' }) {
  const sizeMap = {
    xs: 'w-7 h-7 text-xs',
    sm: 'w-9 h-9 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-lg',
    xl: 'w-20 h-20 text-2xl',
  };

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${sizeMap[size]} rounded-full object-cover border border-line shrink-0 transition-colors duration-200 ${className}`}
      />
    );
  }

  let hash = 0;
  for (let i = 0; i < (name || '').length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % AVATAR_TONES.length;
  }
  const tone = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];

  return (
    <div
      className={`${sizeMap[size]} ${tone} rounded-full border font-semibold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}

export function LivePlayerDot({ playerId, className = '' }) {
  const { livePlayerIds } = useCricketData();
  if (!livePlayerIds || !livePlayerIds.has(playerId)) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 shrink-0 ${className}`}
      title="Currently playing in a live match"
    >
      <span className="relative flex h-2.5 w-2.5">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-accent" />
      </span>
    </span>
  );
}

export function PlayerLink({ playerId, name, avatarUrl, subtitle, showAvatar = true }) {
  return (
    <Link
      to={`/players/${playerId}`}
      className="group inline-flex items-center gap-3 text-left focus:outline-none"
    >
      {showAvatar && (
        <PlayerAvatar
          name={name}
          avatarUrl={avatarUrl}
          size="sm"
          className="transition-transform duration-200 group-hover:scale-105"
        />
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-sm font-medium text-ink group-hover:text-accent-text transition-colors duration-200">
          <span className="truncate">{name}</span>
          <LivePlayerDot playerId={playerId} />
        </div>
        {subtitle && <div className="text-xs text-ink-muted truncate">{subtitle}</div>}
      </div>
    </Link>
  );
}

function parseHexColor(hex) {
  if (typeof hex !== 'string') return null;
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return null;
}

function relativeLuminance({ r, g, b }) {
  const toLinear = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function mixRgb(a, b, amount) {
  return {
    r: Math.round(a.r + (b.r - a.r) * amount),
    g: Math.round(a.g + (b.g - a.g) * amount),
    b: Math.round(a.b + (b.b - a.b) * amount),
  };
}

function getSafeBadgePalette(rawColor, isDark) {
  const base = parseHexColor(rawColor) || { r: 15, g: 118, b: 110 };
  const lum = relativeLuminance(base);
  let textRgb = base;

  if (isDark) {
    if (lum < 0.42) {
      const target = { r: 241, g: 245, b: 249 };
      for (let step = 0.1; step <= 1.01; step += 0.08) {
        const candidate = mixRgb(base, target, Math.min(step, 1));
        if (relativeLuminance(candidate) >= 0.42) {
          textRgb = candidate;
          break;
        }
      }
    }
  } else if (lum > 0.15) {
    const target = { r: 15, g: 23, b: 42 };
    for (let step = 0.1; step <= 1.01; step += 0.08) {
      const candidate = mixRgb(base, target, Math.min(step, 1));
      if (relativeLuminance(candidate) <= 0.15) {
        textRgb = candidate;
        break;
      }
    }
  }

  const surfaceRgb = (isDark && lum < 0.06) || (!isDark && lum > 0.85) ? textRgb : base;
  return {
    backgroundColor: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, ${isDark ? 0.16 : 0.10})`,
    borderColor: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, ${isDark ? 0.38 : 0.28})`,
    color: `rgb(${textRgb.r}, ${textRgb.g}, ${textRgb.b})`,
    dotColor: `rgb(${textRgb.r}, ${textRgb.g}, ${textRgb.b})`,
  };
}

export function TeamBadge({ team, size = 'sm' }) {
  const { isDark } = useTheme();
  if (!team) {
    return <span className="text-xs text-ink-muted">Unassigned</span>;
  }
  const palette = getSafeBadgePalette(team.primary_color, isDark);
  const sizeClass = size === 'xs' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-0.5 text-xs';
  const logoSz = size === 'xs' ? 'w-4 h-4' : 'w-5 h-5';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md font-medium border transition-colors duration-200 ${sizeClass}`}
      style={{
        backgroundColor: palette.backgroundColor,
        borderColor: palette.borderColor,
        color: palette.color,
      }}
    >
      {team.logo_url ? (
        <img src={team.logo_url} alt="" className={`${logoSz} object-contain shrink-0`} />
      ) : (
        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: palette.dotColor }} />
      )}
      {team.name}
    </span>
  );
}

export function CategoryPill({ category }) {
  const map = {
    Male: 'bg-surface-muted text-ink border-line',
    Female: 'bg-accent/15 text-accent-text border-accent/30',
    Kids: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium border transition-colors duration-200 ${map[category] || 'bg-surface-muted text-ink-muted border-line'
        }`}
    >
      {category}
    </span>
  );
}

export function LoadingSkeleton({ rows = 5, variant = 'overview' }) {
  if (variant === 'table') {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading table">
        <div className="space-y-2">
          <div className="h-3.5 w-28 skeleton-shimmer rounded" />
          <div className="h-8 w-64 skeleton-shimmer rounded-lg" />
          <div className="h-4 w-80 max-w-full skeleton-shimmer rounded" />
        </div>
        <div className="bg-surface border border-line rounded-xl p-4 flex flex-wrap gap-3">
          <div className="h-10 w-36 skeleton-shimmer rounded-xl" />
          <div className="h-10 w-36 skeleton-shimmer rounded-xl" />
          <div className="h-10 flex-1 min-w-[160px] skeleton-shimmer rounded-xl" />
        </div>
        <div className="bg-surface border border-line rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line flex items-center gap-4">
            <div className="h-3.5 w-8 skeleton-shimmer rounded" />
            <div className="h-3.5 w-36 skeleton-shimmer rounded" />
            <div className="h-3.5 w-16 skeleton-shimmer rounded ml-auto" />
            <div className="h-3.5 w-16 skeleton-shimmer rounded hidden sm:block" />
            <div className="h-3.5 w-16 skeleton-shimmer rounded hidden md:block" />
          </div>
          <div className="p-4 space-y-3">
            {Array.from({ length: rows }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 py-1.5">
                <div className="h-4 w-6 skeleton-shimmer rounded shrink-0" />
                <div className="w-9 h-9 rounded-full skeleton-shimmer shrink-0" />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="h-4 w-40 max-w-full skeleton-shimmer rounded" />
                  <div className="h-3 w-24 skeleton-shimmer rounded" />
                </div>
                <div className="h-5 w-14 skeleton-shimmer rounded shrink-0" />
                <div className="h-5 w-12 skeleton-shimmer rounded hidden sm:block shrink-0" />
                <div className="h-5 w-12 skeleton-shimmer rounded hidden md:block shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'profile') {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading player profile">
        <div className="h-4 w-32 skeleton-shimmer rounded" />
        <div className="bg-surface border border-line rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-full skeleton-shimmer shrink-0" />
            <div className="space-y-2.5">
              <div className="h-7 w-48 skeleton-shimmer rounded-lg" />
              <div className="flex gap-2">
                <div className="h-6 w-20 skeleton-shimmer rounded-md" />
                <div className="h-6 w-24 skeleton-shimmer rounded-md" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 w-24 skeleton-shimmer rounded-xl" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-surface border border-line rounded-xl p-5 space-y-3">
              <div className="h-4 w-32 skeleton-shimmer rounded" />
              <div className="grid grid-cols-2 gap-2.5">
                {[1, 2, 3, 4, 5, 6].map((j) => (
                  <div key={j} className="h-10 skeleton-shimmer rounded-lg" />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="bg-surface border border-line rounded-xl p-5 space-y-3">
              <div className="h-4 w-44 skeleton-shimmer rounded" />
              <div className="h-52 skeleton-shimmer rounded-xl" />
            </div>
          ))}
        </div>
        <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
          {Array.from({ length: Math.min(rows, 5) }).map((_, i) => (
            <div key={i} className="h-11 skeleton-shimmer rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-28 bg-surface border border-line rounded-xl p-4 flex flex-col justify-between">
            <div className="h-3.5 w-24 skeleton-shimmer rounded" />
            <div className="h-8 w-28 skeleton-shimmer rounded-lg" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[1, 2].map((i) => (
          <div key={i} className="bg-surface border border-line rounded-xl p-5 space-y-3">
            <div className="h-4 w-40 skeleton-shimmer rounded" />
            <div className="h-56 skeleton-shimmer rounded-xl" />
          </div>
        ))}
      </div>
      <div className="bg-surface border border-line rounded-xl p-5 space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-12 skeleton-shimmer rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title = 'No records match your filters',
  description = 'Try clearing or adjusting the active season, category, or search filters.',
  action,
}) {
  return (
    <div className="analytics-card p-10 text-center flex flex-col items-center justify-center animate-fade-in">
      <div className="w-12 h-12 rounded-full bg-surface-muted text-ink-muted flex items-center justify-center mb-3">
        <Inbox className="w-6 h-6" />
      </div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <p className="text-sm text-ink-muted mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  return (
    <div className="analytics-card border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 text-rose-800 dark:text-rose-200">
        <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400" />
        <div>
          <p className="text-sm font-semibold">Unable to load Supabase data</p>
          <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface border border-rose-200 dark:border-rose-500/30 text-sm font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors duration-200"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      )}
    </div>
  );
}
