import React, { useMemo } from 'react';
import { Filter, RotateCcw } from 'lucide-react';
import { useCricketData } from '../../context/DataContext';
import { useFilters } from '../../context/FilterContext';
import { compareSeasonsNewestFirst } from '../../lib/seasonUtils';

export function FilterBar({
  showPlayer = true,
  showMatch = true,
  showTeam = true,
  hideSeasonCategory = false,
}) {
  const { seasons, categories, teams, players, matches } = useCricketData();
  const {
    seasonId,
    setSeasonId,
    categoryId,
    setCategoryId,
    teamId,
    setTeamId,
    playerId,
    setPlayerId,
    matchId,
    setMatchId,
    resetFilters,
  } = useFilters();

  const sortedSeasons = useMemo(
    () => [...seasons].sort(compareSeasonsNewestFirst),
    [seasons]
  );

  const availableMatches = useMemo(
    () =>
      matches.filter((m) => {
        if (seasonId !== 'all' && m.season_id !== seasonId) return false;
        if (categoryId !== 'all' && m.category_id !== categoryId) return false;
        if (teamId !== 'all' && m.team_a_id !== teamId && m.team_b_id !== teamId) return false;
        return true;
      }),
    [matches, seasonId, categoryId, teamId]
  );

  const activeFilterCount = [
    !hideSeasonCategory && seasonId !== 'all',
    !hideSeasonCategory && categoryId !== 'all',
    showTeam && teamId !== 'all',
    showPlayer && playerId !== 'all',
    showMatch && matchId !== 'all',
  ].filter(Boolean).length;

  const hasAnyActiveFilter =
    seasonId !== 'all' ||
    categoryId !== 'all' ||
    teamId !== 'all' ||
    playerId !== 'all' ||
    matchId !== 'all';

  const selectCls =
    'h-10 w-full md:w-auto px-3 bg-surface-muted hover:bg-surface-hover border border-line rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors duration-200 cursor-pointer';
  const getSelectCls = (isActive, extra = '') =>
    `${selectCls} ${isActive ? 'border-accent ring-1 ring-accent/25' : ''} ${extra}`;

  return (
    <div className="analytics-card p-3.5 sm:p-4 space-y-3 animate-fade-in">
      {/* Header Row with anchored Reset button */}
      <div className="flex items-center justify-between gap-2 min-h-[28px]">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Filter className="w-4 h-4 text-accent-text shrink-0" />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--skm-badge-bg)] text-[var(--skm-badge-text)]">
              {activeFilterCount} active
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={resetFilters}
          disabled={!hasAnyActiveFilter}
          aria-label="Reset all filters"
          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors duration-200 shrink-0 ${
            hasAnyActiveFilter
              ? 'text-ink bg-surface-muted hover:bg-surface-hover border-line hover:border-line-strong cursor-pointer'
              : 'text-ink-muted/50 bg-transparent border-transparent cursor-default opacity-0 pointer-events-none'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </button>
      </div>

      {/* Responsive Filter Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:flex md:flex-wrap items-center gap-2.5">
        {!hideSeasonCategory && (
          <>
            {/* Season */}
            <select
              aria-label="Filter by season"
              value={seasonId}
              onChange={(e) => {
                setSeasonId(e.target.value);
                setMatchId('all');
              }}
              className={getSelectCls(seasonId !== 'all', 'md:max-w-[200px]')}
            >
              <option value="all">All Seasons</option>
              {sortedSeasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.display_name} ({s.year || 'N/A'})
                </option>
              ))}
            </select>

            {/* Category */}
            <select
              aria-label="Filter by category"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setMatchId('all');
              }}
              className={getSelectCls(categoryId !== 'all', 'md:max-w-[170px]')}
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id} disabled={!c.is_active}>
                  {c.name} {!c.is_active ? '(Inactive)' : ''}
                </option>
              ))}
            </select>
          </>
        )}

        {/* Team */}
        {showTeam && (
          <select
            aria-label="Filter by team"
            value={teamId}
            onChange={(e) => {
              setTeamId(e.target.value);
              setMatchId('all');
            }}
            className={getSelectCls(teamId !== 'all', 'md:max-w-[200px]')}
          >
            <option value="all">All Teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}

        {/* Player */}
        {showPlayer && (
          <select
            aria-label="Filter by player"
            value={playerId}
            onChange={(e) => setPlayerId(e.target.value)}
            className={getSelectCls(playerId !== 'all', 'md:max-w-[210px]')}
          >
            <option value="all">All Players</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
          </select>
        )}

        {/* Match */}
        {showMatch && (
          <select
            aria-label="Filter by match"
            value={matchId}
            onChange={(e) => setMatchId(e.target.value)}
            className={getSelectCls(matchId !== 'all', 'md:max-w-[260px]')}
          >
            <option value="all">All Matches ({availableMatches.length})</option>
            {availableMatches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
