import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  LayoutGrid,
  List,
} from 'lucide-react';
import { useCricketData } from '../context/DataContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import { formatDecimal, pinLiveRowsFirst } from '../lib/cricketStats';
import { FilterBar } from '../components/ui/FilterBar';
import {
  PlayerAvatar,
  LivePlayerDot,
  CategoryPill,
  TeamBadge,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

function compareNullable(aVal, bVal, dir) {
  const aMissing = aVal === null || aVal === undefined || Number.isNaN(aVal);
  const bMissing = bVal === null || bVal === undefined || Number.isNaN(bVal);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return dir === 'asc' ? aVal - bVal : bVal - aVal;
}

const DEFAULT_ASC_KEYS = new Set(['name', 'economy']);

function SortHeaderButton({ label, sortKey, sortBy, sortDir, onSort, align = 'right' }) {
  const active = sortBy === sortKey;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className={`inline-flex items-center gap-1 font-semibold transition-colors duration-150 hover:text-ink group ${
        align === 'right' ? 'justify-end ml-auto' : 'justify-start'
      } ${active ? 'text-accent-text' : 'text-ink-muted'}`}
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

export function PlayersPage() {
  const { loading, error, reload, livePlayerIds } = useCricketData();
  const { aggregatedPlayers } = useFilteredCricketData();

  const [playerSearch, setPlayerSearch] = useState('');
  const [sortBy, setSortBy] = useState('runs');
  const [sortDir, setSortDir] = useState('desc');
  const [viewMode, setViewMode] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'grid' : 'table'
  );

  const handleSort = (key) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir(DEFAULT_ASC_KEYS.has(key) ? 'asc' : 'desc');
    }
  };

  const filtered = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    const list = aggregatedPlayers.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.teams.some((t) => t.name.toLowerCase().includes(q)) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });

    const sorted = [...list].sort((a, b) => {
      if (sortBy === 'runs') return compareNullable(a.runs, b.runs, sortDir) || b.matches - a.matches;
      if (sortBy === 'wickets') return compareNullable(a.wickets, b.wickets, sortDir) || (a.economy ?? 99) - (b.economy ?? 99);
      if (sortBy === 'matches') return compareNullable(a.matches, b.matches, sortDir) || b.runs - a.runs;
      if (sortBy === 'fielding') return compareNullable(a.totalFielding, b.totalFielding, sortDir) || b.catches - a.catches;
      if (sortBy === 'highestScore') {
        const cmp = compareNullable(a.highestScore, b.highestScore, sortDir);
        if (cmp !== 0) return cmp;
        return a.highestScoreNotOut === b.highestScoreNotOut ? 0 : a.highestScoreNotOut ? -1 : 1;
      }
      if (sortBy === 'battingAvg') return compareNullable(a.battingAvg, b.battingAvg, sortDir) || b.runs - a.runs;
      if (sortBy === 'strikeRate') return compareNullable(a.strikeRate, b.strikeRate, sortDir) || b.runs - a.runs;
      if (sortBy === 'economy') return compareNullable(a.economy, b.economy, sortDir) || b.wickets - a.wickets;
      if (sortBy === 'catches') return compareNullable(a.catches, b.catches, sortDir) || b.totalFielding - a.totalFielding;
      if (sortBy === 'name') return sortDir === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      return 0;
    });
    return pinLiveRowsFirst(sorted, (p) => livePlayerIds.has(p.playerId));
  }, [aggregatedPlayers, playerSearch, sortBy, sortDir, livePlayerIds]);

  if (loading) return <LoadingSkeleton variant="table" rows={8} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
            Player Directory
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
            Society Cricketers ({filtered.length})
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Click any player to open their complete career analytics, season breakdown, and match log.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={playerSearch}
              onChange={(e) => setPlayerSearch(e.target.value)}
              placeholder="Filter player name..."
              className="h-10 w-full sm:w-56 pl-9 pr-3 bg-surface border border-line rounded-xl text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors duration-200"
            />
          </div>

          <div className="flex items-center gap-1 bg-surface border border-line rounded-xl p-1 h-10 transition-colors duration-200">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg transition-colors duration-200 ${viewMode === 'table' ? 'bg-accent text-accent-contrast shadow-sm' : 'text-ink-muted hover:text-ink hover:bg-surface-hover'}`}
              title="Table View"
              aria-label="Table View"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-colors duration-200 ${viewMode === 'grid' ? 'bg-accent text-accent-contrast shadow-sm' : 'text-ink-muted hover:text-ink hover:bg-surface-hover'}`}
              title="Card View"
              aria-label="Card View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <FilterBar showPlayer={false} />

      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        <ArrowUpDown className="w-4 h-4" />
        <span className="font-medium">Sort by:</span>
        {[
          { id: 'runs', label: 'Runs' },
          { id: 'wickets', label: 'Wickets' },
          { id: 'matches', label: 'Matches' },
          { id: 'fielding', label: 'Fielding' },
          { id: 'name', label: 'Name' },
        ].map((opt) => {
          const active = sortBy === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSort(opt.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors duration-200 ${
                active
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'bg-surface border border-line text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              <span>{opt.label}</span>
              {active && (
                sortDir === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />
              )}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((p) => {
            const isBowler = p.bowlingInnings > 0 || p.economy !== null;
            return (
              <Link
                key={p.playerId}
                to={`/players/${p.playerId}`}
                className={`analytics-card-interactive p-5 flex flex-col justify-between group ${
                  p.isLivePinned ? 'ring-1 ring-accent/50 bg-accent/10' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar name={p.name} avatarUrl={p.avatarUrl} size="md" />
                      <div className="min-w-0">
                        <h3 className="flex items-center gap-1.5 font-display font-bold text-base text-ink group-hover:text-accent-text transition-colors duration-200">
                          <span className="truncate">{p.name}</span>
                          <LivePlayerDot playerId={p.playerId} />
                        </h3>
                        <div className="mt-1 flex items-center gap-2 flex-wrap">
                          <CategoryPill category={p.categoryName} />
                          <span className="text-xs text-ink-muted">{p.matches} Mat</span>
                        </div>
                      </div>
                    </div>
                    {p.isLivePinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-accent text-accent-contrast shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                        LIVE
                      </span>
                    )}
                  </div>

                  {p.teams.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {p.teams.slice(0, 3).map((t) => (
                        <TeamBadge key={t.id} team={t} size="xs" />
                      ))}
                      {p.teams.length > 3 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-surface-muted text-ink-muted border border-line">
                          +{p.teams.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3.5 border-t border-line space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div className="text-[11px] text-ink-muted uppercase tracking-wide">Runs</div>
                      <div className="text-base font-bold text-ink tabular-nums">{p.runs}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-ink-muted uppercase tracking-wide">Wkts</div>
                      <div className="text-base font-bold text-ink tabular-nums">{p.wickets}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-ink-muted uppercase tracking-wide">HS</div>
                      <div className="text-base font-bold text-accent-text tabular-nums">{p.highestScoreDisplay}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-line/60 text-center">
                    <div>
                      <div className="text-[11px] text-ink-muted uppercase tracking-wide">Bat Avg</div>
                      <div className="text-xs font-semibold text-ink tabular-nums">{formatDecimal(p.battingAvg)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-ink-muted uppercase tracking-wide">SR</div>
                      <div className="text-xs font-semibold text-ink tabular-nums">{formatDecimal(p.strikeRate, 1)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-ink-muted uppercase tracking-wide">
                        {isBowler ? 'Econ' : 'Catches'}
                      </div>
                      <div className="text-xs font-semibold text-ink tabular-nums">
                        {isBowler ? formatDecimal(p.economy) : p.catches}
                      </div>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="analytics-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                <tr>
                  <th className="py-3.5 px-4 text-left font-semibold sticky left-0 z-10 bg-surface-muted border-r border-line/60">
                    <SortHeaderButton label="Player" sortKey="name" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} align="left" />
                  </th>
                  <th className="py-3.5 px-3 text-left font-semibold">Division</th>
                  <th className="py-3.5 px-3 text-left font-semibold">Teams</th>
                  <th className="py-3.5 px-3 text-right font-semibold">
                    <SortHeaderButton label="Mat" sortKey="matches" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                  </th>
                  <th className="py-3.5 px-3 text-right font-semibold">
                    <SortHeaderButton label="Runs" sortKey="runs" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                  </th>
                  <th className="py-3.5 px-3 text-right font-semibold">
                    <SortHeaderButton label="HS" sortKey="highestScore" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                  </th>
                  <th className="py-3.5 px-3 text-right font-semibold">
                    <SortHeaderButton label="Bat Avg" sortKey="battingAvg" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                  </th>
                  <th className="py-3.5 px-3 text-right font-semibold">
                    <SortHeaderButton label="SR" sortKey="strikeRate" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                  </th>
                  <th className="py-3.5 px-3 text-right font-semibold">
                    <SortHeaderButton label="Wkts" sortKey="wickets" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                  </th>
                  <th className="py-3.5 px-3 text-right font-semibold">
                    <SortHeaderButton label="Econ" sortKey="economy" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                  </th>
                  <th className="py-3.5 px-4 text-right font-semibold">
                    <SortHeaderButton label="Catches" sortKey="catches" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((p) => (
                  <tr
                    key={p.playerId}
                    className={`group/row hover:bg-surface-hover transition-colors duration-200 ${
                      p.isLivePinned ? 'bg-accent/10' : ''
                    }`}
                  >
                    <td className="py-3 px-4 sticky left-0 z-10 bg-surface group-hover/row:bg-surface-hover border-r border-line/60">
                      <Link
                        to={`/players/${p.playerId}`}
                        className="inline-flex items-center gap-2.5 font-medium text-ink hover:text-accent-text transition-colors duration-200"
                      >
                        <PlayerAvatar name={p.name} avatarUrl={p.avatarUrl} size="sm" />
                        <span className="whitespace-nowrap">{p.name}</span>
                        <LivePlayerDot playerId={p.playerId} />
                      </Link>
                    </td>
                    <td className="py-3 px-3">
                      <CategoryPill category={p.categoryName} />
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                        {p.teams.length > 0 ? (
                          p.teams.map((t) => <TeamBadge key={t.id} team={t} size="xs" />)
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{p.matches}</td>
                    <td className={`py-3 px-3 text-right tabular-nums font-bold ${sortBy === 'runs' ? 'text-accent-text' : 'text-ink'}`}>{p.runs}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-accent-text font-medium">{p.highestScoreDisplay}</td>
                    <td className={`py-3 px-3 text-right tabular-nums ${sortBy === 'battingAvg' ? 'text-accent-text font-semibold' : 'text-ink-muted'}`}>{formatDecimal(p.battingAvg)}</td>
                    <td className={`py-3 px-3 text-right tabular-nums ${sortBy === 'strikeRate' ? 'text-accent-text font-semibold' : 'text-ink-muted'}`}>{formatDecimal(p.strikeRate, 1)}</td>
                    <td className={`py-3 px-3 text-right tabular-nums font-semibold ${sortBy === 'wickets' ? 'text-accent-text' : 'text-ink'}`}>{p.wickets}</td>
                    <td className={`py-3 px-3 text-right tabular-nums ${sortBy === 'economy' ? 'text-accent-text font-semibold' : 'text-ink-muted'}`}>{formatDecimal(p.economy)}</td>
                    <td className={`py-3 px-4 text-right tabular-nums ${sortBy === 'catches' ? 'text-accent-text font-semibold' : 'text-ink-muted'}`}>{p.catches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
