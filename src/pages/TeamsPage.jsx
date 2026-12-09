import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { Info, Users, UserPlus, CheckCircle2, X, Search, Lock, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useCricketData } from '../context/DataContext';
import { useFilters } from '../context/FilterContext';
import { aggregatePlayerStats, formatDecimal } from '../lib/cricketStats';
import {
  compareSeasonsNewestFirst,
  createOrValidateNewSeason,
  isActiveOrUpcomingSeason,
} from '../lib/seasonUtils';
import { FilterBar } from '../components/ui/FilterBar';
import { SeasonSelectorWithCreate } from '../components/ui/SeasonSelectorWithCreate';
import {
  PlayerLink,
  CategoryPill,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';
import { ModalPortal } from '../components/ui/ModalPortal';

function TeamCrest({ team, size = 'md' }) {
  const color = team?.primary_color || 'var(--skm-accent)';
  const sz = size === 'lg' ? 'w-16 h-16 text-lg rounded-2xl' : 'w-12 h-12 text-sm rounded-xl';
  if (team?.logo_url) {
    return (
      <img
        src={team.logo_url}
        alt={team.name || 'Team logo'}
        className={`${sz} object-contain shrink-0 drop-shadow-sm`}
      />
    );
  }
  return (
    <div
      className={`${sz} font-display font-extrabold text-white flex items-center justify-center shadow-sm shrink-0`}
      style={{ background: `linear-gradient(135deg, ${color}, ${team?.secondary_color || 'var(--skm-primary)'})` }}
    >
      {team?.short_code || team?.name?.slice(0, 3).toUpperCase() || 'TM'}
    </div>
  );
}

export function TeamsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    loading,
    error,
    reload,
    session,
    teams,
    seasons,
    categories,
    players,
    stats,
    matches,
    memberships,
    maps,
  } = useCricketData();
  const { seasonId, categoryId } = useFilters();

  const urlTeamId = searchParams.get('team');
  const [selectedTeamId, setSelectedTeamId] = useState(urlTeamId || '');

  // Season Squad Builder modal ("Add / Manage Season Squad")
  const [squadModalOpen, setSquadModalOpen] = useState(false);
  const [sqSeasonId, setSqSeasonId] = useState('');
  const [sqNewSeasonName, setSqNewSeasonName] = useState('');
  const [sqNewSeasonYear, setSqNewSeasonYear] = useState(() => String(new Date().getFullYear()));
  const [sqCreatingSeason, setSqCreatingSeason] = useState(false);
  const [sqCategoryId, setSqCategoryId] = useState('');
  const [sqSearch, setSqSearch] = useState('');
  const [sqTeamFilter, setSqTeamFilter] = useState('all'); // 'all' | 'unassigned' | teamId
  const [sqAssignments, setSqAssignments] = useState({}); // playerId -> teamId
  const [perfSearch, setPerfSearch] = useState('');
  const [perfSortBy, setPerfSortBy] = useState('runs');
  const [perfSortDir, setPerfSortDir] = useState('desc');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerTeamId, setNewPlayerTeamId] = useState('');
  const [sqBusy, setSqBusy] = useState(false);
  const [sqMsg, setSqMsg] = useState(null);
  const loadedSquadKeyRef = useRef('');
  const wasSquadModalOpenRef = useRef(false);

  const activeSeasons = useMemo(
    () => seasons.filter(isActiveOrUpcomingSeason).sort(compareSeasonsNewestFirst),
    [seasons]
  );

  useEffect(() => {
    if (urlTeamId && urlTeamId !== selectedTeamId) {
      setSelectedTeamId(urlTeamId);
    } else if (!selectedTeamId && teams.length > 0) {
      setSelectedTeamId(teams[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTeamId, teams]);

  // Initialize modal season/category (only clear message when modal freshly opens)
  useEffect(() => {
    if (squadModalOpen) {
      if (!wasSquadModalOpenRef.current) {
        setSqMsg(null);
        setSqTeamFilter('all');
      }
      wasSquadModalOpenRef.current = true;
      if (activeSeasons.length > 0) {
        if (!sqSeasonId || !activeSeasons.some((s) => s.id === sqSeasonId)) {
          const fallback = activeSeasons.some((s) => s.id === seasonId)
            ? seasonId
            : activeSeasons[0].id;
          setSqSeasonId(fallback);
        }
      } else if (sqSeasonId) {
        setSqSeasonId('');
      }
      const activeCats = categories.filter((c) => c.is_active);
      if (!sqCategoryId && activeCats.length > 0) {
        setSqCategoryId(categoryId !== 'all' ? categoryId : activeCats[0].id);
      }
      if (!newPlayerTeamId && teams.length > 0) {
        setNewPlayerTeamId(teams[0].id);
      }
    } else {
      wasSquadModalOpenRef.current = false;
      loadedSquadKeyRef.current = '';
    }
  }, [squadModalOpen, activeSeasons, categories, teams, seasonId, categoryId, sqSeasonId, sqCategoryId, newPlayerTeamId]);

  useEffect(() => {
    if (!squadModalOpen) return;
    if (!sqSeasonId || !sqCategoryId) {
      loadedSquadKeyRef.current = '';
      setSqAssignments({});
      return;
    }
    const key = `${sqSeasonId}|${sqCategoryId}`;
    if (loadedSquadKeyRef.current === key) return;
    loadedSquadKeyRef.current = key;
    const map = {};
    for (const m of memberships) {
      if (m.season_id === sqSeasonId && m.category_id === sqCategoryId) {
        map[m.player_id] = m.team_id;
      }
    }
    setSqAssignments(map);
  }, [squadModalOpen, sqSeasonId, sqCategoryId, memberships]);

  const handleAssignPlayer = (playerId, teamId) => {
    setSqAssignments((prev) => {
      const next = { ...prev };
      if (!teamId || next[playerId] === teamId) {
        delete next[playerId];
      } else {
        next[playerId] = teamId;
      }
      return next;
    });
  };

  // Register a brand-new player (or reuse existing player with same normalized name!) and immediately assign to selected team
  const handleQuickAddPlayer = async (e) => {
    e.preventDefault();
    if (!session) {
      setSqMsg({ type: 'error', text: 'Please sign in in Settings to register players.' });
      return;
    }
    const cleaned = newPlayerName.trim().replace(/\s+/g, ' ');
    if (!cleaned) return;
    const norm = cleaned.toLowerCase();

    setSqBusy(true);
    setSqMsg(null);
    try {
      let targetSeasonId = sqSeasonId;
      const usingDraftSeason = (sqCreatingSeason || activeSeasons.length === 0) && sqNewSeasonName.trim();
      if (!targetSeasonId && usingDraftSeason) {
        const createdSeason = await createOrValidateNewSeason({
          name: sqNewSeasonName,
          year: sqNewSeasonYear,
          existingSeasons: seasons,
        });
        targetSeasonId = createdSeason.id;
        setSqSeasonId(createdSeason.id);
        setSqNewSeasonName('');
        setSqCreatingSeason(false);
        loadedSquadKeyRef.current = `${createdSeason.id}|${sqCategoryId}`;
      }

      const existing =
        players.find((p) => p.normalized_name === norm && p.category_id === sqCategoryId) ||
        players.find((p) => p.normalized_name === norm);
      let playerObj = existing;
      if (!playerObj) {
        const { data: created, error: pErr } = await supabase
          .from('players')
          .insert({
            full_name: cleaned,
            normalized_name: norm,
            category_id: sqCategoryId,
            source_origin: 'manual',
          })
          .select()
          .single();
        if (pErr) throw pErr;
        playerObj = created;
      }

      if (newPlayerTeamId) {
        setSqAssignments((prev) => ({ ...prev, [playerObj.id]: newPlayerTeamId }));

        if (targetSeasonId && sqCategoryId) {
          await supabase
            .from('team_memberships')
            .delete()
            .eq('season_id', targetSeasonId)
            .eq('category_id', sqCategoryId)
            .eq('player_id', playerObj.id);

          const { error: memErr } = await supabase.from('team_memberships').insert({
            season_id: targetSeasonId,
            category_id: sqCategoryId,
            team_id: newPlayerTeamId,
            player_id: playerObj.id,
            role: 'player',
            source_sheet: 'Squad Builder',
          });
          if (memErr) throw memErr;

          const upcomingSeasonMatches = matches.filter(
            (m) =>
              m.season_id === targetSeasonId &&
              m.category_id === sqCategoryId &&
              (m.status === 'upcoming' || m.status === 'scheduled') &&
              (m.team_a_id === newPlayerTeamId || m.team_b_id === newPlayerTeamId)
          );
          for (const um of upcomingSeasonMatches) {
            await supabase.from('match_players').upsert(
              {
                match_id: um.id,
                team_id: newPlayerTeamId,
                player_id: playerObj.id,
                is_playing_xi: true,
              },
              { onConflict: 'match_id,player_id' }
            );
          }
        }
      }

      const teamName = maps.teamsMap.get(newPlayerTeamId)?.name || 'selected team';
      setNewPlayerName('');
      await reload();
      setSqMsg({
        type: 'success',
        text: existing
          ? `Found existing player "${existing.full_name}" and added to ${teamName}.`
          : `Registered new player "${playerObj.full_name}" and added to ${teamName}.`,
      });
    } catch (err) {
      setSqMsg({ type: 'error', text: err.message });
    } finally {
      setSqBusy(false);
    }
  };

  const handleSaveSeasonSquads = async () => {
    if (!session) {
      setSqMsg({ type: 'error', text: 'Please sign in in Settings to save squad rosters.' });
      return;
    }
    const usingDraftSeason = (sqCreatingSeason || activeSeasons.length === 0) && sqNewSeasonName.trim();
    if (!sqSeasonId && !usingDraftSeason) {
      setSqMsg({ type: 'error', text: 'Please enter and add a new season (e.g. SKM-3) first.' });
      return;
    }
    setSqBusy(true);
    setSqMsg(null);
    try {
      let targetSeasonId = sqSeasonId;
      if (usingDraftSeason || !targetSeasonId) {
        const createdSeason = await createOrValidateNewSeason({
          name: sqNewSeasonName,
          year: sqNewSeasonYear,
          existingSeasons: seasons,
        });
        targetSeasonId = createdSeason.id;
        setSqSeasonId(createdSeason.id);
        setSqNewSeasonName('');
        setSqCreatingSeason(false);
        loadedSquadKeyRef.current = `${createdSeason.id}|${sqCategoryId}`;
      }

      // Replace memberships for this (season_id, category_id)
      const { error: delErr } = await supabase
        .from('team_memberships')
        .delete()
        .eq('season_id', targetSeasonId)
        .eq('category_id', sqCategoryId);
      if (delErr) throw delErr;

      const rows = Object.entries(sqAssignments).map(([playerId, teamId]) => ({
        season_id: targetSeasonId,
        category_id: sqCategoryId,
        team_id: teamId,
        player_id: playerId,
        role: 'player',
        source_sheet: 'Squad Builder',
      }));

      if (rows.length > 0) {
        const { error: insErr } = await supabase.from('team_memberships').insert(rows);
        if (insErr) throw insErr;
      }

      // Sync match_players for any upcoming/scheduled matches in this season & category
      const upcomingSeasonMatches = matches.filter(
        (m) =>
          m.season_id === targetSeasonId &&
          m.category_id === sqCategoryId &&
          (m.status === 'upcoming' || m.status === 'scheduled')
      );
      for (const um of upcomingSeasonMatches) {
        const mpRows = rows
          .filter((r) => r.team_id === um.team_a_id || r.team_id === um.team_b_id)
          .map((r, idx) => ({
            match_id: um.id,
            team_id: r.team_id,
            player_id: r.player_id,
            is_playing_xi: true,
            batting_order: idx + 1,
          }));
        if (mpRows.length > 0) {
          await supabase.from('match_players').upsert(mpRows, { onConflict: 'match_id,player_id' });
        }
      }

      await reload();
      setSqMsg({ type: 'success', text: `Saved ${rows.length} squad assignments for this season & division.` });
    } catch (err) {
      setSqMsg({ type: 'error', text: err.message });
    } finally {
      setSqBusy(false);
    }
  };

  const teamSummaries = useMemo(() => {
    return teams.map((team) => {
      const tStats = stats.filter(
        (s) =>
          s.team_id === team.id &&
          (seasonId === 'all' || s.season_id === seasonId) &&
          (categoryId === 'all' || s.category_id === categoryId)
      );
      const tMatches = matches.filter(
        (m) =>
          (m.team_a_id === team.id || m.team_b_id === team.id) &&
          (seasonId === 'all' || m.season_id === seasonId) &&
          (categoryId === 'all' || m.category_id === categoryId)
      );
      const tMem = memberships.filter(
        (m) =>
          m.team_id === team.id &&
          (seasonId === 'all' || m.season_id === seasonId) &&
          (categoryId === 'all' || m.category_id === categoryId)
      );

      const wins = tMatches.filter((m) => m.winner_team_id === team.id).length;
      const losses = tMatches.filter((m) => m.winner_team_id && m.winner_team_id !== team.id).length;
      const totalRuns = tStats.reduce((sum, r) => sum + (r.runs ?? 0), 0);
      const totalWickets = tStats.reduce((sum, r) => sum + (r.wickets ?? 0), 0);
      const seasonIds = [...new Set([...tMem.map((m) => m.season_id), ...tStats.map((s) => s.season_id)])];
      const uniquePlayers = new Set([...tMem.map((m) => m.player_id), ...tStats.map((s) => s.player_id)]);

      return {
        team,
        matchesPlayed: tMatches.length,
        wins,
        losses,
        hasResults: wins + losses > 0,
        totalRuns,
        totalWickets,
        playerCount: uniquePlayers.size,
        seasons: seasonIds
          .map((id) => maps.seasonsMap.get(id))
          .filter(Boolean)
          .sort(compareSeasonsNewestFirst),
        tStats,
        tMem,
      };
    });
  }, [teams, stats, matches, memberships, seasonId, categoryId, maps]);

  const activeSummary =
    teamSummaries.find((ts) => ts.team.id === selectedTeamId) || teamSummaries[0] || null;

  const activeSquadStats = useMemo(() => {
    if (!activeSummary) return [];
    return aggregatePlayerStats(
      activeSummary.tStats,
      maps.playersMap,
      maps.teamsMap,
      maps.seasonsMap,
      maps.categoriesMap,
      activeSummary.tMem
    ).sort((a, b) => b.runs - a.runs || b.wickets - a.wickets);
  }, [activeSummary, maps]);

  const topBatter = useMemo(
    () => [...activeSquadStats].sort((a, b) => b.runs - a.runs)[0] || null,
    [activeSquadStats]
  );
  const topBowler = useMemo(
    () => [...activeSquadStats].sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99))[0] || null,
    [activeSquadStats]
  );

  const seasonalRosters = useMemo(() => {
    if (!activeSummary) return [];
    const groups = new Map();
    for (const m of activeSummary.tMem) {
      const key = `${m.season_id}|${m.category_id}`;
      if (!groups.has(key)) {
        groups.set(key, {
          season: maps.seasonsMap.get(m.season_id),
          category: maps.categoriesMap.get(m.category_id),
          players: [],
        });
      }
      const p = maps.playersMap.get(m.player_id);
      if (p) groups.get(key).players.push(p);
    }
    return [...groups.values()].sort(
      (a, b) =>
        compareSeasonsNewestFirst(a.season, b.season) ||
        (a.category?.name || '').localeCompare(b.category?.name || '')
    );
  }, [activeSummary, maps]);

  const handlePerfSort = (key) => {
    if (perfSortBy === key) {
      setPerfSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setPerfSortBy(key);
      setPerfSortDir(key === 'name' || key === 'division' || key === 'economy' ? 'asc' : 'desc');
    }
  };

  const renderPerfSortIcon = (key) => {
    if (perfSortBy !== key) return <ArrowUpDown className="w-3 h-3 opacity-45 inline ml-1" />;
    return perfSortDir === 'asc'
      ? <ArrowUp className="w-3 h-3 text-accent-text inline ml-1" />
      : <ArrowDown className="w-3 h-3 text-accent-text inline ml-1" />;
  };

  const displayedSquadStats = useMemo(() => {
    const q = perfSearch.trim().toLowerCase();
    const list = activeSquadStats.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.categoryName || '').toLowerCase().includes(q)
      );
    });
    const mult = perfSortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (perfSortBy) {
        case 'name':
          return mult * a.name.localeCompare(b.name);
        case 'division':
          return mult * (a.categoryName || '').localeCompare(b.categoryName || '');
        case 'matches':
          return mult * (a.matches - b.matches);
        case 'hs':
          return mult * ((a.highestScore ?? -1) - (b.highestScore ?? -1));
        case 'sr':
          return mult * ((a.strikeRate ?? -1) - (b.strikeRate ?? -1));
        case 'wickets':
          return mult * (a.wickets - b.wickets);
        case 'economy': {
          const ea = a.economy ?? (perfSortDir === 'asc' ? 9999 : -1);
          const eb = b.economy ?? (perfSortDir === 'asc' ? 9999 : -1);
          return mult * (ea - eb);
        }
        case 'catches':
          return mult * (a.catches - b.catches);
        case 'runs':
        default:
          return mult * (a.runs - b.runs) || (b.wickets - a.wickets);
      }
    });
  }, [activeSquadStats, perfSearch, perfSortBy, perfSortDir]);

  const activeModalCategoryName = maps.categoriesMap.get(sqCategoryId)?.name || '';

  const filteredModalPlayers = useMemo(() => {
    const q = sqSearch.trim().toLowerCase();
    return players.filter((p) => {
      if (sqCategoryId && p.category_id !== sqCategoryId && !sqAssignments[p.id]) {
        return false;
      }
      if (sqTeamFilter === 'unassigned' && sqAssignments[p.id]) {
        return false;
      }
      if (sqTeamFilter !== 'all' && sqTeamFilter !== 'unassigned' && sqAssignments[p.id] !== sqTeamFilter) {
        return false;
      }
      if (!q) return true;
      return p.full_name.toLowerCase().includes(q);
    });
  }, [players, sqCategoryId, sqAssignments, sqTeamFilter, sqSearch]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
            Franchise &amp; Squad Analytics
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
            Teams &amp; Season-Specific Rosters
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            The 4 society teams stay consistent across tournaments while player squads change each season &amp; category.
          </p>
        </div>

        {session && (
          <button
            onClick={() => setSquadModalOpen(true)}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold shadow-sm transition-colors self-start sm:self-auto"
          >
            <Users className="w-4 h-4" />
            <span>Add / Manage Season Squad</span>
          </button>
        )}
      </div>

      <FilterBar showPlayer={false} showMatch={false} showTeam={false} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {teamSummaries.map((ts) => {
          const isSelected = activeSummary?.team.id === ts.team.id;
          return (
            <button
              key={ts.team.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                setSelectedTeamId(ts.team.id);
                setSearchParams({ team: ts.team.id }, { replace: true });
              }}
              className={`analytics-card p-5 text-left transition-all ${isSelected
                  ? 'ring-2 ring-accent border-accent shadow-md'
                  : 'hover:border-line-strong'
                }`}
            >
              <div className="flex items-center gap-3.5">
                <TeamCrest team={ts.team} />
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-base text-ink truncate">{ts.team.name}</h3>
                  <div className="text-xs text-ink-muted">
                    {ts.matchesPlayed} Matches • {ts.playerCount} Players
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 pt-3 border-t border-line text-sm">
                <div>
                  <div className="text-[11px] text-ink-muted uppercase">W-L</div>
                  <div className="font-bold text-ink tabular-nums">
                    {ts.hasResults ? `${ts.wins}-${ts.losses}` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-ink-muted uppercase">Runs</div>
                  <div className="font-bold text-ink tabular-nums">{ts.totalRuns.toLocaleString('en-IN')}</div>
                </div>
                <div>
                  <div className="text-[11px] text-ink-muted uppercase">Wickets</div>
                  <div className="font-bold text-ink tabular-nums">{ts.totalWickets}</div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {!activeSummary ? (
        <EmptyState />
      ) : (
        <>
          <div className="analytics-card p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <TeamCrest team={activeSummary.team} size="lg" />
                <div>
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-ink">
                    {activeSummary.team.name}
                  </h2>
                  <div className="text-sm text-ink-muted mt-1 flex flex-wrap items-center gap-2">
                    <span>Seasons: {activeSummary.seasons.map((s) => s.display_name).join(', ') || 'None'}</span>
                    <span>•</span>
                    <span>
                      Record:{' '}
                      {activeSummary.hasResults
                        ? `${activeSummary.wins}W - ${activeSummary.losses}L`
                        : 'No completed results recorded yet'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {topBatter && (
                  <div className="px-4 py-3 rounded-xl bg-accent/10 border border-accent/30 space-y-1.5 min-w-[210px]">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-accent-text">
                      Top Batter
                    </div>
                    <PlayerLink
                      playerId={topBatter.playerId}
                      name={topBatter.name}
                      avatarUrl={topBatter.avatarUrl}
                      subtitle={`${topBatter.runs} runs • SR ${formatDecimal(topBatter.strikeRate, 1)}`}
                    />
                  </div>
                )}
                {topBowler && (
                  <div className="px-4 py-3 rounded-xl bg-surface-muted border border-line space-y-1.5 min-w-[210px]">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Top Bowler
                    </div>
                    <PlayerLink
                      playerId={topBowler.playerId}
                      name={topBowler.name}
                      avatarUrl={topBowler.avatarUrl}
                      subtitle={`${topBowler.wickets} wkts • Econ ${formatDecimal(topBowler.economy)}`}
                    />
                  </div>
                )}
              </div>
            </div>

            {!activeSummary.hasResults && (
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-ink-muted bg-surface-muted px-3.5 py-2.5 rounded-xl border border-line">
                <Info className="w-4 h-4 text-ink-muted shrink-0" />
                <span>
                  Historical Excel sheets list player rosters and match stats without final match winner flags. Live-scored matches automatically update team wins &amp; losses upon completion.
                </span>
              </div>
            )}
          </div>

          {seasonalRosters.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-display font-bold text-ink">
                Season-Specific Squad Rosters ({activeSummary.team.name})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {seasonalRosters.map((grp) => (
                  <div
                    key={`${activeSummary.team.id}-${grp.season?.id || 's'}-${grp.category?.id || 'c'}`}
                    className="analytics-card p-5"
                  >
                    <div className="flex items-center justify-between pb-3 mb-3 border-b border-line">
                      <span className="text-sm font-bold text-ink">
                        {grp.season?.display_name} {grp.season?.year ? `(${grp.season.year})` : ''}
                      </span>
                      {grp.category && <CategoryPill category={grp.category.name} />}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {grp.players.map((p) => (
                        <div
                          key={p.id}
                          className="px-2.5 py-1.5 rounded-lg bg-surface-muted border border-line text-sm font-medium text-ink truncate"
                        >
                          <PlayerLink playerId={p.id} name={p.full_name} avatarUrl={p.avatar_url} showAvatar={false} />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="analytics-card overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-base font-display font-bold text-ink">
                Player Performances for {activeSummary.team.name} ({displayedSquadStats.length})
              </h3>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={perfSearch}
                  onChange={(e) => setPerfSearch(e.target.value)}
                  placeholder="Search player or division..."
                  className="h-9 w-full pl-9 pr-3 rounded-xl border border-line bg-surface text-sm text-ink"
                />
              </div>
            </div>
            {displayedSquadStats.length === 0 ? (
              <div className="p-6 text-sm text-ink-muted text-center">No match performances under current filters.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                    <tr>
                      <th className="py-3 px-4 text-left font-semibold">
                        <button type="button" onClick={() => handlePerfSort('name')} className="hover:text-ink inline-flex items-center">
                          Player {renderPerfSortIcon('name')}
                        </button>
                      </th>
                      <th className="py-3 px-3 text-left font-semibold">
                        <button type="button" onClick={() => handlePerfSort('division')} className="hover:text-ink inline-flex items-center">
                          Division {renderPerfSortIcon('division')}
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right font-semibold">
                        <button type="button" onClick={() => handlePerfSort('matches')} className="hover:text-ink inline-flex items-center justify-end">
                          Mat {renderPerfSortIcon('matches')}
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right font-semibold">
                        <button type="button" onClick={() => handlePerfSort('runs')} className="hover:text-ink inline-flex items-center justify-end">
                          Runs {renderPerfSortIcon('runs')}
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right font-semibold">
                        <button type="button" onClick={() => handlePerfSort('hs')} className="hover:text-ink inline-flex items-center justify-end">
                          HS {renderPerfSortIcon('hs')}
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right font-semibold">
                        <button type="button" onClick={() => handlePerfSort('sr')} className="hover:text-ink inline-flex items-center justify-end">
                          SR {renderPerfSortIcon('sr')}
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right font-semibold">
                        <button type="button" onClick={() => handlePerfSort('wickets')} className="hover:text-ink inline-flex items-center justify-end">
                          Wkts {renderPerfSortIcon('wickets')}
                        </button>
                      </th>
                      <th className="py-3 px-3 text-right font-semibold">
                        <button type="button" onClick={() => handlePerfSort('economy')} className="hover:text-ink inline-flex items-center justify-end">
                          Econ {renderPerfSortIcon('economy')}
                        </button>
                      </th>
                      <th className="py-3 px-4 text-right font-semibold">
                        <button type="button" onClick={() => handlePerfSort('catches')} className="hover:text-ink inline-flex items-center justify-end">
                          Catches {renderPerfSortIcon('catches')}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {displayedSquadStats.map((p) => (
                      <tr key={p.playerId} className="hover:bg-surface-hover transition-colors">
                        <td className="py-3 px-4">
                          <PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} />
                        </td>
                        <td className="py-3 px-3"><CategoryPill category={p.categoryName} /></td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink">{p.matches}</td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-ink">{p.runs}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-accent-text font-medium">{p.highestScoreDisplay}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(p.strikeRate, 1)}</td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink">{p.wickets}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(p.economy)}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink">{p.catches}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* SEASON SQUAD BUILDER MODAL */}
      {squadModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
            <div className="analytics-card w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl my-auto">
              <div className="px-6 py-4 border-b border-line flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-display font-bold text-ink">
                    Season Squad Roster Builder
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Select a Season &amp; Category, assign registered players to the 4 teams, or register new players cleanly.
                  </p>
                </div>
                <button onClick={() => setSquadModalOpen(false)} className="p-2 rounded-lg text-ink-muted hover:text-ink transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5 flex-1">
                {!session && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Sign in in <Link to="/settings" className="underline font-semibold">Settings</Link> to save squad changes.</span>
                  </div>
                )}

                {/* Season, Category & Quick-Register New Player */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                  <div className="lg:col-span-4">
                    <SeasonSelectorWithCreate
                      seasons={seasons}
                      value={sqSeasonId}
                      onChange={setSqSeasonId}
                      session={session}
                      reload={reload}
                      label="Season"
                      onError={(msg) => setSqMsg(msg ? { type: 'error', text: msg } : null)}
                      draftName={sqNewSeasonName}
                      onDraftNameChange={setSqNewSeasonName}
                      draftYear={sqNewSeasonYear}
                      onDraftYearChange={setSqNewSeasonYear}
                      creatingOverride={sqCreatingSeason}
                      onCreatingOverrideChange={setSqCreatingSeason}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-ink-muted mb-1">Category</label>
                    <select value={sqCategoryId} onChange={(e) => setSqCategoryId(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm">
                      {categories.filter((c) => c.is_active).map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <form onSubmit={handleQuickAddPlayer} className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-6">
                      <label className="block text-xs font-semibold text-ink-muted mb-1">
                        Register New Player (or match existing)
                      </label>
                      <input
                        type="text"
                        value={newPlayerName}
                        onChange={(e) => setNewPlayerName(e.target.value)}
                        placeholder="Full player name..."
                        className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-ink-muted mb-1">Assign Team</label>
                      <select
                        value={newPlayerTeamId}
                        onChange={(e) => setNewPlayerTeamId(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm"
                      >
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={sqBusy || !session}
                      className="sm:col-span-3 h-10 px-3.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50 transition-colors"
                    >
                      <UserPlus className="w-4 h-4" /> Add Player
                    </button>
                  </form>
                </div>

                {sqMsg && (
                  <div
                    className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 border ${sqMsg.type === 'error'
                        ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                        : 'bg-accent/15 border-accent/30 text-accent-text'
                      }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{sqMsg.text}</span>
                  </div>
                )}

                {/* Interactive 4 Team Summary Filter Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {teams.map((t) => {
                    const count = Object.values(sqAssignments).filter((tid) => tid === t.id).length;
                    const activeFilter = sqTeamFilter === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={activeFilter}
                        onClick={() => setSqTeamFilter((prev) => (prev === t.id ? 'all' : t.id))}
                        className={`p-3 rounded-xl border flex items-center justify-between text-left transition-all ${
                          activeFilter
                            ? 'bg-accent/15 border-accent ring-1 ring-accent'
                            : 'bg-surface-muted border-line hover:bg-surface-hover'
                        }`}
                      >
                        <span className="font-bold text-sm text-ink truncate">{t.name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-accent/15 text-accent-text text-xs font-bold tabular-nums shrink-0">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Registered Players List with 1-click Team Assignment & Filter */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[200px] max-w-sm">
                      <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={sqSearch}
                        onChange={(e) => setSqSearch(e.target.value)}
                        placeholder={`Search ${activeModalCategoryName || 'registered'} players...`}
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-line bg-surface text-ink text-sm"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSqTeamFilter('all')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          sqTeamFilter === 'all'
                            ? 'bg-accent text-accent-contrast'
                            : 'bg-surface-muted border border-line text-ink-muted hover:text-ink'
                        }`}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSqTeamFilter('unassigned')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          sqTeamFilter === 'unassigned'
                            ? 'bg-accent text-accent-contrast'
                            : 'bg-surface-muted border border-line text-ink-muted hover:text-ink'
                        }`}
                      >
                        Unassigned
                      </button>
                      <span className="text-xs font-medium text-ink-muted tabular-nums ml-1">
                        {filteredModalPlayers.length} shown
                      </span>
                    </div>
                  </div>

                  <div className="border border-line rounded-xl divide-y divide-line max-h-80 overflow-y-auto">
                    {filteredModalPlayers.length === 0 ? (
                      <div className="px-4 py-8 text-center text-sm text-ink-muted">
                        {sqSearch.trim() || sqTeamFilter !== 'all'
                          ? `No ${activeModalCategoryName} players match the active filters.`
                          : `No ${activeModalCategoryName} players registered yet. Add one above.`}
                      </div>
                    ) : (
                      filteredModalPlayers.map((p) => {
                        const assignedTeam = sqAssignments[p.id];
                        const catName = maps.categoriesMap.get(p.category_id)?.name || '';
                        return (
                          <div key={p.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-surface-hover transition-colors">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-ink">{p.full_name}</span>
                              {catName && <CategoryPill category={catName} />}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {teams.map((t) => {
                                const selected = assignedTeam === t.id;
                                return (
                                  <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => handleAssignPlayer(p.id, t.id)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${selected
                                        ? 'text-white shadow-sm'
                                        : 'bg-surface-muted text-ink-muted hover:text-ink hover:bg-surface-hover border border-line'
                                      }`}
                                    style={selected ? { backgroundColor: t.primary_color || 'var(--skm-accent)' } : undefined}
                                  >
                                    {t.name}
                                  </button>
                                );
                              })}
                              {assignedTeam && (
                                <button
                                  type="button"
                                  onClick={() => handleAssignPlayer(p.id, '')}
                                  className="px-2 py-1 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 transition-colors"
                                  title="Unassign player from team"
                                >
                                  Unassign
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-line flex justify-end gap-3 bg-surface-muted">
                <button
                  type="button"
                  onClick={() => setSquadModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface border border-line text-ink hover:bg-surface-hover text-sm font-medium transition-colors"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={sqBusy || !session}
                  onClick={handleSaveSeasonSquads}
                  className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-contrast text-sm font-semibold transition-colors"
                >
                  {sqBusy ? 'Saving...' : 'Save Season Squads'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
