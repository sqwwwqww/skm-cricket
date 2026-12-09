import React, { useMemo, useState } from 'react';
import { Info, ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useCricketData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import { ballsToOversDisplay, formatDecimal, pinLiveRowsFirst } from '../lib/cricketStats';
import { FilterBar } from '../components/ui/FilterBar';
import { ChartTooltip } from '../components/ui/ChartTooltip';
import {
  PlayerLink,
  CategoryPill,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

const TABS = [
  { id: 'wickets', label: 'Most Wickets', highlightCols: ['wickets'] },
  { id: 'best', label: 'Best Bowling Figures', highlightCols: ['figures'] },
  { id: 'average', label: 'Bowling Average', highlightCols: ['bowlingAvg'] },
  { id: 'economy', label: 'Economy Rate', highlightCols: ['economy'] },
  { id: 'maidens', label: 'Most Maidens', highlightCols: ['maidens'] },
];

const DEFAULT_ASC_COLS = new Set(['name', 'season', 'division', 'bowlingAvg', 'economy', 'bowlingSR', 'econ']);

function compareNullable(aVal, bVal, dir) {
  const aMissing = aVal === null || aVal === undefined || Number.isNaN(aVal);
  const bMissing = bVal === null || bVal === undefined || Number.isNaN(bVal);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return dir === 'asc' ? aVal - bVal : bVal - aVal;
}

function SortableHeader({ label, colKey, sortCol, sortDir, onSort, highlighted, align = 'right', title }) {
  const active = sortCol === colKey;
  return (
    <button
      type="button"
      onClick={() => onSort(colKey)}
      title={title}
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

export function BowlingPage() {
  const { loading, error, reload, seasons, liveBowlerIds, liveMatchIds } = useCricketData();
  const { isDark, tokens = {} } = useTheme();
  const { aggregatedPlayers, filteredStats, maps } = useFilteredCricketData();

  const chart1 = tokens['--skm-chart-1'] || '#00B894';
  const chart2 = tokens['--skm-chart-2'] || (isDark ? '#38BDF8' : '#0EA5E9');
  const chart3 = tokens['--skm-chart-3'] || '#F59E0B';
  const gridStroke = tokens['--skm-chart-grid'] || (isDark ? '#1E293B' : '#E2E8F0');
  const tickColor = tokens['--skm-chart-axis'] || (isDark ? '#94A3B8' : '#64748B');

  const [tab, setTab] = useState('wickets');
  const [minOvers, setMinOvers] = useState(3);
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState('desc');
  const isRateTab = tab === 'average' || tab === 'economy';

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
      setSortDir(DEFAULT_ASC_COLS.has(colKey) ? 'asc' : 'desc');
    }
  };

  const activeHighlightCols = useMemo(() => {
    if (sortCol) return new Set([sortCol]);
    const tabMeta = TABS.find((t) => t.id === tab);
    return new Set(tabMeta?.highlightCols || []);
  }, [tab, sortCol]);

  const bestSpells = useMemo(() => {
    const mapped = filteredStats
      .filter((s) => s.did_bowl && (s.wickets ?? 0) > 0)
      .map((s) => ({
        ...s,
        player: maps.playersMap.get(s.player_id),
        season: maps.seasonsMap.get(s.season_id),
        team: maps.teamsMap.get(s.team_id),
        category: maps.categoriesMap.get(s.category_id),
        oversDisplay: s.overs_bowled_raw || (s.balls_bowled ? ballsToOversDisplay(s.balls_bowled) : '—'),
        econ: s.balls_bowled > 0 && s.runs_conceded !== null ? s.runs_conceded / (s.balls_bowled / 6) : null,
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
      if (sortCol === 'figures') {
        const wCmp = compareNullable(a.wickets ?? 0, b.wickets ?? 0, sortDir);
        if (wCmp !== 0) return wCmp;
        return (a.runs_conceded ?? 999) - (b.runs_conceded ?? 999);
      }
      if (sortCol === 'overs') return compareNullable(a.balls_bowled ?? 0, b.balls_bowled ?? 0, sortDir) || (b.wickets ?? 0) - (a.wickets ?? 0);
      if (sortCol === 'maidens') return compareNullable(a.maidens ?? 0, b.maidens ?? 0, sortDir) || (b.wickets ?? 0) - (a.wickets ?? 0);
      if (sortCol === 'econ') return compareNullable(a.econ, b.econ, sortDir) || (b.wickets ?? 0) - (a.wickets ?? 0);
      return (b.wickets ?? 0) - (a.wickets ?? 0) || (a.runs_conceded ?? 999) - (b.runs_conceded ?? 999);
    });

    return pinLiveRowsFirst(
      sorted,
      (s) => liveMatchIds.has(s.match_id) && liveBowlerIds.has(s.player_id)
    ).slice(0, 50);
  }, [filteredStats, maps, liveMatchIds, liveBowlerIds, sortCol, sortDir]);

  const { rankedBowlers, qualificationFallback } = useMemo(() => {
    let eligible = aggregatedPlayers.filter((p) => p.bowlingInnings > 0);
    if (tab === 'average') {
      eligible = eligible.filter((p) => p.bowlingAvg !== null);
    }
    if (tab === 'economy') {
      eligible = eligible.filter((p) => p.economy !== null);
    }

    let base = eligible;
    let fallbackUsed = false;
    if (isRateTab && minOvers > 0) {
      const qualified = eligible.filter((p) => p.oversNumeric >= minOvers);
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
      if (sortCol === 'matches') return compareNullable(a.matches, b.matches, sortDir) || b.wickets - a.wickets;
      if (sortCol === 'bowlingInnings') return compareNullable(a.bowlingInnings, b.bowlingInnings, sortDir) || b.wickets - a.wickets;
      if (sortCol === 'overs') return compareNullable(a.oversNumeric, b.oversNumeric, sortDir) || b.wickets - a.wickets;
      if (sortCol === 'runsConceded') return compareNullable(a.runsConceded, b.runsConceded, sortDir) || b.wickets - a.wickets;
      if (sortCol === 'wickets') return compareNullable(a.wickets, b.wickets, sortDir) || (a.economy ?? 99) - (b.economy ?? 99);
      if (sortCol === 'bbi') {
        const wCmp = compareNullable(a.bestWickets >= 0 ? a.bestWickets : null, b.bestWickets >= 0 ? b.bestWickets : null, sortDir);
        if (wCmp !== 0) return wCmp;
        return a.bestRunsConceded - b.bestRunsConceded;
      }
      if (sortCol === 'bowlingAvg') return compareNullable(a.bowlingAvg, b.bowlingAvg, sortDir) || b.wickets - a.wickets;
      if (sortCol === 'economy') return compareNullable(a.economy, b.economy, sortDir) || b.wickets - a.wickets;
      if (sortCol === 'bowlingSR') return compareNullable(a.bowlingSR, b.bowlingSR, sortDir) || b.wickets - a.wickets;
      if (sortCol === 'maidens') return compareNullable(a.maidens, b.maidens, sortDir) || b.wickets - a.wickets;

      if (tab === 'wickets') return b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99);
      if (tab === 'average') return (a.bowlingAvg ?? 999) - (b.bowlingAvg ?? 999);
      if (tab === 'economy') return (a.economy ?? 999) - (b.economy ?? 999);
      if (tab === 'maidens') return b.maidens - a.maidens || b.wickets - a.wickets;
      return 0;
    });

    return {
      rankedBowlers: pinLiveRowsFirst(sorted, (p) => liveBowlerIds.has(p.playerId)),
      qualificationFallback: fallbackUsed,
    };
  }, [aggregatedPlayers, tab, minOvers, isRateTab, liveBowlerIds, sortCol, sortDir]);

  const seasonBowling = useMemo(() => {
    return seasons
      .map((s) => {
        const sRows = filteredStats.filter((r) => r.season_id === s.id && r.did_bowl);
        const wickets = sRows.reduce((sum, r) => sum + (r.wickets ?? 0), 0);
        const runs = sRows.reduce((sum, r) => sum + (r.runs_conceded ?? 0), 0);
        const balls = sRows.reduce((sum, r) => sum + (r.balls_bowled ?? 0), 0);
        const maidens = sRows.reduce((sum, r) => sum + (r.maidens ?? 0), 0);
        return {
          season: s.display_name,
          wickets,
          maidens,
          economy: balls > 0 ? Number((runs / (balls / 6)).toFixed(2)) : 0,
        };
      })
      .filter((d) => d.wickets > 0);
  }, [seasons, filteredStats]);

  if (loading) return <LoadingSkeleton variant="table" rows={8} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  const getMobileHighlightBadge = (p) => {
    if (tab === 'average') return { label: 'Avg', val: formatDecimal(p.bowlingAvg) };
    if (tab === 'economy') return { label: 'Econ', val: formatDecimal(p.economy) };
    if (tab === 'maidens') return { label: 'Maidens', val: p.maidens };
    return { label: 'Wkts', val: p.wickets };
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
          Bowling Analytics
        </div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
          Bowling Statistics &amp; Rankings
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Wicket-taking leaders, best spells, economy rates, maidens, and season-wise bowling trends.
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
              value={minOvers}
              onChange={(e) => setMinOvers(Number(e.target.value))}
              aria-label="Minimum overs qualification"
              className="bg-surface border border-accent/40 rounded-lg px-2.5 py-1 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-accent/30 transition-colors duration-200"
            >
              <option value={0}>All Bowlers</option>
              <option value={3}>Min 3 Overs</option>
              <option value={5}>Min 5 Overs</option>
              <option value={10}>Min 10 Overs</option>
            </select>
          </div>
        )}
      </div>

      {qualificationFallback && tab !== 'best' && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-accent/10 border border-accent/30 text-sm text-ink">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-accent-text shrink-0" />
            <span>
              Showing all players — 0 met min {minOvers} overs qualification.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMinOvers(0)}
            className="text-xs font-semibold text-accent-text hover:underline"
          >
            Show All Bowlers
          </button>
        </div>
      )}

      {seasonBowling.length > 0 && (
        <div className="analytics-card p-5 sm:p-6">
          <div className="mb-3">
            <h3 className="text-base font-display font-bold text-ink">Season-wise Bowling Performance</h3>
            <p className="text-xs sm:text-sm text-ink-muted">
              Total wickets (left axis) vs maidens &amp; economy rate (right axis) across tournaments
            </p>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={seasonBowling} margin={{ top: 8, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="season" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                <Bar yAxisId="left" dataKey="wickets" name="Wickets" fill={chart2} radius={[5, 5, 0, 0]} maxBarSize={36} />
                <Bar yAxisId="right" dataKey="maidens" name="Maidens" fill={chart1} radius={[5, 5, 0, 0]} maxBarSize={36} />
                <Line yAxisId="right" type="monotone" dataKey="economy" name="Economy" stroke={chart3} strokeWidth={2.5} dot={{ r: 3.5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {tab === 'best' ? (
        bestSpells.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            {/* Mobile Cards (< sm) */}
            <div className="sm:hidden space-y-3">
              {bestSpells.map((s) => (
                <div
                  key={s.id}
                  className={`analytics-card p-4 space-y-3 ${s.isLivePinned ? 'ring-1 ring-accent/50 bg-accent/10' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-semibold text-ink-muted w-6 shrink-0">#{s.originalRank}</span>
                      {s.player && (
                        <PlayerLink
                          playerId={s.player.id}
                          name={s.player.full_name}
                          avatarUrl={s.player.avatar_url}
                          subtitle={s.team?.name}
                        />
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-display font-bold text-accent-text tabular-nums">
                        {s.wickets}/{s.runs_conceded ?? 0}
                      </div>
                      <div className="text-[11px] text-ink-muted tabular-nums">{s.oversDisplay} ov</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-line text-xs text-ink-muted">
                    <div className="flex items-center gap-2">
                      <CategoryPill category={s.category?.name} />
                      <span className="truncate">{s.season?.display_name}</span>
                    </div>
                    <div className="tabular-nums shrink-0">
                      {s.maidens ?? 0} Mdn · Econ {formatDecimal(s.econ)}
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
                        <SortableHeader label="Bowler" colKey="name" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('name')} align="left" />
                      </th>
                      <th className="py-3.5 px-3 text-left font-semibold">
                        <SortableHeader label="Season" colKey="season" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('season')} align="left" />
                      </th>
                      <th className="py-3.5 px-3 text-left font-semibold">
                        <SortableHeader label="Division" colKey="division" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('division')} align="left" />
                      </th>
                      <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('figures') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="Figures" colKey="figures" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('figures')} />
                      </th>
                      <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('overs') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="Overs" colKey="overs" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('overs')} />
                      </th>
                      <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('maidens') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="Maidens" colKey="maidens" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('maidens')} />
                      </th>
                      <th className={`py-3.5 px-4 text-right font-semibold ${activeHighlightCols.has('econ') ? 'bg-accent/10' : ''}`}>
                        <SortableHeader label="Econ" colKey="econ" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('econ')} />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {bestSpells.map((s) => (
                      <tr
                        key={s.id}
                        className={`group/row hover:bg-surface-hover transition-colors duration-200 ${
                          s.isLivePinned ? 'bg-accent/10' : ''
                        }`}
                      >
                        <td
                          className="py-3 px-4 font-mono text-ink-muted sticky left-0 z-10 bg-surface group-hover/row:bg-surface-hover"
                          style={s.isLivePinned ? liveStickyStyle : undefined}
                        >
                          {s.originalRank}
                        </td>
                        <td
                          className="py-3 px-3 sticky left-12 z-10 bg-surface group-hover/row:bg-surface-hover border-r border-line/60"
                          style={s.isLivePinned ? liveStickyStyle : undefined}
                        >
                          {s.player && (
                            <PlayerLink
                              playerId={s.player.id}
                              name={s.player.full_name}
                              avatarUrl={s.player.avatar_url}
                              subtitle={s.team?.name}
                            />
                          )}
                        </td>
                        <td className="py-3 px-3 text-ink-muted whitespace-nowrap">{s.season?.display_name}</td>
                        <td className="py-3 px-3"><CategoryPill category={s.category?.name} /></td>
                        <td className={`py-3 px-3 text-right tabular-nums font-bold text-accent-text ${activeHighlightCols.has('figures') ? 'bg-accent/5' : ''}`}>
                          {s.wickets}/{s.runs_conceded ?? 0}
                        </td>
                        <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('overs') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{s.oversDisplay}</td>
                        <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('maidens') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{s.maidens ?? 0}</td>
                        <td className={`py-3 px-4 text-right tabular-nums text-ink ${activeHighlightCols.has('econ') ? 'bg-accent/5 font-bold text-accent-text' : ''}`}>{formatDecimal(s.econ)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )
      ) : rankedBowlers.length === 0 ? (
        <EmptyState description="Try adjusting the minimum overs qualification or active filters." />
      ) : (
        <>
          {/* Mobile Cards (< sm) */}
          <div className="sm:hidden space-y-3">
            {rankedBowlers.map((p) => {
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
                      <div className="text-[10px] uppercase text-ink-muted">Wkts</div>
                      <div className="font-bold text-ink tabular-nums">{p.wickets}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">BBI</div>
                      <div className="font-semibold text-accent-text tabular-nums">{p.bestBowlingDisplay}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">Econ</div>
                      <div className="font-semibold text-ink tabular-nums">{formatDecimal(p.economy)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-ink-muted">Avg</div>
                      <div className="font-semibold text-ink tabular-nums">{formatDecimal(p.bowlingAvg)}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-ink-muted tabular-nums pt-1">
                    <span>{p.matches} Mat · {p.bowlingInnings} Inn · {p.oversDisplay} Ov</span>
                    <span>{p.runsConceded} RC · {p.maidens} Mdn · SR {formatDecimal(p.bowlingSR, 1)}</span>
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
                  <tr className="align-top">
                    <th className="py-3.5 px-4 text-left font-semibold sticky left-0 z-10 bg-surface-muted w-12 min-w-[3rem]">#</th>
                    <th className="py-3.5 px-3 text-left font-semibold sticky left-12 z-10 bg-surface-muted border-r border-line/60 min-w-[165px]">
                      <SortableHeader label="Bowler" colKey="name" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('name')} align="left" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('matches') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Mat" colKey="matches" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('matches')} title="Matches Played" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('bowlingInnings') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Inn" colKey="bowlingInnings" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('bowlingInnings')} title="Bowling Innings" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('overs') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Overs" colKey="overs" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('overs')} title="Total Overs Bowled" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('runsConceded') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Runs" colKey="runsConceded" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('runsConceded')} title="Runs Conceded" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('wickets') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Wkts" colKey="wickets" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('wickets')} title="Total Wickets Taken" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('bbi') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="BBI" colKey="bbi" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('bbi')} title="Best Bowling in an Innings (Wickets / Runs Conceded)" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('bowlingAvg') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Avg" colKey="bowlingAvg" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('bowlingAvg')} title="Bowling Average (Runs Conceded / Wickets)" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('economy') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Econ" colKey="economy" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('economy')} title="Economy Rate (Runs per Over)" />
                    </th>
                    <th className={`py-3.5 px-3 text-right font-semibold ${activeHighlightCols.has('bowlingSR') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="SR" colKey="bowlingSR" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('bowlingSR')} title="Bowling Strike Rate (Balls per Wicket)" />
                    </th>
                    <th className={`py-3.5 px-4 text-right font-semibold ${activeHighlightCols.has('maidens') ? 'bg-accent/10' : ''}`}>
                      <SortableHeader label="Maidens" colKey="maidens" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} highlighted={activeHighlightCols.has('maidens')} title="Maiden Overs Bowled" />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rankedBowlers.map((p) => (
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
                      <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('matches') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{p.matches}</td>
                      <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('bowlingInnings') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{p.bowlingInnings}</td>
                      <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('overs') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{p.oversDisplay}</td>
                      <td className={`py-3 px-3 text-right tabular-nums text-ink-muted ${activeHighlightCols.has('runsConceded') ? 'bg-accent/5 font-semibold text-ink' : ''}`}>{p.runsConceded}</td>
                      <td className={`py-3 px-3 text-right tabular-nums font-bold ${activeHighlightCols.has('wickets') ? 'bg-accent/5 text-accent-text' : 'text-ink'}`}>{p.wickets}</td>
                      <td className={`py-3 px-3 text-right tabular-nums font-medium text-accent-text ${activeHighlightCols.has('bbi') ? 'bg-accent/5 font-bold' : ''}`}>{p.bestBowlingDisplay}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${activeHighlightCols.has('bowlingAvg') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink'}`}>{formatDecimal(p.bowlingAvg)}</td>
                      <td className={`py-3 px-3 text-right tabular-nums font-medium ${activeHighlightCols.has('economy') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink'}`}>{formatDecimal(p.economy)}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${activeHighlightCols.has('bowlingSR') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink-muted'}`}>{formatDecimal(p.bowlingSR, 1)}</td>
                      <td className={`py-3 px-4 text-right tabular-nums ${activeHighlightCols.has('maidens') ? 'bg-accent/5 font-bold text-accent-text' : 'text-ink'}`}>{p.maidens}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2.5 border-t border-line bg-surface-muted/50 text-xs text-ink-muted flex flex-wrap items-center gap-x-4 gap-y-1">
              <span><strong className="text-ink">BBI</strong>: Best Bowling in an Innings (Wickets/Runs Conceded)</span>
              <span><strong className="text-ink">SR</strong>: Balls per Wicket</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
