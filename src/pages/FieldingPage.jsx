import React, { useMemo, useState } from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import { useCricketData } from '../context/DataContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import { pinLiveRowsFirst } from '../lib/cricketStats';
import { FilterBar } from '../components/ui/FilterBar';
import {
  PlayerLink,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

const TABS = [
  { id: 'all', label: 'All Fielding Dismissals', highlightCol: 'totalFielding' },
  { id: 'catches', label: 'Most Catches', highlightCol: 'catches' },
  { id: 'runOuts', label: 'Most Run-outs', highlightCol: 'runOuts' },
  { id: 'stumpings', label: 'Most Stumpings', highlightCol: 'stumpings' },
];

function SortableHeader({ label, colKey, sortCol, sortDir, onSort, highlighted, align = 'right' }) {
  const active = sortCol === colKey;
  return (
    <button
      type="button"
      onClick={() => onSort(colKey)}
      className={`inline-flex items-center gap-1 font-semibold transition-colors duration-150 hover:text-ink group whitespace-nowrap ${
        align === 'right' ? 'justify-end ml-auto' : 'justify-start'
      } ${active || highlighted ? 'text-accent-text font-bold' : 'text-ink-muted'}`}
    >
      <span>{label}</span>
      {active ? (
        sortDir === 'asc' ? (
          <ArrowUp className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ArrowDown className="w-3.5 h-3.5 shrink-0" />
        )
      ) : (
        <ArrowUpDown className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
      )}
    </button>
  );
}

const liveStickyStyle = {
  backgroundImage: 'linear-gradient(rgb(var(--skm-accent-rgb) / 0.10), rgb(var(--skm-accent-rgb) / 0.10))',
};

export function FieldingPage() {
  const { loading, error, reload, livePlayerIds } = useCricketData();
  const { aggregatedPlayers } = useFilteredCricketData();
  const [tab, setTab] = useState('all');
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState('desc');

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    setSortCol(null);
    setSortDir('desc');
  };

  const handleSort = (colKey) => {
    if (sortCol === colKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(colKey);
      setSortDir(colKey === 'name' ? 'asc' : 'desc');
    }
  };

  const activeCol = sortCol || TABS.find((t) => t.id === tab)?.highlightCol || 'totalFielding';

  const ranked = useMemo(() => {
    const filtered = aggregatedPlayers.filter((p) => {
      if (tab === 'catches') return p.catches > 0;
      if (tab === 'runOuts') return p.runOuts > 0;
      if (tab === 'stumpings') return p.stumpings > 0;
      return p.totalFielding > 0;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortCol === 'name') {
        return sortDir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      }
      if (sortCol === 'matches') {
        const cmp = sortDir === 'asc' ? a.matches - b.matches : b.matches - a.matches;
        return cmp || b.totalFielding - a.totalFielding;
      }
      if (sortCol === 'catches') {
        const cmp = sortDir === 'asc' ? a.catches - b.catches : b.catches - a.catches;
        return cmp || b.totalFielding - a.totalFielding;
      }
      if (sortCol === 'runOuts') {
        const cmp = sortDir === 'asc' ? a.runOuts - b.runOuts : b.runOuts - a.runOuts;
        return cmp || b.totalFielding - a.totalFielding;
      }
      if (sortCol === 'stumpings') {
        const cmp = sortDir === 'asc' ? a.stumpings - b.stumpings : b.stumpings - a.stumpings;
        return cmp || b.totalFielding - a.totalFielding;
      }
      if (sortCol === 'totalFielding') {
        const cmp = sortDir === 'asc' ? a.totalFielding - b.totalFielding : b.totalFielding - a.totalFielding;
        return cmp || b.catches - a.catches;
      }

      if (tab === 'catches') return b.catches - a.catches || b.totalFielding - a.totalFielding;
      if (tab === 'runOuts') return b.runOuts - a.runOuts || b.totalFielding - a.totalFielding;
      if (tab === 'stumpings') return b.stumpings - a.stumpings || b.totalFielding - a.totalFielding;
      return b.totalFielding - a.totalFielding || b.catches - a.catches;
    });
    return pinLiveRowsFirst(sorted, (p) => livePlayerIds.has(p.playerId));
  }, [aggregatedPlayers, tab, livePlayerIds, sortCol, sortDir]);

  if (loading) return <LoadingSkeleton variant="table" rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  const getMobileHighlightBadge = (p) => {
    if (tab === 'catches') return { label: 'Catches', val: p.catches };
    if (tab === 'runOuts') return { label: 'Run-outs', val: p.runOuts };
    if (tab === 'stumpings') return { label: 'Stumpings', val: p.stumpings };
    return { label: 'Total', val: p.totalFielding };
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
          Fielding Analytics
        </div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
          Fielding &amp; Wicketkeeping Rankings
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Catches, direct/assisted run-outs, and wicketkeeper stumpings across historical tournaments.
        </p>
      </div>

      <FilterBar showPlayer={false} />

      <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => handleTabChange(t.id)}
            className={`px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-200 ${
              tab === t.id
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'bg-surface border border-line text-ink-muted hover:bg-surface-hover hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {ranked.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {/* Mobile Cards (< sm) */}
          <div className="sm:hidden space-y-3">
            {ranked.map((p) => {
              const badge = getMobileHighlightBadge(p);
              return (
                <div
                  key={p.playerId}
                  className={`analytics-card p-4 space-y-3 ${p.isLivePinned ? 'ring-1 ring-accent/50 bg-accent/10' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-semibold text-ink-muted w-6 shrink-0">#{p.originalRank}</span>
                      <PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} subtitle={`${p.categoryName} · ${p.matches} Mat`} />
                    </div>
                    <div className="text-right shrink-0 px-2.5 py-1 rounded-lg bg-accent/10 border border-accent/25">
                      <div className="text-[10px] uppercase font-semibold text-accent-text">{badge.label}</div>
                      <div className="text-base font-display font-bold text-accent-text tabular-nums">{badge.val}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-line text-center text-xs">
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">Catches</div>
                      <div className={`tabular-nums ${activeCol === 'catches' ? 'font-bold text-accent-text' : 'font-semibold text-ink'}`}>{p.catches}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">Run-outs</div>
                      <div className={`tabular-nums ${activeCol === 'runOuts' ? 'font-bold text-accent-text' : 'font-semibold text-ink'}`}>{p.runOuts}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">Stumpings</div>
                      <div className={`tabular-nums ${activeCol === 'stumpings' ? 'font-bold text-accent-text' : 'font-semibold text-ink'}`}>{p.stumpings}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">Total</div>
                      <div className={`tabular-nums ${activeCol === 'totalFielding' ? 'font-bold text-accent-text' : 'font-semibold text-ink'}`}>{p.totalFielding}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop / Tablet Table (sm+) */}
          <div className="hidden sm:block analytics-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                  <tr>
                    <th className="py-3.5 px-4 text-left font-semibold sticky left-0 z-10 bg-surface-muted w-12 min-w-[3rem]">#</th>
                    <th className="py-3.5 px-3 text-left font-semibold sticky left-12 z-10 bg-surface-muted border-r border-line/60 min-w-[165px]">
                      <SortableHeader label="Player" colKey="name" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeCol === 'name'} align="left" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeCol === 'matches' ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Matches" colKey="matches" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeCol === 'matches'} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeCol === 'catches' ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Catches" colKey="catches" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeCol === 'catches'} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeCol === 'runOuts' ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Run-outs" colKey="runOuts" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeCol === 'runOuts'} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeCol === 'stumpings' ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Stumpings" colKey="stumpings" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeCol === 'stumpings'} />
                    </th>
                    <th className={`py-3.5 px-4 text-right font-semibold ${activeCol === 'totalFielding' ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Total Dismissals" colKey="totalFielding" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeCol === 'totalFielding'} />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {ranked.map((p) => (
                    <tr
                      key={p.playerId}
                      className={`group/row hover:bg-surface-hover transition-colors duration-200 ${
                        p.isLivePinned ? 'bg-accent/10' : ''
                      }`}
                    >
                      <td
                        className="py-3 px-4 font-mono text-ink-muted sticky left-0 z-10 bg-surface group-hover/row:bg-surface-hover"
                        style={p.isLivePinned ? liveStickyStyle : undefined}
                      >
                        {p.originalRank}
                      </td>
                      <td
                        className="py-3 px-3 sticky left-12 z-10 bg-surface group-hover/row:bg-surface-hover border-r border-line/60"
                        style={p.isLivePinned ? liveStickyStyle : undefined}
                      >
                        <PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} subtitle={p.categoryName} />
                      </td>
                      <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeCol === 'matches' ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{p.matches}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${activeCol === 'catches' ? 'bg-accent/5 font-bold text-accent-text' : 'font-semibold text-ink'}`}>{p.catches}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${activeCol === 'runOuts' ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink-muted'}`}>{p.runOuts}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${activeCol === 'stumpings' ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink-muted'}`}>{p.stumpings}</td>
                      <td className={`py-3 px-4 text-right tabular-nums font-bold ${activeCol === 'totalFielding' ? 'bg-accent/5 text-accent-text' : 'text-ink'}`}>{p.totalFielding}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
