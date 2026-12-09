import { useMemo } from 'react';
import { useCricketData } from '../context/DataContext';
import { useFilters } from '../context/FilterContext';
import { aggregatePlayerStats, computeSummaryKPIs } from '../lib/cricketStats';

export function useFilteredCricketData(overrides = {}) {
  const {
    categories,
    seasons,
    teams,
    players,
    memberships,
    matches,
    stats,
    maps,
  } = useCricketData();

  const filters = useFilters();
  const seasonId = overrides.seasonId ?? filters.seasonId;
  const categoryId = overrides.categoryId ?? filters.categoryId;
  const teamId = overrides.teamId ?? filters.teamId;
  const playerId = overrides.playerId ?? filters.playerId;
  const matchId = overrides.matchId ?? filters.matchId;

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (seasonId !== 'all' && m.season_id !== seasonId) return false;
      if (categoryId !== 'all' && m.category_id !== categoryId) return false;
      if (teamId !== 'all' && m.team_a_id !== teamId && m.team_b_id !== teamId) return false;
      if (matchId !== 'all' && m.id !== matchId) return false;
      return true;
    });
  }, [matches, seasonId, categoryId, teamId, matchId]);

  const filteredStats = useMemo(() => {
    return stats.filter((s) => {
      if (seasonId !== 'all' && s.season_id !== seasonId) return false;
      if (categoryId !== 'all' && s.category_id !== categoryId) return false;
      if (teamId !== 'all' && s.team_id !== teamId) return false;
      if (playerId !== 'all' && s.player_id !== playerId) return false;
      if (matchId !== 'all' && s.match_id !== matchId) return false;
      return true;
    });
  }, [stats, seasonId, categoryId, teamId, playerId, matchId]);

  const filteredMemberships = useMemo(() => {
    return memberships.filter((m) => {
      if (seasonId !== 'all' && m.season_id !== seasonId) return false;
      if (categoryId !== 'all' && m.category_id !== categoryId) return false;
      if (teamId !== 'all' && m.team_id !== teamId) return false;
      if (playerId !== 'all' && m.player_id !== playerId) return false;
      return true;
    });
  }, [memberships, seasonId, categoryId, teamId, playerId]);

  const eligibleRegisteredPlayers = useMemo(() => {
    // Only pull unattached registered players when not scoped to a specific season, team, or match
    if (seasonId !== 'all' || teamId !== 'all' || matchId !== 'all') return [];
    return players.filter((p) => {
      if (categoryId !== 'all' && p.category_id !== categoryId) return false;
      if (playerId !== 'all' && p.id !== playerId) return false;
      return true;
    });
  }, [players, seasonId, teamId, matchId, categoryId, playerId]);

  const effectiveMemberships = useMemo(
    () => (matchId === 'all' ? filteredMemberships : []),
    [filteredMemberships, matchId]
  );

  const aggregatedPlayers = useMemo(() => {
    return aggregatePlayerStats(
      filteredStats,
      maps.playersMap,
      maps.teamsMap,
      maps.seasonsMap,
      maps.categoriesMap,
      effectiveMemberships,
      eligibleRegisteredPlayers
    );
  }, [filteredStats, maps, effectiveMemberships, eligibleRegisteredPlayers]);

  const kpis = useMemo(() => {
    const includeRegistered = seasonId === 'all' && teamId === 'all' && matchId === 'all';
    return computeSummaryKPIs(
      filteredStats,
      filteredMatches,
      eligibleRegisteredPlayers,
      effectiveMemberships,
      includeRegistered
    );
  }, [filteredStats, filteredMatches, eligibleRegisteredPlayers, effectiveMemberships, seasonId, teamId, matchId]);

  return {
    categories,
    seasons,
    teams,
    players,
    filteredMatches,
    filteredStats,
    filteredMemberships,
    aggregatedPlayers,
    kpis,
    maps,
  };
}

