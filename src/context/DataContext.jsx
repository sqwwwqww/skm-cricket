import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

const DataContext = createContext(null);

async function fetchAllRows(table, orderCol = null, ascending = true) {
  const pageSize = 1000;
  let from = 0;
  let all = [];
  while (true) {
    let q = supabase.from(table).select('*').range(from, from + pageSize - 1);
    if (orderCol) q = q.order(orderCol, { ascending });
    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

export function DataProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [session, setSession] = useState(null);

  const [categories, setCategories] = useState([]);
  const [seasons, setSeasons] = useState([]);
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [matches, setMatches] = useState([]);
  const [matchInnings, setMatchInnings] = useState([]);
  const [stats, setStats] = useState([]);
  const [flags, setFlags] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [importBatches, setImportBatches] = useState([]);
  const [standings, setStandings] = useState([]);
  const [userRoles, setUserRoles] = useState([]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data?.session || null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession || null);
    });
    return () => listener?.subscription?.unsubscribe();
  }, []);

  const loadAdminData = useCallback(async () => {
    try {
      const [flagsData, dupsData, batchesData] = await Promise.all([
        fetchAllRows('data_quality_flags', 'created_at', false),
        fetchAllRows('duplicate_player_candidates', 'similarity_score', false),
        fetchAllRows('import_batches', 'created_at', false),
      ]);
      setFlags(flagsData);
      setDuplicates(dupsData);
      setImportBatches(batchesData);
    } catch (err) {
      console.error('Error loading admin tables:', err);
    }
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [
        catsData,
        seasonsData,
        teamsData,
        playersData,
        membershipsData,
        matchesData,
        inningsData,
        statsData,
        standingsData,
        rolesData,
      ] = await Promise.all([
        fetchAllRows('categories', 'sort_order', true),
        fetchAllRows('seasons', 'year', true),
        fetchAllRows('teams', 'name', true),
        fetchAllRows('players', 'full_name', true),
        fetchAllRows('team_memberships'),
        fetchAllRows('matches', 'match_number', true),
        fetchAllRows('match_innings', 'innings_number', true),
        fetchAllRows('player_match_stats', 'source_row_number', true),
        fetchAllRows('season_standings', 'position', true),
        fetchAllRows('user_roles', 'created_at', true),
      ]);

      setCategories(catsData);
      setSeasons(seasonsData);
      setTeams(teamsData);
      setPlayers(playersData.filter((p) => !p.is_merged));
      setMemberships(membershipsData);
      setMatches(matchesData);
      setMatchInnings(inningsData);
      setStats(statsData);
      setStandings(standingsData);
      setUserRoles(rolesData);
    } catch (err) {
      console.error('Error loading Supabase data:', err);
      setError(err.message || 'Failed to fetch data from Supabase');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Fetch admin-only governance tables (910 flags, duplicates, import batches) ONLY when signed in
  useEffect(() => {
    if (session) {
      loadAdminData();
    } else {
      setFlags([]);
      setDuplicates([]);
      setImportBatches([]);
    }
  }, [session, loadAdminData]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  // Global Realtime subscriptions so live-scored runs/wickets update ALL dashboards & leaderboards automatically
  useEffect(() => {
    let debounceTimer = null;
    const triggerRefresh = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        loadAll(true);
      }, 300);
    };

    const channel = supabase
      .channel('skm-global-live-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'seasons' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_innings' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_match_stats' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, triggerRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_memberships' }, triggerRefresh)
      .subscribe();

    return () => {
      clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [loadAll]);

  const maps = useMemo(() => {
    const categoriesMap = new Map(categories.map((c) => [c.id, c]));
    const seasonsMap = new Map(seasons.map((s) => [s.id, s]));
    const teamsMap = new Map(teams.map((t) => [t.id, t]));
    const playersMap = new Map(players.map((p) => [p.id, p]));
    const matchesMap = new Map(matches.map((m) => [m.id, m]));
    return { categoriesMap, seasonsMap, teamsMap, playersMap, matchesMap };
  }, [categories, seasons, teams, players, matches]);

  // Live players tracking: ONLY currently selected Striker, Non-Striker & Current Bowler on crease
  const { livePlayerIds, liveBatterIds, liveBowlerIds, liveMatchIds } = useMemo(() => {
    const playerSet = new Set();
    const batterSet = new Set();
    const bowlerSet = new Set();
    const matchSet = new Set();
    const liveMatches = matches.filter((m) => m.status === 'live');
    if (liveMatches.length === 0) {
      return {
        livePlayerIds: playerSet,
        liveBatterIds: batterSet,
        liveBowlerIds: bowlerSet,
        liveMatchIds: matchSet,
      };
    }

    const liveMatchMap = new Map(liveMatches.map((m) => [m.id, m]));
    for (const m of liveMatches) matchSet.add(m.id);

    for (const inn of matchInnings) {
      const liveMatch = liveMatchMap.get(inn.match_id);
      if (!liveMatch || inn.is_completed) continue;
      if (liveMatch.current_innings_number && inn.innings_number !== liveMatch.current_innings_number) {
        continue;
      }
      if (inn.striker_id) {
        playerSet.add(inn.striker_id);
        batterSet.add(inn.striker_id);
      }
      if (inn.non_striker_id) {
        playerSet.add(inn.non_striker_id);
        batterSet.add(inn.non_striker_id);
      }
      if (inn.current_bowler_id) {
        playerSet.add(inn.current_bowler_id);
        bowlerSet.add(inn.current_bowler_id);
      }
    }
    return {
      livePlayerIds: playerSet,
      liveBatterIds: batterSet,
      liveBowlerIds: bowlerSet,
      liveMatchIds: matchSet,
    };
  }, [matches, matchInnings]);

  const liveMatchCount = useMemo(
    () => matches.filter((m) => m.status === 'live').length,
    [matches]
  );

  const currentUserRole = useMemo(() => {
    if (!session?.user?.email) return 'public';
    const found = userRoles.find(
      (r) => r.email.toLowerCase() === session.user.email.toLowerCase()
    );
    return found?.role || 'authenticated';
  }, [session, userRoles]);

  const openFlagsCount = useMemo(
    () => flags.filter((f) => f.status === 'open').length,
    [flags]
  );

  const pendingDuplicatesCount = useMemo(
    () => duplicates.filter((d) => d.status === 'pending').length,
    [duplicates]
  );

  return (
    <DataContext.Provider
      value={{
        loading,
        error,
        reload: async () => {
          await loadAll(false);
          if (session) await loadAdminData();
        },
        silentReload: async () => {
          await loadAll(true);
          if (session) await loadAdminData();
        },
        loadAdminData,
        session,
        currentUserRole,
        userRoles,
        categories,
        seasons,
        teams,
        players,
        memberships,
        matches,
        matchInnings,
        stats,
        flags,
        duplicates,
        importBatches,
        standings,
        maps,
        livePlayerIds,
        liveBatterIds,
        liveBowlerIds,
        liveMatchIds,
        liveMatchCount,
        openFlagsCount,
        pendingDuplicatesCount,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useCricketData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useCricketData must be used inside DataProvider');
  return ctx;
}
