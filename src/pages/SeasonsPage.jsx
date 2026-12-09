import React, { useMemo, useState } from 'react';
import { Trophy, Info, Search, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { useCricketData } from '../context/DataContext';
import { useFilters } from '../context/FilterContext';
import { aggregatePlayerStats, formatDecimal } from '../lib/cricketStats';
import { compareSeasonsNewestFirst } from '../lib/seasonUtils';
import {
  PlayerLink,
  TeamBadge,
  CategoryPill,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

export function SeasonsPage() {
  const { loading, error, reload, seasons, categories, stats, matches, memberships, standings, maps } = useCricketData();
  const { categoryId, setCategoryId } = useFilters();

  const [selectedSeasonId, setSelectedSeasonId] = useState('all-time');
  const [performerSearch, setPerformerSearch] = useState('');
  const [sortBy, setSortBy] = useState('runs');
  const [sortDir, setSortDir] = useState('desc');

  const handleSort = (key) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      setSortDir(key === 'name' || key === 'economy' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key) => {
    if (sortBy !== key) return <ArrowUpDown className="w-3 h-3 opacity-45 inline ml-1" />;
    return sortDir === 'asc'
      ? <ArrowUp className="w-3 h-3 text-accent-text inline ml-1" />
      : <ArrowDown className="w-3 h-3 text-accent-text inline ml-1" />;
  };

  const seasonCards = useMemo(() => {
    return [...seasons].sort(compareSeasonsNewestFirst).map((s) => {
      const sStats = stats.filter(
        (r) => r.season_id === s.id && (categoryId === 'all' || r.category_id === categoryId)
      );
      const sMatches = matches.filter(
        (m) => m.season_id === s.id && (categoryId === 'all' || m.category_id === categoryId)
      );
      const sMem = memberships.filter(
        (m) => m.season_id === s.id && (categoryId === 'all' || m.category_id === categoryId)
      );

      const agg = aggregatePlayerStats(sStats, maps.playersMap, maps.teamsMap, maps.seasonsMap, maps.categoriesMap, sMem);
      const topBatter = [...agg].filter((p) => p.runs > 0).sort((a, b) => b.runs - a.runs)[0] || null;
      const topBowler = [...agg].filter((p) => p.wickets > 0).sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99))[0] || null;

      const teamIds = [...new Set([...sMem.map((m) => m.team_id), ...sStats.map((r) => r.team_id)].filter(Boolean))];
      const catIds = [...new Set(sStats.map((r) => r.category_id).filter(Boolean))];
      const totalRuns = sStats.reduce((sum, r) => sum + (r.runs ?? 0), 0);
      const totalWickets = sStats.reduce((sum, r) => sum + (r.wickets ?? 0), 0);

      const bestInnings = [...sStats]
        .filter((r) => r.runs !== null)
        .sort((a, b) => b.runs - a.runs)[0] || null;

      const bestBowling = [...sStats]
        .filter((r) => (r.wickets ?? 0) > 0)
        .sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || (a.runs_conceded ?? 999) - (b.runs_conceded ?? 999))[0] || null;

      return {
        season: s,
        teams: teamIds.map((id) => maps.teamsMap.get(id)).filter(Boolean),
        categories: catIds.map((id) => maps.categoriesMap.get(id)).filter(Boolean),
        playerCount: agg.length,
        matchCount: sMatches.length,
        totalRuns,
        totalWickets,
        topBatter,
        topBowler,
        bestInnings,
        bestBowling,
        agg,
      };
    });
  }, [seasons, stats, matches, memberships, categoryId, maps]);

  const allTimeStats = useMemo(() => {
    const eligibleSeasonIds = new Set(seasons.filter((s) => s.is_all_time_eligible).map((s) => s.id));
    const filtered = stats.filter(
      (r) => eligibleSeasonIds.has(r.season_id) && (categoryId === 'all' || r.category_id === categoryId)
    );
    const filteredMem = memberships.filter(
      (m) => eligibleSeasonIds.has(m.season_id) && (categoryId === 'all' || m.category_id === categoryId)
    );
    const agg = aggregatePlayerStats(filtered, maps.playersMap, maps.teamsMap, maps.seasonsMap, maps.categoriesMap, filteredMem);
    return {
      agg,
      topBatters: [...agg].filter((p) => p.runs > 0).sort((a, b) => b.runs - a.runs).slice(0, 10),
      topBowlers: [...agg].filter((p) => p.wickets > 0).sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99)).slice(0, 10),
      totalRuns: filtered.reduce((sum, r) => sum + (r.runs ?? 0), 0),
      totalWickets: filtered.reduce((sum, r) => sum + (r.wickets ?? 0), 0),
      matchCount: matches.filter((m) => eligibleSeasonIds.has(m.season_id) && (categoryId === 'all' || m.category_id === categoryId)).length,
    };
  }, [seasons, stats, memberships, matches, categoryId, maps]);

  const activeSeasonCard = seasonCards.find((c) => c.season.id === selectedSeasonId) || null;

  const groupedStandings = useMemo(() => {
    const rows = standings.filter(
      (st) => st.season_id === selectedSeasonId && (categoryId === 'all' || st.category_id === categoryId)
    );
    const byDivision = new Map();
    for (const st of rows) {
      const key = st.category_id || 'general';
      if (!byDivision.has(key)) {
        byDivision.set(key, {
          category: maps.categoriesMap.get(st.category_id) || null,
          rows: [],
        });
      }
      byDivision.get(key).rows.push(st);
    }
    return [...byDivision.values()]
      .map((grp) => ({
        ...grp,
        rows: [...grp.rows].sort((a, b) => (a.position ?? 99) - (b.position ?? 99)),
      }))
      .sort((a, b) => (a.category?.name || '').localeCompare(b.category?.name || ''));
  }, [standings, selectedSeasonId, categoryId, maps.categoriesMap]);

  const sortedPerformers = useMemo(() => {
    if (!activeSeasonCard) return [];
    const q = performerSearch.trim().toLowerCase();
    const list = activeSeasonCard.agg.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.categoryName || '').toLowerCase().includes(q)
      );
    });
    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return mult * a.name.localeCompare(b.name);
        case 'matches':
          return mult * (a.matches - b.matches);
        case 'hs':
          return mult * ((a.highestScore ?? -1) - (b.highestScore ?? -1));
        case 'sr':
          return mult * ((a.strikeRate ?? -1) - (b.strikeRate ?? -1));
        case 'wickets':
          return mult * (a.wickets - b.wickets);
        case 'economy': {
          const ea = a.economy ?? (sortDir === 'asc' ? 9999 : -1);
          const eb = b.economy ?? (sortDir === 'asc' ? 9999 : -1);
          return mult * (ea - eb);
        }
        case 'catches':
          return mult * (a.catches - b.catches);
        case 'runs':
        default:
          return mult * (a.runs - b.runs) || (b.wickets - a.wickets);
      }
    });
  }, [activeSeasonCard, performerSearch, sortBy, sortDir]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
            Tournament Archives
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
            Seasons &amp; All-Time History
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Explore every tournament edition independently or switch to the All-Time combined leaderboard.
          </p>
        </div>

        {/* Category Filter Pills synced with FilterContext */}
        <div
          className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-surface border border-line self-start sm:self-auto"
          role="group"
          aria-label="Filter seasons by category"
        >
          <button
            type="button"
            onClick={() => setCategoryId('all')}
            aria-pressed={categoryId === 'all'}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              categoryId === 'all'
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
            }`}
          >
            All
          </button>
          {categories.map((cat) => {
            const active = categoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryId(cat.id)}
                aria-pressed={active}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-accent text-accent-contrast shadow-sm'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Season Selector Pills */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setSelectedSeasonId('all-time')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all flex items-center gap-2 ${
            selectedSeasonId === 'all-time'
              ? 'bg-accent text-accent-contrast shadow-sm'
              : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover'
          }`}
        >
          <Trophy className="w-4 h-4" />
          All-Time Combined
        </button>

        {seasonCards.map((sc) => (
          <button
            key={sc.season.id}
            onClick={() => setSelectedSeasonId(sc.season.id)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              selectedSeasonId === sc.season.id
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover'
            }`}
          >
            {sc.season.display_name} ({sc.season.year || '—'})
          </button>
        ))}
      </div>

      {selectedSeasonId === 'all-time' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {seasonCards.map((sc) => (
              <div
                key={sc.season.id}
                onClick={() => setSelectedSeasonId(sc.season.id)}
                className="analytics-card-hover p-5 cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-accent-text uppercase">
                        Year {sc.season.year || 'N/A'}
                      </span>
                      <h3 className="text-lg font-display font-bold text-ink mt-0.5">
                        {sc.season.display_name}
                      </h3>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      {sc.categories.map((c) => <CategoryPill key={c.id} category={c.name} />)}
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-center bg-surface-muted rounded-xl p-3 border border-line">
                    <div>
                      <div className="text-xs text-ink-muted">Matches</div>
                      <div className="text-sm font-bold text-ink tabular-nums">{sc.matchCount}</div>
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">Players</div>
                      <div className="text-sm font-bold text-ink tabular-nums">{sc.playerCount}</div>
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">Runs</div>
                      <div className="text-sm font-bold text-ink tabular-nums">{sc.totalRuns.toLocaleString('en-IN')}</div>
                    </div>
                  </div>
                </div>

                <div
                  className="mt-4 pt-3 border-t border-line space-y-2 text-sm"
                  onClick={(e) => e.stopPropagation()}
                >
                  {sc.topBatter && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-ink-muted shrink-0">Top Scorer:</span>
                      <div className="flex items-center gap-2 min-w-0">
                        <PlayerLink
                          playerId={sc.topBatter.playerId}
                          name={sc.topBatter.name}
                          avatarUrl={sc.topBatter.avatarUrl}
                          showAvatar={false}
                        />
                        <span className="text-xs font-bold text-accent-text tabular-nums shrink-0">
                          ({sc.topBatter.runs})
                        </span>
                      </div>
                    </div>
                  )}
                  {sc.topBowler && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-ink-muted shrink-0">Top Wickets:</span>
                      <div className="flex items-center gap-2 min-w-0">
                        <PlayerLink
                          playerId={sc.topBowler.playerId}
                          name={sc.topBowler.name}
                          avatarUrl={sc.topBowler.avatarUrl}
                          showAvatar={false}
                        />
                        <span className="text-xs font-bold text-ink tabular-nums shrink-0">
                          ({sc.topBowler.wickets})
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="analytics-card overflow-hidden">
              <div className="px-5 py-4 border-b border-line flex items-center justify-between">
                <h3 className="text-base font-display font-bold text-ink">All-Time Top Run Scorers</h3>
                <span className="text-xs text-ink-muted tabular-nums">{allTimeStats.totalRuns.toLocaleString('en-IN')} total runs</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                    <tr>
                      <th className="py-3 px-4 text-left">#</th>
                      <th className="py-3 px-3 text-left">Player</th>
                      <th className="py-3 px-3 text-right">Mat</th>
                      <th className="py-3 px-3 text-right">Runs</th>
                      <th className="py-3 px-4 text-right">Avg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {allTimeStats.topBatters.map((p, idx) => (
                      <tr key={p.playerId} className="hover:bg-surface-hover transition-colors">
                        <td className="py-3 px-4 font-mono text-ink-muted">{idx + 1}</td>
                        <td className="py-3 px-3"><PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} /></td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink">{p.matches}</td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-ink">{p.runs}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink-muted">{formatDecimal(p.battingAvg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="analytics-card overflow-hidden">
              <div className="px-5 py-4 border-b border-line flex items-center justify-between">
                <h3 className="text-base font-display font-bold text-ink">All-Time Top Wicket Takers</h3>
                <span className="text-xs text-ink-muted tabular-nums">{allTimeStats.totalWickets} total wickets</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                    <tr>
                      <th className="py-3 px-4 text-left">#</th>
                      <th className="py-3 px-3 text-left">Player</th>
                      <th className="py-3 px-3 text-right">Overs</th>
                      <th className="py-3 px-3 text-right">Wkts</th>
                      <th className="py-3 px-4 text-right">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {allTimeStats.topBowlers.map((p, idx) => (
                      <tr key={p.playerId} className="hover:bg-surface-hover transition-colors">
                        <td className="py-3 px-4 font-mono text-ink-muted">{idx + 1}</td>
                        <td className="py-3 px-3"><PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} /></td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink">{p.oversDisplay}</td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-ink">{p.wickets}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink-muted">{formatDecimal(p.economy)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : activeSeasonCard ? (
        <div className="space-y-6 animate-fade-in">
          <div className="analytics-card p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-ink">
                    {activeSeasonCard.season.display_name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-lg bg-surface-muted border border-line text-ink-muted text-xs font-semibold">
                    {activeSeasonCard.season.year}
                  </span>
                </div>
                {activeSeasonCard.season.notes && (
                  <p className="text-sm text-ink-muted mt-1">{activeSeasonCard.season.notes}</p>
                )}
                {activeSeasonCard.teams.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-ink-muted mr-1">Participating Teams:</span>
                    {activeSeasonCard.teams.map((t) => <TeamBadge key={t.id} team={t} size="xs" />)}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="px-3.5 py-2.5 rounded-xl bg-surface-muted border border-line">
                  <div className="text-xs text-ink-muted">Matches</div>
                  <div className="text-lg font-bold text-ink tabular-nums">{activeSeasonCard.matchCount}</div>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-surface-muted border border-line">
                  <div className="text-xs text-ink-muted">Players</div>
                  <div className="text-lg font-bold text-ink tabular-nums">{activeSeasonCard.playerCount}</div>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-surface-muted border border-line">
                  <div className="text-xs text-ink-muted">Runs</div>
                  <div className="text-lg font-bold text-ink tabular-nums">{activeSeasonCard.totalRuns}</div>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-surface-muted border border-line">
                  <div className="text-xs text-ink-muted">Wickets</div>
                  <div className="text-lg font-bold text-ink tabular-nums">{activeSeasonCard.totalWickets}</div>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-line grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
              {activeSeasonCard.topBatter && (
                <div className="p-3.5 rounded-xl bg-accent/10 border border-accent/30 space-y-2">
                  <div className="text-xs font-semibold uppercase text-accent-text">Top Run Scorer</div>
                  <PlayerLink
                    playerId={activeSeasonCard.topBatter.playerId}
                    name={activeSeasonCard.topBatter.name}
                    avatarUrl={activeSeasonCard.topBatter.avatarUrl}
                    subtitle={`${activeSeasonCard.topBatter.runs} runs • SR ${formatDecimal(activeSeasonCard.topBatter.strikeRate, 1)}`}
                  />
                </div>
              )}
              {activeSeasonCard.topBowler && (
                <div className="p-3.5 rounded-xl bg-surface-muted border border-line space-y-2">
                  <div className="text-xs font-semibold uppercase text-ink-muted">Top Wicket Taker</div>
                  <PlayerLink
                    playerId={activeSeasonCard.topBowler.playerId}
                    name={activeSeasonCard.topBowler.name}
                    avatarUrl={activeSeasonCard.topBowler.avatarUrl}
                    subtitle={`${activeSeasonCard.topBowler.wickets} wickets • Econ ${formatDecimal(activeSeasonCard.topBowler.economy)}`}
                  />
                </div>
              )}
              {activeSeasonCard.bestInnings && (() => {
                const p = maps.playersMap.get(activeSeasonCard.bestInnings.player_id);
                if (!p) return null;
                return (
                  <div className="p-3.5 rounded-xl bg-surface-muted border border-line space-y-2">
                    <div className="text-xs font-semibold uppercase text-ink-muted">Highest Score</div>
                    <PlayerLink
                      playerId={p.id}
                      name={p.full_name}
                      avatarUrl={p.avatar_url}
                      subtitle={`${activeSeasonCard.bestInnings.runs}${activeSeasonCard.bestInnings.dismissed === false ? '*' : ''} (${activeSeasonCard.bestInnings.balls_faced ?? '?'}b)`}
                    />
                  </div>
                );
              })()}
              {activeSeasonCard.bestBowling && (() => {
                const p = maps.playersMap.get(activeSeasonCard.bestBowling.player_id);
                if (!p) return null;
                return (
                  <div className="p-3.5 rounded-xl bg-surface-muted border border-line space-y-2">
                    <div className="text-xs font-semibold uppercase text-ink-muted">Best Bowling</div>
                    <PlayerLink
                      playerId={p.id}
                      name={p.full_name}
                      avatarUrl={p.avatar_url}
                      subtitle={`${activeSeasonCard.bestBowling.wickets}/${activeSeasonCard.bestBowling.runs_conceded ?? 0} (${activeSeasonCard.bestBowling.overs_bowled_raw || '?'} ov)`}
                    />
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="analytics-card p-5 space-y-4">
            <h3 className="text-base font-display font-bold text-ink">Final Standings</h3>
            {groupedStandings.length === 0 ? (
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-ink-muted bg-surface-muted p-3.5 rounded-xl border border-line">
                <Info className="w-4 h-4 text-ink-muted shrink-0" />
                <span>
                  Final standings were not recorded in the historical Excel workbook for {activeSeasonCard.season.display_name}. Standings are never fabricated and can be added by an admin in Settings.
                </span>
              </div>
            ) : (
              <div className="space-y-5">
                {groupedStandings.map((grp, grpIdx) => (
                  <div key={grp.category?.id || grpIdx} className="space-y-2">
                    {grp.category && (
                      <div className="flex items-center gap-2">
                        <CategoryPill category={grp.category.name} />
                        <span className="text-xs font-medium text-ink-muted">Division Standings</span>
                      </div>
                    )}
                    <div className="overflow-x-auto border border-line rounded-xl">
                      <table className="w-full text-sm">
                        <thead className="bg-surface-muted text-ink-muted text-xs border-b border-line">
                          <tr>
                            <th className="py-2.5 px-3 text-left">Pos</th>
                            <th className="py-2.5 px-3 text-left">Team</th>
                            <th className="py-2.5 px-3 text-right">Mat</th>
                            <th className="py-2.5 px-3 text-right">W</th>
                            <th className="py-2.5 px-3 text-right">L</th>
                            <th className="py-2.5 px-3 text-right">Pts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {grp.rows.map((st) => (
                            <tr key={st.id} className="hover:bg-surface-hover transition-colors">
                              <td className="py-2.5 px-3 font-bold text-ink tabular-nums">{st.position}</td>
                              <td className="py-2.5 px-3">
                                <TeamBadge team={maps.teamsMap.get(st.team_id)} size="xs" />
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-ink">{st.matches_played}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-ink">{st.wins}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-ink">{st.losses}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums font-bold text-accent-text">{st.points}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="analytics-card overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-base font-display font-bold text-ink">
                All Performers — {activeSeasonCard.season.display_name} ({sortedPerformers.length})
              </h3>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={performerSearch}
                  onChange={(e) => setPerformerSearch(e.target.value)}
                  placeholder="Search player or division..."
                  className="h-9 w-full pl-9 pr-3 rounded-xl border border-line bg-surface text-sm text-ink"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                  <tr>
                    <th className="py-3 px-4 text-left">
                      <button type="button" onClick={() => handleSort('name')} className="font-semibold hover:text-ink inline-flex items-center">
                        Player {renderSortIcon('name')}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button type="button" onClick={() => handleSort('matches')} className="font-semibold hover:text-ink inline-flex items-center justify-end">
                        Mat {renderSortIcon('matches')}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button type="button" onClick={() => handleSort('runs')} className="font-semibold hover:text-ink inline-flex items-center justify-end">
                        Runs {renderSortIcon('runs')}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button type="button" onClick={() => handleSort('hs')} className="font-semibold hover:text-ink inline-flex items-center justify-end">
                        HS {renderSortIcon('hs')}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button type="button" onClick={() => handleSort('sr')} className="font-semibold hover:text-ink inline-flex items-center justify-end">
                        SR {renderSortIcon('sr')}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button type="button" onClick={() => handleSort('wickets')} className="font-semibold hover:text-ink inline-flex items-center justify-end">
                        Wkts {renderSortIcon('wickets')}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button type="button" onClick={() => handleSort('economy')} className="font-semibold hover:text-ink inline-flex items-center justify-end">
                        Econ {renderSortIcon('economy')}
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button type="button" onClick={() => handleSort('catches')} className="font-semibold hover:text-ink inline-flex items-center justify-end">
                        Catches {renderSortIcon('catches')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sortedPerformers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-sm text-ink-muted">
                        No performers match &ldquo;{performerSearch}&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    sortedPerformers.map((p) => (
                      <tr key={p.playerId} className="hover:bg-surface-hover transition-colors">
                        <td className="py-3 px-4">
                          <PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} subtitle={p.categoryName} />
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink">{p.matches}</td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-ink">{p.runs}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-accent-text font-medium">{p.highestScoreDisplay}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(p.strikeRate, 1)}</td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink">{p.wickets}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(p.economy)}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink">{p.catches}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState />
      )}
    </div>
  );
}
