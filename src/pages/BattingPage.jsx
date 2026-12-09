import React, { useMemo, useState } from 'react';
import { Info, ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import { useCricketData } from '../context/DataContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import { formatDecimal, pinLiveRowsFirst } from '../lib/cricketStats';
import { FilterBar } from '../components/ui/FilterBar';
import {
  PlayerLink,
  CategoryPill,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

const TABS = [
  { id: 'runs', label: 'Most Runs', highlightCols: ['runs'] },
  { id: 'highest', label: 'Highest Scores', highlightCols: ['score'] },
  { id: 'average', label: 'Batting Average', highlightCols: ['battingAvg'] },
  { id: 'strikeRate', label: 'Strike Rate', highlightCols: ['strikeRate'] },
  { id: 'boundaries', label: 'Fours & Sixes', highlightCols: ['fours', 'sixes'] },
  { id: 'milestones', label: '50s, 100s & 30s', highlightCols: ['thirties', 'milestones'] },
];

const TEXT_ASC_KEYS = new Set(['name', 'season', 'division']);

function compareNullable(aVal, bVal, dir) {
  const aMissing = aVal === null || aVal === undefined || Number.isNaN(aVal);
  const bMissing = bVal === null || bVal === undefined || Number.isNaN(bVal);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return dir === 'asc' ? aVal - bVal : bVal - aVal;
}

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

export function BattingPage() {
  const { loading, error, reload, liveBatterIds, liveMatchIds } = useCricketData();
  const { aggregatedPlayers, filteredStats, maps } = useFilteredCricketData();

  const [tab, setTab] = useState('runs');
  const [minInnings, setMinInnings] = useState(3);
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState('desc');
  const isRateTab = tab === 'average' || tab === 'strikeRate';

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
      setSortDir(TEXT_ASC_KEYS.has(colKey) ? 'asc' : 'desc');
    }
  };

  const activeHighlightCols = useMemo(() => {
    if (sortCol) return new Set([sortCol]);
    const tabMeta = TABS.find((t) => t.id === tab);
    return new Set(tabMeta?.highlightCols || []);
  }, [tab, sortCol]);

  const highestInningsList = useMemo(() => {
    const mapped = filteredStats
      .filter((s) => s.did_bat && s.runs !== null)
      .map((s) => ({
        ...s,
        player: maps.playersMap.get(s.player_id),
        season: maps.seasonsMap.get(s.season_id),
        team: maps.teamsMap.get(s.team_id),
        category: maps.categoriesMap.get(s.category_id),
        sr: s.balls_faced > 0 ? (s.runs / s.balls_faced) * 100 : null,
      }));

    const sorted = [...mapped].sort((a, b) => {
      if (sortCol === 'name') {
        const cmp = (a.player?.full_name || '').localeCompare(b.player?.full_name || '');
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortCol === 'season') {
        const cmp = (a.season?.display_name || '').localeCompare(b.season?.display_name || '');
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortCol === 'division') {
        const cmp = (a.category?.name || '').localeCompare(b.category?.name || '');
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortCol === 'score') {
        const cmp = compareNullable(a.runs, b.runs, sortDir);
        if (cmp !== 0) return cmp;
        return (a.balls_faced ?? 999) - (b.balls_faced ?? 999);
      }
      if (sortCol === 'balls') return compareNullable(a.balls_faced, b.balls_faced, sortDir) || b.runs - a.runs;
      if (sortCol === 'fours') return compareNullable(a.fours ?? 0, b.fours ?? 0, sortDir) || b.runs - a.runs;
      if (sortCol === 'sixes') return compareNullable(a.sixes ?? 0, b.sixes ?? 0, sortDir) || b.runs - a.runs;
      if (sortCol === 'sr') return compareNullable(a.sr, b.sr, sortDir) || b.runs - a.runs;
      return b.runs - a.runs || (a.balls_faced ?? 999) - (b.balls_faced ?? 999);
    });

    return pinLiveRowsFirst(
      sorted,
      (s) => liveMatchIds.has(s.match_id) && liveBatterIds.has(s.player_id)
    ).slice(0, 50);
  }, [filteredStats, maps, liveMatchIds, liveBatterIds, sortCol, sortDir]);

  const { rankedPlayers, qualificationFallback } = useMemo(() => {
    let eligible = aggregatedPlayers.filter((p) => p.innings > 0);
    if (tab === 'average') {
      eligible = eligible.filter((p) => p.battingAvg !== null);
    }

    let base = eligible;
    let fallbackUsed = false;
    if (isRateTab && minInnings > 1) {
      const qualified = eligible.filter((p) => p.innings >= minInnings);
      if (qualified.length === 0 && eligible.length > 0) {
        base = eligible;
        fallbackUsed = true;
      } else {
        base = qualified;
      }
    }

    const sorted = [...base].sort((a, b) => {
      if (sortCol === 'name') {
        return sortDir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      }
      if (sortCol === 'matches') return compareNullable(a.matches, b.matches, sortDir) || b.runs - a.runs;
      if (sortCol === 'innings') return compareNullable(a.innings, b.innings, sortDir) || b.runs - a.runs;
      if (sortCol === 'notOuts') return compareNullable(a.notOuts, b.notOuts, sortDir) || b.runs - a.runs;
      if (sortCol === 'runs') return compareNullable(a.runs, b.runs, sortDir) || (b.strikeRate ?? 0) - (a.strikeRate ?? 0);
      if (sortCol === 'highestScore') {
        const cmp = compareNullable(a.highestScore, b.highestScore, sortDir);
        if (cmp !== 0) return cmp;
        return a.highestScoreNotOut === b.highestScoreNotOut ? 0 : a.highestScoreNotOut ? -1 : 1;
      }
      if (sortCol === 'battingAvg') return compareNullable(a.battingAvg, b.battingAvg, sortDir) || b.runs - a.runs;
      if (sortCol === 'strikeRate') return compareNullable(a.strikeRate, b.strikeRate, sortDir) || b.runs - a.runs;
      if (sortCol === 'fours') return compareNullable(a.fours, b.fours, sortDir) || b.runs - a.runs;
      if (sortCol === 'sixes') return compareNullable(a.sixes, b.sixes, sortDir) || b.runs - a.runs;
      if (sortCol === 'thirties') return compareNullable(a.thirties, b.thirties, sortDir) || b.runs - a.runs;
      if (sortCol === 'milestones') {
        const aScore = a.hundreds * 100 + a.fifties * 10 + a.thirties;
        const bScore = b.hundreds * 100 + b.fifties * 10 + b.thirties;
        return compareNullable(aScore, bScore, sortDir) || b.runs - a.runs;
      }

      if (tab === 'runs') return b.runs - a.runs || (b.strikeRate ?? 0) - (a.strikeRate ?? 0);
      if (tab === 'average') return (b.battingAvg ?? 0) - (a.battingAvg ?? 0);
      if (tab === 'strikeRate') return (b.strikeRate ?? 0) - (a.strikeRate ?? 0);
      if (tab === 'boundaries') return b.totalBoundaries - a.totalBoundaries || b.sixes - a.sixes;
      if (tab === 'milestones') return (b.hundreds * 100 + b.fifties * 10 + b.thirties) - (a.hundreds * 100 + a.fifties * 10 + a.thirties) || b.runs - a.runs;
      return 0;
    });

    return {
      rankedPlayers: pinLiveRowsFirst(sorted, (p) => liveBatterIds.has(p.playerId)),
      qualificationFallback: fallbackUsed,
    };
  }, [aggregatedPlayers, tab, minInnings, isRateTab, liveBatterIds, sortCol, sortDir]);

  if (loading) return <LoadingSkeleton variant="table" rows={8} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  const getMobileHighlightBadge = (p) => {
    if (tab === 'average') return { label: 'Avg', val: formatDecimal(p.battingAvg) };
    if (tab === 'strikeRate') return { label: 'SR', val: formatDecimal(p.strikeRate, 1) };
    if (tab === 'boundaries') return { label: '4s / 6s', val: `${p.fours} / ${p.sixes}` };
    if (tab === 'milestones') return { label: '50s / 100s', val: `${p.fifties} / ${p.hundreds}` };
    return { label: 'Runs', val: p.runs };
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
          Batting Analytics
        </div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
          Batting Statistics &amp; Rankings
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Comprehensive batting leaderboards across runs, averages, strike rates, boundaries, and milestones.
        </p>
      </div>

      <FilterBar showPlayer={false} />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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

        {isRateTab && (
          <div className="flex items-center gap-2.5 bg-accent/10 border border-accent/30 px-3.5 py-2 rounded-xl text-sm transition-colors duration-200 self-start lg:self-auto">
            <Info className="w-4 h-4 text-accent-text shrink-0" />
            <span className="text-ink font-medium">Qualification:</span>
            <select
              value={minInnings}
              onChange={(e) => setMinInnings(Number(e.target.value))}
              aria-label="Minimum innings qualification"
              className="bg-surface border border-accent/40 rounded-lg px-2.5 py-1 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-accent/30 transition-colors duration-200"
            >
              <option value={1}>Min 1 Innings (All)</option>
              <option value={3}>Min 3 Innings</option>
              <option value={5}>Min 5 Innings</option>
              <option value={10}>Min 10 Innings</option>
            </select>
          </div>
        )}
      </div>

      {qualificationFallback && tab !== 'highest' && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-accent/10 border border-accent/30 text-sm text-ink">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-accent-text shrink-0" />
            <span>
              Showing all players — 0 met min {minInnings} innings qualification.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMinInnings(1)}
            className="text-xs font-semibold text-accent-text hover:underline"
          >
            Set Min 1 Innings
          </button>
        </div>
      )}

      {tab === 'highest' ? (
        highestInningsList.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            {/* Mobile Cards (< sm) */}
            <div className="sm:hidden space-y-3">
              {highestInningsList.map((row) => (
                <div
                  key={row.id}
                  className={`analytics-card p-4 space-y-3 ${row.isLivePinned ? 'ring-1 ring-accent/50 bg-accent/10' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-semibold text-ink-muted w-6 shrink-0">#{row.originalRank}</span>
                      {row.player && (
                        <PlayerLink
                          playerId={row.player.id}
                          name={row.player.full_name}
                          avatarUrl={row.player.avatar_url}
                          subtitle={row.team?.name}
                        />
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-display font-bold text-accent-text tabular-nums">
                        {row.runs}{row.dismissed === false ? '*' : ''}
                      </div>
                      <div className="text-[11px] text-ink-muted tabular-nums">{row.balls_faced ?? '—'} balls</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-line text-xs text-ink-muted">
                    <div className="flex items-center gap-2">
                      <CategoryPill category={row.category?.name} />
                      <span className="truncate">{row.season?.display_name}</span>
                    </div>
                    <div className="tabular-nums shrink-0">
                      {row.fours ?? 0}×4 · {row.sixes ?? 0}×6 · SR {formatDecimal(row.sr, 1)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop / Tablet Table (sm+) */}
            <div className="hidden sm:block analytics-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                    <tr>
                      <th className="py-3.5 px-4 text-left font-semibold sticky left-0 z-10 bg-surface-muted w-12 min-w-[3rem]">#</th>
                      <th className="py-3.5 px-3 text-left font-semibold sticky left-12 z-10 bg-surface-muted border-r border-line/60 min-w-[165px]">
                        <SortableHeader label="Player" colKey="name" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('name')} align="left" />
                      </th>
                      <th className="py-3.5 px-3 text-left font-semibold">
                        <SortableHeader label="Season" colKey="season" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('season')} align="left" />
                      </th>
                      <th className="py-3.5 px-3 text-left font-semibold">
                        <SortableHeader label="Division" colKey="division" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('division')} align="left" />
                      </th>
                      <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('score') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="Score" colKey="score" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('score')} />
                      </th>
                      <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('balls') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="Balls" colKey="balls" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('balls')} />
                      </th>
                      <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('fours') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="4s" colKey="fours" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('fours')} />
                      </th>
                      <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('sixes') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="6s" colKey="sixes" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('sixes')} />
                      </th>
                      <th className={`py-3.5 px-4 text-right font-semibold ${activeHighlightCols.has('sr') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="SR" colKey="sr" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('sr')} />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {highestInningsList.map((row) => (
                      <tr
                        key={row.id}
                        className={`group/row hover:bg-surface-hover transition-colors duration-200 ${row.isLivePinned ? 'bg-accent/10' : ''}`}
                      >
                        <td
                          className="py-3 px-4 font-mono text-ink-muted sticky left-0 z-10 bg-surface group-hover/row:bg-surface-hover"
                          style={row.isLivePinned ? liveStickyStyle : undefined}
                        >
                          {row.originalRank}
                        </td>
                        <td
                          className="py-3 px-3 sticky left-12 z-10 bg-surface group-hover/row:bg-surface-hover border-r border-line/60"
                          style={row.isLivePinned ? liveStickyStyle : undefined}
                        >
                          {row.player && (
                            <PlayerLink
                              playerId={row.player.id}
                              name={row.player.full_name}
                              avatarUrl={row.player.avatar_url}
                              subtitle={row.team?.name}
                            />
                          )}
                        </td>
                        <td className="py-3 px-3 text-ink-muted whitespace-nowrap">{row.season?.display_name}</td>
                        <td className="py-3 px-3"><CategoryPill category={row.category?.name} /></td>
                        <td className={`py-3 px-3 text-right tabular-nums font-bold text-accent-text ${activeHighlightCols.has('score') ? 'bg-accent/5' : ''}`}>
                          {row.runs}{row.dismissed === false ? '*' : ''}
                        </td>
                        <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('balls') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{row.balls_faced ?? '—'}</td>
                        <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('fours') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{row.fours ?? 0}</td>
                        <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('sixes') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{row.sixes ?? 0}</td>
                        <td className={`py-3 px-4 text-right tabular-nums text-ink ${activeHighlightCols.has('sr') ? 'bg-accent/5 font-bold text-accent-text' : ''}`}>{formatDecimal(row.sr, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )
      ) : rankedPlayers.length === 0 ? (
        <EmptyState description="Try lowering the minimum innings qualification or clearing filters." />
      ) : (
        <>
          {/* Mobile Cards (< sm) */}
          <div className="sm:hidden space-y-3">
            {rankedPlayers.map((p) => {
              const badge = getMobileHighlightBadge(p);
              return (
                <div
                  key={p.playerId}
                  className={`analytics-card p-4 space-y-3 ${p.isLivePinned ? 'ring-1 ring-accent/50 bg-accent/10' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-semibold text-ink-muted w-6 shrink-0">#{p.originalRank}</span>
                      <PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} subtitle={p.categoryName} />
                    </div>
                    <div className="text-right shrink-0 px-2.5 py-1 rounded-lg bg-accent/10 border border-accent/25">
                      <div className="text-[10px] uppercase font-semibold text-accent-text">{badge.label}</div>
                      <div className="text-base font-display font-bold text-accent-text tabular-nums">{badge.val}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-line text-center text-xs">
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">Runs</div>
                      <div className="font-bold text-ink tabular-nums">{p.runs}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">HS</div>
                      <div className="font-semibold text-ink tabular-nums">{p.highestScoreDisplay}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">Avg</div>
                      <div className="font-semibold text-ink tabular-nums">{formatDecimal(p.battingAvg)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">SR</div>
                      <div className="font-semibold text-ink tabular-nums">{formatDecimal(p.strikeRate, 1)}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-ink-muted tabular-nums pt-1">
                    <span>{p.matches} Mat · {p.innings} Inn · {p.notOuts} NO</span>
                    <span>{p.fours}×4 · {p.sixes}×6 · {p.fifties}×50 · {p.hundreds}×100</span>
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
                      <SortableHeader label="Player" colKey="name" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('name')} align="left" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('matches') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Mat" colKey="matches" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('matches')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('innings') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Inn" colKey="innings" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('innings')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('notOuts') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="NO" colKey="notOuts" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('notOuts')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('runs') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Runs" colKey="runs" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('runs')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('highestScore') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="HS" colKey="highestScore" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('highestScore')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('battingAvg') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Avg" colKey="battingAvg" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('battingAvg')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('strikeRate') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="SR" colKey="strikeRate" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('strikeRate')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('fours') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="4s" colKey="fours" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('fours')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('sixes') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="6s" colKey="sixes" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('sixes')} />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('thirties') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="30s" colKey="thirties" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('thirties')} />
                    </th>
                    <th className={`py-3.5 px-4 text-right font-semibold ${activeHighlightCols.has('milestones') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="50s / 100s" colKey="milestones" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('milestones')} />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rankedPlayers.map((p) => (
                    <tr
                      key={p.playerId}
                      className={`group/row hover:bg-surface-hover transition-colors duration-200 ${p.isLivePinned ? 'bg-accent/10' : ''}`}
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
                      <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('matches') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{p.matches}</td>
                      <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('innings') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{p.innings}</td>
                      <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('notOuts') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{p.notOuts}</td>
                      <td className={`py-3 px-3 text-right tabular-nums font-bold ${activeHighlightCols.has('runs') ? 'bg-accent/5 text-accent-text' : 'text-ink'}`}>{p.runs}</td>
                      <td className={`py-3 px-3 text-right tabular-nums font-medium text-accent-text ${activeHighlightCols.has('highestScore') ? 'bg-accent/5 font-bold' : ''}`}>{p.highestScoreDisplay}</td>
                      <td className={`py-3 px-3 text-right tabular-nums font-medium ${activeHighlightCols.has('battingAvg') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink'}`}>{formatDecimal(p.battingAvg)}</td>
                      <td className={`py-3 px-3 text-right tabular-nums font-medium ${activeHighlightCols.has('strikeRate') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink'}`}>{formatDecimal(p.strikeRate, 1)}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${activeHighlightCols.has('fours') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink-muted'}`}>{p.fours}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${activeHighlightCols.has('sixes') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink-muted'}`}>{p.sixes}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${activeHighlightCols.has('thirties') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink-muted'}`}>{p.thirties}</td>
                      <td className={`py-3 px-4 text-right tabular-nums ${activeHighlightCols.has('milestones') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink'}`}>
                        {p.fifties} / {p.hundreds}
                      </td>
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
