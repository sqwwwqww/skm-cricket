import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  AlertTriangle,
  CheckCircle2,
  Radio,
  History,
  X,
  Plus,
  Play,
  CalendarClock,
  Eye,
  Swords,
  Lock,
  ArrowLeftRight,
  Pencil,
  Trash2,
  GripVertical,
  RotateCcw,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useCricketData } from '../context/DataContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import { ballsToOversDisplay, formatDateDisplay } from '../lib/cricketStats';
import {
  compareSeasonsNewestFirst,
  createOrValidateNewSeason,
  isActiveOrUpcomingSeason,
} from '../lib/seasonUtils';
import { FilterBar } from '../components/ui/FilterBar';
import { SeasonSelectorWithCreate } from '../components/ui/SeasonSelectorWithCreate';
import {
  PlayerLink,
  TeamBadge,
  CategoryPill,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';
import { ModalPortal } from '../components/ui/ModalPortal';

const STATUS_FILTERS = [
  { id: 'all', label: 'All Matches' },
  { id: 'live', label: 'Live' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

const HISTORICAL_ARCHIVE_SLUGS = new Set(['tournament-2020', 'spl-7', 'spl-8', 'skm-1', 'skm-2']);

function canDeleteMatch(m) {
  if (!m || m.match_type !== 'live_scored') return false;
  if (!m.season || m.season.status === 'historical') return false;
  if (HISTORICAL_ARCHIVE_SLUGS.has((m.season.slug || '').toLowerCase())) return false;
  return true;
}

function canEditCompletedSkm3(m) {
  if (!m || m.match_type !== 'live_scored') return false;
  const seasonLabel = `${m.season?.display_name || ''} ${m.season?.name || ''} ${m.season?.slug || ''}`;
  return /skm[\s-]*3/i.test(seasonLabel);
}

function buildRenumberedTitle(title, newNum) {
  if (!title) return `Match ${newNum}`;
  if (/\bfinal\b/i.test(title)) return title;
  if (/\bmatch\s+\d+\b/i.test(title)) {
    return title.replace(/\bmatch\s+\d+\b/i, `Match ${newNum}`);
  }
  return title;
}

function QuickScorecardPanel({ match, maps, onClose }) {
  const [teamTab, setTeamTab] = useState('all');

  useEffect(() => {
    if (match?.teamA && match?.mStats?.some((r) => r.team_id === match.team_a_id)) {
      setTeamTab('teamA');
    } else {
      setTeamTab('all');
    }
  }, [match?.id, match?.teamA, match?.team_a_id, match?.mStats]);

  if (!match) return null;

  const hasBothTeams = Boolean(match.teamA && match.teamB);
  const filteredRows =
    teamTab === 'teamA'
      ? match.mStats.filter((r) => r.team_id === match.team_a_id)
      : teamTab === 'teamB'
      ? match.mStats.filter((r) => r.team_id === match.team_b_id)
      : match.mStats;

  const batters = filteredRows.filter((r) => r.did_bat);
  const bowlers = filteredRows.filter((r) => r.did_bowl);
  const showSplitTables = teamTab !== 'all' && (batters.length > 0 || bowlers.length > 0);

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-line flex items-start justify-between gap-3 bg-surface-muted shrink-0">
        <div className="min-w-0">
          <h2 className="font-display font-bold text-base sm:text-lg text-ink">
            {match.title}
          </h2>
          <div className="text-xs sm:text-sm text-ink-muted mt-1 flex items-center gap-2 flex-wrap">
            <span>Date: {formatDateDisplay(match)}</span>
            {match.date_status === 'invalid' && (
              <span className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-500/30">
                Raw Excel Date &ldquo;{match.raw_date}&rdquo; flagged
              </span>
            )}
          </div>
          {match.result_summary ? (
            <div className="mt-1.5 text-sm font-medium text-accent-text flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {match.result_summary}
            </div>
          ) : match.match_type === 'live_scored' ? (
            <div className="mt-2 flex gap-2">
              <Link
                to={`/matches/${match.id}/live`}
                className="text-xs font-semibold text-accent-text hover:underline"
              >
                Open Full Scorecard &amp; Over Timeline →
              </Link>
            </div>
          ) : (
            <div className="mt-1.5 text-xs text-ink-muted">
              Historical summary sheet — match result &amp; ball-by-ball commentary not present in source Excel.
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close scorecard"
          className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Team A / Team B / All Tabs */}
      {hasBothTeams && (
        <div className="px-5 py-2.5 border-b border-line bg-surface flex flex-wrap gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTeamTab('teamA')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              teamTab === 'teamA'
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'bg-surface-muted border border-line text-ink-muted hover:text-ink'
            }`}
          >
            {match.teamA.name}
          </button>
          <button
            type="button"
            onClick={() => setTeamTab('teamB')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              teamTab === 'teamB'
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'bg-surface-muted border border-line text-ink-muted hover:text-ink'
            }`}
          >
            {match.teamB.name}
          </button>
          <button
            type="button"
            onClick={() => setTeamTab('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              teamTab === 'all'
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'bg-surface-muted border border-line text-ink-muted hover:text-ink'
            }`}
          >
            All ({match.mStats.length})
          </button>
        </div>
      )}

      <div className="overflow-x-auto max-h-[65vh] lg:max-h-[62vh] overflow-y-auto flex-1">
        {filteredRows.length === 0 ? (
          <div className="py-10 text-center text-sm text-ink-muted px-4">
            {match.mStats.length === 0
              ? 'No deliveries recorded yet.'
              : 'No player statistics linked to this team for this match.'}
          </div>
        ) : showSplitTables ? (
          <div className="divide-y divide-line">
            {batters.length > 0 && (
              <div>
                <div className="px-4 py-2 bg-surface-muted/70 text-[11px] font-bold uppercase tracking-wider text-ink-muted border-b border-line">
                  Batting
                </div>
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                    <tr>
                      <th className="py-2.5 px-4 text-left font-semibold">Batter</th>
                      <th className="py-2.5 px-2 text-right font-semibold">R (B)</th>
                      <th className="py-2.5 px-2 text-right font-semibold">4s/6s</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Field</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {batters.map((r) => {
                      const p = maps.playersMap.get(r.player_id);
                      const fldCount = (r.catches ?? 0) + (r.run_outs ?? 0) + (r.stumpings ?? 0);
                      return (
                        <tr key={`bat-${r.id}`} className="hover:bg-surface-hover transition-colors">
                          <td className="py-2.5 px-4">
                            {p ? (
                              <PlayerLink playerId={p.id} name={p.full_name} avatarUrl={p.avatar_url} />
                            ) : (
                              <span className="text-ink">{r.raw_player_name}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right tabular-nums font-medium text-ink">
                            {r.runs ?? 0}{r.dismissed === false ? '*' : ''} ({r.balls_faced ?? 0})
                          </td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">
                            {r.fours !== null || r.sixes !== null ? `${r.fours ?? 0}/${r.sixes ?? 0}` : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums text-ink-muted">
                            {fldCount > 0 ? `${r.catches ?? 0}c ${r.run_outs ?? 0}ro ${r.stumpings ?? 0}st` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {bowlers.length > 0 && (
              <div>
                <div className="px-4 py-2 bg-surface-muted/70 text-[11px] font-bold uppercase tracking-wider text-ink-muted border-b border-line">
                  Bowling
                </div>
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                    <tr>
                      <th className="py-2.5 px-4 text-left font-semibold">Bowler</th>
                      <th className="py-2.5 px-2 text-right font-semibold">Ov</th>
                      <th className="py-2.5 px-2 text-right font-semibold">Wkts</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Runs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {bowlers.map((r) => {
                      const p = maps.playersMap.get(r.player_id);
                      const overs = r.balls_bowled ? ballsToOversDisplay(r.balls_bowled) : r.overs_bowled_raw;
                      return (
                        <tr key={`bowl-${r.id}`} className="hover:bg-surface-hover transition-colors">
                          <td className="py-2.5 px-4">
                            {p ? (
                              <PlayerLink playerId={p.id} name={p.full_name} avatarUrl={p.avatar_url} />
                            ) : (
                              <span className="text-ink">{r.raw_player_name}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">{overs || 0}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums font-bold text-accent-text">{r.wickets ?? 0}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums text-ink">{r.runs_conceded ?? 0}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-ink-muted border-b border-line sticky top-0 text-xs">
              <tr>
                <th className="py-3 px-4 text-left font-semibold">Player</th>
                <th className="py-3 px-2.5 text-left font-semibold">Team</th>
                <th className="py-3 px-2 text-right font-semibold">Bat</th>
                <th className="py-3 px-2 text-right font-semibold">4s/6s</th>
                <th className="py-3 px-2 text-right font-semibold">Bowl</th>
                <th className="py-3 px-4 text-right font-semibold">Field</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredRows.map((r) => {
                const p = maps.playersMap.get(r.player_id);
                const t = maps.teamsMap.get(r.team_id);
                const overs = r.balls_bowled ? ballsToOversDisplay(r.balls_bowled) : r.overs_bowled_raw;
                const batText = r.did_bat
                  ? `${r.runs ?? 0}${r.dismissed === false ? '*' : ''} (${r.balls_faced ?? 0})`
                  : '—';
                const bowlText = r.did_bowl
                  ? `${overs || 0}ov • ${r.wickets ?? 0}/${r.runs_conceded ?? 0}`
                  : '—';
                const fldCount = (r.catches ?? 0) + (r.run_outs ?? 0) + (r.stumpings ?? 0);
                return (
                  <tr key={r.id} className="hover:bg-surface-hover transition-colors">
                    <td className="py-2.5 px-4">
                      {p ? (
                        <PlayerLink playerId={p.id} name={p.full_name} avatarUrl={p.avatar_url} />
                      ) : (
                        <span className="text-ink">{r.raw_player_name}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5"><TeamBadge team={t} size="xs" /></td>
                    <td className="py-2.5 px-2 text-right tabular-nums font-medium text-ink">{batText}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">
                      {r.fours !== null || r.sixes !== null ? `${r.fours ?? 0}/${r.sixes ?? 0}` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">{bowlText}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-ink-muted">
                      {fldCount > 0 ? `${r.catches ?? 0}c ${r.run_outs ?? 0}ro ${r.stumpings ?? 0}st` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function MatchesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    loading,
    error,
    reload,
    silentReload,
    session,
    seasons,
    categories,
    teams,
    matches,
    memberships,
    matchInnings,
    stats,
    maps,
  } = useCricketData();
  const { filteredMatches } = useFilteredCricketData();

  const [matchSearch, setMatchSearch] = useState('');
  const [selectedMatchId, setSelectedMatchId] = useState(searchParams.get('match') || null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [customOrder, setCustomOrder] = useState(() => {
    try {
      const raw = localStorage.getItem('skm_matches_custom_order');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [matchNumberOverrides, setMatchNumberOverrides] = useState(() => {
    try {
      const raw = localStorage.getItem('skm_matches_number_overrides');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [draggedMatchId, setDraggedMatchId] = useState(null);
  const [dragOverMatchId, setDragOverMatchId] = useState(null);
  const [dragOverPos, setDragOverPos] = useState('before');
  const touchHoldTimerRef = useRef(null);
  const touchStartPosRef = useRef({ x: 0, y: 0 });
  const touchDraggingIdRef = useRef(null);
  const suppressNextClickRef = useRef(false);
  const dragPointerPosRef = useRef({ x: null, y: null });

  useEffect(() => {
    if (!draggedMatchId) {
      dragPointerPosRef.current = { x: null, y: null };
      return undefined;
    }

    const onWindowDragOver = (e) => {
      dragPointerPosRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('dragover', onWindowDragOver);

    let rafId = null;
    const edgeZone = 120;
    const tick = () => {
      const { y } = dragPointerPosRef.current;
      if (typeof y === 'number' && y > 0) {
        if (y < edgeZone) {
          const speed = Math.max(4, Math.round(((edgeZone - y) / edgeZone) * 20));
          window.scrollBy(0, -speed);
        } else if (y > window.innerHeight - edgeZone) {
          const speed = Math.max(
            4,
            Math.round(((y - (window.innerHeight - edgeZone)) / edgeZone) * 20)
          );
          window.scrollBy(0, speed);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('dragover', onWindowDragOver);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [draggedMatchId]);

  // Schedule New Match / Edit Scheduled Match Modal state
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [editingMatch, setEditingMatch] = useState(null);
  const [schedSeasonId, setSchedSeasonId] = useState('');
  const [schedNewSeasonName, setSchedNewSeasonName] = useState('');
  const [schedNewSeasonYear, setSchedNewSeasonYear] = useState(() => String(new Date().getFullYear()));
  const [schedCreatingSeason, setSchedCreatingSeason] = useState(false);
  const [schedCategoryId, setSchedCategoryId] = useState('');
  const [schedDate, setSchedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [schedTeamA, setSchedTeamA] = useState('');
  const [schedTeamB, setSchedTeamB] = useState('');
  const [schedOvers, setSchedOvers] = useState('10');
  const [schedVenue, setSchedVenue] = useState('Society Ground');
  const [schedBusy, setSchedBusy] = useState(false);
  const [schedErr, setSchedErr] = useState(null);

  // Delete Scheduled Match Confirmation Modal state
  const [deleteMatchTarget, setDeleteMatchTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState(null);

  const activeSeasons = useMemo(
    () => seasons.filter(isActiveOrUpcomingSeason).sort(compareSeasonsNewestFirst),
    [seasons]
  );
  const teamAOptions = useMemo(() => teams.filter((t) => t.id !== schedTeamB), [teams, schedTeamB]);
  const teamBOptions = useMemo(() => teams.filter((t) => t.id !== schedTeamA), [teams, schedTeamA]);

  // Toss & Start Match Modal state (Step 4 Toss only per user instructions)
  const [tossMatch, setTossMatch] = useState(null);
  const [tossWinnerId, setTossWinnerId] = useState('');
  const [tossDecision, setTossDecision] = useState('bat');
  const [tossOvers, setTossOvers] = useState('10');
  const [tossBusy, setTossBusy] = useState(false);
  const [tossErr, setTossErr] = useState(null);

  useEffect(() => {
    const paramId = searchParams.get('match');
    if (paramId) setSelectedMatchId(paramId);
  }, [searchParams]);

  // Pre-fill modal defaults when opened (only active/upcoming seasons; never auto-pick completed historical seasons)
  useEffect(() => {
    if (scheduleOpen) {
      if (activeSeasons.length > 0 && !activeSeasons.some((s) => s.id === schedSeasonId)) {
        setSchedSeasonId(activeSeasons[0].id);
      } else if (activeSeasons.length === 0 && schedSeasonId) {
        setSchedSeasonId('');
      }
      const activeCats = categories.filter((c) => c.is_active);
      if (!schedCategoryId && activeCats.length > 0) setSchedCategoryId(activeCats[0].id);
      setSchedErr(null);
    }
  }, [scheduleOpen, activeSeasons, categories, schedSeasonId, schedCategoryId]);

  const getDefaultOversForCategory = (catId) => {
    const catName = maps.categoriesMap.get(catId)?.name?.toLowerCase();
    if (catName === 'kids') return '6';
    return catName === 'female' ? '7' : '8';
  };

  const openCreateScheduleModal = () => {
    setEditingMatch(null);
    setSchedNewSeasonName('');
    setSchedNewSeasonYear(String(new Date().getFullYear()));
    setSchedCreatingSeason(false);
    setSchedDate(new Date().toISOString().slice(0, 10));
    setSchedTeamA('');
    setSchedTeamB('');
    const activeCats = categories.filter((c) => c.is_active);
    const defaultCatId = schedCategoryId || activeCats[0]?.id || '';
    setSchedOvers(getDefaultOversForCategory(defaultCatId));
    setSchedVenue('Society Ground');
    setSchedErr(null);
    setScheduleOpen(true);
  };

  const openEditScheduleModal = (m) => {
    setEditingMatch(m);
    setSchedSeasonId(m.season_id || '');
    setSchedNewSeasonName('');
    setSchedNewSeasonYear(String(new Date().getFullYear()));
    setSchedCreatingSeason(false);
    setSchedCategoryId(m.category_id || '');
    setSchedDate(m.match_date || m.raw_date || new Date().toISOString().slice(0, 10));
    setSchedTeamA(m.team_a_id || '');
    setSchedTeamB(m.team_b_id || '');
    setSchedOvers(String(m.overs_limit || m.overs_per_innings || 10));
    setSchedVenue(m.venue || 'Society Ground');
    setSchedErr(null);
    setScheduleOpen(true);
  };

  const handleScheduleMatch = async (e) => {
    e.preventDefault();
    if (!session) {
      setSchedErr('Please sign in via Settings to save a scheduled match.');
      return;
    }
    const usingDraftSeason = (schedCreatingSeason || activeSeasons.length === 0) && schedNewSeasonName.trim();
    if ((!schedSeasonId && !usingDraftSeason) || !schedCategoryId || !schedDate || !schedTeamA || !schedTeamB) {
      setSchedErr('Please enter or select a season, category, date, and both teams.');
      return;
    }
    if (schedTeamA === schedTeamB) {
      setSchedErr('Team 1 and Team 2 cannot be the same team.');
      return;
    }

    setSchedBusy(true);
    setSchedErr(null);
    try {
      let targetSeasonId = schedSeasonId;
      let seasonObj = maps.seasonsMap.get(targetSeasonId);
      if (usingDraftSeason || !targetSeasonId) {
        const createdSeason = await createOrValidateNewSeason({
          name: schedNewSeasonName,
          year: schedNewSeasonYear,
          existingSeasons: seasons,
        });
        targetSeasonId = createdSeason.id;
        seasonObj = createdSeason;
        setSchedSeasonId(createdSeason.id);
        setSchedNewSeasonName('');
        setSchedCreatingSeason(false);
      }

      const catObj = maps.categoriesMap.get(schedCategoryId);
      const tA = maps.teamsMap.get(schedTeamA);
      const tB = maps.teamsMap.get(schedTeamB);
      const oversNum = Number(schedOvers) || 10;
      const todayStr = new Date().toISOString().slice(0, 10);
      const matchStatus = schedDate >= todayStr ? 'upcoming' : 'scheduled';

      const sameBucketAsEdit =
        editingMatch &&
        editingMatch.season_id === targetSeasonId &&
        editingMatch.category_id === schedCategoryId;

      const existingCount = matches.filter(
        (m) => m.season_id === targetSeasonId && m.category_id === schedCategoryId
      ).length;
      const matchNum = sameBucketAsEdit ? editingMatch.match_number || 1 : existingCount + 1;
      const isFinalMatch = editingMatch && /final/i.test(editingMatch.title || '');
      const title = isFinalMatch
        ? `${seasonObj?.display_name || 'SKM'} ${catObj?.name || ''} Final: ${tA?.name} vs ${tB?.name}`
        : `${seasonObj?.display_name || 'SKM'} ${catObj?.name || ''} Match ${matchNum}: ${tA?.name} vs ${tB?.name}`;

      const payload = {
        season_id: targetSeasonId,
        category_id: schedCategoryId,
        match_number: matchNum,
        title,
        raw_date: schedDate,
        match_date: schedDate,
        date_status: 'valid',
        team_a_id: schedTeamA,
        team_b_id: schedTeamB,
        match_type: 'live_scored',
        status: matchStatus,
        overs_per_innings: oversNum,
        overs_limit: oversNum,
        match_format: `T${oversNum}`,
        venue: schedVenue || 'Society Ground',
      };

      let targetMatchId = editingMatch?.id;
      if (editingMatch) {
        const { error: updErr } = await supabase
          .from('matches')
          .update(payload)
          .eq('id', editingMatch.id);
        if (updErr) throw updErr;

        const rosterInputsChanged =
          editingMatch.season_id !== targetSeasonId ||
          editingMatch.category_id !== schedCategoryId ||
          editingMatch.team_a_id !== schedTeamA ||
          editingMatch.team_b_id !== schedTeamB;

        if (rosterInputsChanged) {
          try {
            await supabase.from('match_players').delete().eq('match_id', editingMatch.id);
          } catch {
            // Non-admin scorers may only insert/update match_players; upsert below still refreshes.
          }
        }
      } else {
        const { data: created, error: insErr } = await supabase
          .from('matches')
          .insert(payload)
          .select()
          .single();
        if (insErr) throw insErr;
        targetMatchId = created.id;
      }

      // Auto-populate match_players from season-specific team_memberships if available
      const rosterRows = memberships.filter(
        (m) =>
          m.season_id === targetSeasonId &&
          m.category_id === schedCategoryId &&
          (m.team_id === schedTeamA || m.team_id === schedTeamB)
      );
      if (targetMatchId && rosterRows.length > 0) {
        const mpRows = rosterRows.map((m, idx) => ({
          match_id: targetMatchId,
          team_id: m.team_id,
          player_id: m.player_id,
          is_playing_xi: true,
          batting_order: idx + 1,
        }));
        await supabase.from('match_players').upsert(mpRows, { onConflict: 'match_id,player_id' });
      }

      setEditingMatch(null);
      setSchedTeamA('');
      setSchedTeamB('');
      setScheduleOpen(false);
      await reload();
    } catch (err) {
      setSchedErr(err.message);
    } finally {
      setSchedBusy(false);
    }
  };

  const handleDeleteMatch = async () => {
    if (!deleteMatchTarget) return;
    if (!session) {
      setDeleteErr('Please sign in via Settings to delete a match.');
      return;
    }
    if (!canDeleteMatch(deleteMatchTarget)) {
      setDeleteErr('Historical archive matches (SKM-2 and earlier) cannot be deleted.');
      return;
    }
    setDeleteBusy(true);
    setDeleteErr(null);
    try {
      const targetId = deleteMatchTarget.id;
      const { data: deleted, error: delErr } = await supabase
        .from('matches')
        .delete()
        .eq('id', targetId)
        .select('id');
      if (delErr) throw delErr;
      if (!deleted || deleted.length === 0) {
        throw new Error('Could not delete match from database (permission denied or already removed).');
      }
      try {
        localStorage.removeItem(`skm_offline_queue_${targetId}`);
      } catch {
        // ignore storage errors
      }
      if (selectedMatchId === targetId) {
        setSelectedMatchId(null);
        setSearchParams({});
      }
      setDeleteMatchTarget(null);
      await silentReload();
    } catch (err) {
      setDeleteErr(err.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const openTossModal = (m) => {
    setTossMatch(m);
    setTossWinnerId(m.team_a_id || '');
    setTossDecision('bat');
    setTossOvers(String(m.overs_limit || m.overs_per_innings || 10));
    setTossErr(null);
  };

  const handleStartLiveMatch = async (e) => {
    e.preventDefault();
    if (!session) {
      setTossErr('Please sign in via Settings to start a live match.');
      return;
    }
    if (!tossMatch || !tossWinnerId) {
      setTossErr('Select toss winner.');
      return;
    }
    setTossBusy(true);
    setTossErr(null);
    try {
      const otherTeamId =
        tossWinnerId === tossMatch.team_a_id ? tossMatch.team_b_id : tossMatch.team_a_id;
      const battingFirst = tossDecision === 'bat' ? tossWinnerId : otherTeamId;
      const bowlingFirst = tossDecision === 'bat' ? otherTeamId : tossWinnerId;
      const oversLim = Number(tossOvers) || 10;

      const { error: uErr } = await supabase
        .from('matches')
        .update({
          status: 'live',
          match_type: 'live_scored',
          toss_winner_team_id: tossWinnerId,
          toss_decision: tossDecision,
          batting_first_team_id: battingFirst,
          bowling_first_team_id: bowlingFirst,
          overs_limit: oversLim,
          overs_per_innings: oversLim,
          current_innings_number: 1,
          scorer_user_id: session.user.id,
          scorer_email: session.user.email,
        })
        .eq('id', tossMatch.id);
      if (uErr) throw uErr;

      // Create Innings 1
      const { error: innErr } = await supabase.from('match_innings').upsert(
        {
          match_id: tossMatch.id,
          innings_number: 1,
          batting_team_id: battingFirst,
          bowling_team_id: bowlingFirst,
          overs_limit: oversLim,
          status: 'in_progress',
        },
        { onConflict: 'match_id,innings_number' }
      );
      if (innErr) throw innErr;

      // Sync match_players from team_memberships if not already seeded
      const rosterRows = memberships.filter(
        (m) =>
          m.season_id === tossMatch.season_id &&
          m.category_id === tossMatch.category_id &&
          (m.team_id === tossMatch.team_a_id || m.team_id === tossMatch.team_b_id)
      );
      if (rosterRows.length > 0) {
        await supabase.from('match_players').upsert(
          rosterRows.map((m, idx) => ({
            match_id: tossMatch.id,
            team_id: m.team_id,
            player_id: m.player_id,
            is_playing_xi: true,
            batting_order: idx + 1,
          })),
          { onConflict: 'match_id,player_id' }
        );
      }

      const id = tossMatch.id;
      setTossMatch(null);
      await reload();
      navigate(`/matches/${id}/score`);
    } catch (err) {
      setTossErr(err.message);
    } finally {
      setTossBusy(false);
    }
  };

  // Build enriched match list sorted:
  // 1) LIVE matches first
  // 2) UPCOMING / SCHEDULED matches in strict first-come-first chronological order (earliest date first!)
  // 3) COMPLETED / Historical matches
  const { allEnrichedMatches, statusCounts, enrichedMatches } = useMemo(() => {
    const q = matchSearch.trim().toLowerCase();
    const statsByMatch = new Map();
    for (const s of stats) {
      if (!statsByMatch.has(s.match_id)) statsByMatch.set(s.match_id, []);
      statsByMatch.get(s.match_id).push(s);
    }

    const inningsByMatch = new Map();
    for (const inn of matchInnings) {
      if (!inningsByMatch.has(inn.match_id)) inningsByMatch.set(inn.match_id, []);
      inningsByMatch.get(inn.match_id).push(inn);
    }

    const baseMapped = filteredMatches
      .map((m) => {
        const mStats = statsByMatch.get(m.id) || [];
        const mInnings = (inningsByMatch.get(m.id) || []).sort((a, b) => a.innings_number - b.innings_number);
        const totalRuns = mStats.reduce((sum, r) => sum + (r.runs ?? 0), 0);
        const totalWickets = mStats.reduce((sum, r) => sum + (r.wickets ?? 0), 0);
        const season = maps.seasonsMap.get(m.season_id);
        const category = maps.categoriesMap.get(m.category_id);
        const teamA = maps.teamsMap.get(m.team_a_id);
        const teamB = maps.teamsMap.get(m.team_b_id);
        const normalizedStatus = m.status === 'scheduled' ? 'upcoming' : m.status;
        const override = matchNumberOverrides[m.id];
        return {
          ...m,
          match_number: override?.match_number ?? m.match_number,
          title: override?.title ?? m.title,
          normalizedStatus,
          season,
          category,
          teamA,
          teamB,
          mStats,
          mInnings,
          totalRuns,
          totalWickets,
          playerCount: new Set(mStats.map((r) => r.player_id)).size,
        };
      })
      .filter((m) => {
        if (!q) return true;
        return (
          m.title.toLowerCase().includes(q) ||
          (m.season?.display_name || '').toLowerCase().includes(q) ||
          (m.teamA?.name || '').toLowerCase().includes(q) ||
          (m.teamB?.name || '').toLowerCase().includes(q) ||
          (m.raw_date || '').toLowerCase().includes(q)
        );
      });

    const counts = {
      all: baseMapped.length,
      live: baseMapped.filter((m) => m.normalizedStatus === 'live').length,
      upcoming: baseMapped.filter((m) => m.normalizedStatus === 'upcoming').length,
      completed: baseMapped.filter((m) => m.normalizedStatus === 'completed').length,
    };

    const filteredByStatus = baseMapped.filter(
      (m) => statusFilter === 'all' || m.normalizedStatus === statusFilter
    );

    const rank = { live: 0, upcoming: 1, completed: 2 };
    const sorted = filteredByStatus.sort((a, b) => {
      const ra = rank[a.normalizedStatus] ?? 2;
      const rb = rank[b.normalizedStatus] ?? 2;
      if (ra !== rb) return ra - rb;

      // Upcoming matches: FIRST-COME-FIRST (earliest match_date first, then match_number, then created_at)
      if (ra === 1) {
        const da = a.match_date || '9999-12-31';
        const db = b.match_date || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
        const na = a.match_number ?? 9999;
        const nb = b.match_number ?? 9999;
        if (na !== nb) return na - nb;
        return (a.created_at || '').localeCompare(b.created_at || '');
      }

      // Live or Completed: newest live_scored first, then historical order
      if (a.match_type !== b.match_type) return a.match_type === 'live_scored' ? -1 : 1;
      const da = a.match_date || '0000-01-01';
      const db = b.match_date || '0000-01-01';
      if (da !== db) return db.localeCompare(da);
      return (a.match_number || 0) - (b.match_number || 0);
    });

    if (customOrder.length > 0) {
      const orderMap = new Map(customOrder.map((id, idx) => [id, idx]));
      sorted.sort((a, b) => {
        const ia = orderMap.get(a.id);
        const ib = orderMap.get(b.id);
        if (ia !== undefined && ib !== undefined) return ia - ib;
        if (ia !== undefined) return -1;
        if (ib !== undefined) return 1;
        return 0;
      });
    }

    return { allEnrichedMatches: baseMapped, statusCounts: counts, enrichedMatches: sorted };
  }, [filteredMatches, stats, matchInnings, maps, matchSearch, statusFilter, customOrder, matchNumberOverrides]);

  const reorderMatches = async (sourceId, targetId, position = 'before') => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const visibleIds = enrichedMatches.map((m) => m.id);
    const visibleSet = new Set(visibleIds);
    const hiddenCustomIds = customOrder.filter((id) => !visibleSet.has(id));
    const combined = [...visibleIds, ...hiddenCustomIds].filter((id) => id !== sourceId);
    const targetIdx = combined.indexOf(targetId);
    if (targetIdx === -1) return;
    const insertIdx = position === 'after' ? targetIdx + 1 : targetIdx;
    combined.splice(insertIdx, 0, sourceId);
    setCustomOrder(combined);
    try {
      localStorage.setItem('skm_matches_custom_order', JSON.stringify(combined));
    } catch {
      // ignore storage errors
    }

    // Recompute sequential match numbers within each (season, category, active/completed) bucket
    const matchById = new Map(enrichedMatches.map((m) => [m.id, m]));
    const reorderedVisible = combined.map((id) => matchById.get(id)).filter(Boolean);
    const buckets = new Map();
    for (const m of reorderedVisible) {
      const statusGroup = m.normalizedStatus === 'completed' ? 'completed' : 'active';
      const bucketKey = `${m.season_id || ''}::${m.category_id || ''}::${statusGroup}`;
      if (!buckets.has(bucketKey)) buckets.set(bucketKey, []);
      buckets.get(bucketKey).push(m);
    }

    const nextOverrides = { ...matchNumberOverrides };
    const dbUpdates = [];
    for (const groupMatches of buckets.values()) {
      const nums = groupMatches
        .map((m) => Number(m.match_number))
        .filter((n) => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);
      const minNum = nums.length > 0 ? nums[0] : 1;

      groupMatches.forEach((m, idx) => {
        // Preserve unique ascending pool if available, else sequential from minNum
        const newNum = nums.length === groupMatches.length && new Set(nums).size === nums.length
          ? nums[idx]
          : minNum + idx;
        const newTitle = buildRenumberedTitle(m.title, newNum);
        if (m.match_number !== newNum || m.title !== newTitle) {
          nextOverrides[m.id] = { match_number: newNum, title: newTitle };
          dbUpdates.push({ id: m.id, match_number: newNum, title: newTitle });
        }
      });
    }

    if (dbUpdates.length > 0) {
      setMatchNumberOverrides(nextOverrides);
      try {
        localStorage.setItem('skm_matches_number_overrides', JSON.stringify(nextOverrides));
      } catch {
        // ignore storage errors
      }

      if (session) {
        try {
          await Promise.all(
            dbUpdates.map((u) =>
              supabase
                .from('matches')
                .update({ match_number: u.match_number, title: u.title })
                .eq('id', u.id)
            )
          );
          await silentReload();
        } catch (err) {
          console.error('Failed to persist renumbered matches:', err);
        }
      }
    }
  };

  const resetCustomOrder = () => {
    setCustomOrder([]);
    setMatchNumberOverrides({});
    try {
      localStorage.removeItem('skm_matches_custom_order');
      localStorage.removeItem('skm_matches_number_overrides');
    } catch {
      // ignore storage errors
    }
  };

  const selectedMatch = useMemo(
    () => allEnrichedMatches.find((m) => m.id === selectedMatchId) || null,
    [allEnrichedMatches, selectedMatchId]
  );

  if (loading) return <LoadingSkeleton rows={8} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
            Match Center &amp; Live Scoring
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
            Matches ({enrichedMatches.length})
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Live matches &amp; upcoming schedule appear first in chronological first-come-first order, followed by completed scorecards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={matchSearch}
              onChange={(e) => setMatchSearch(e.target.value)}
              placeholder="Search matches or teams..."
              className="h-10 w-full sm:w-56 pl-9 pr-3 bg-surface border border-line rounded-xl text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            />
          </div>

          {session && (
            <button
              onClick={openCreateScheduleModal}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Schedule New Match</span>
            </button>
          )}
        </div>
      </div>

      <FilterBar showMatch={false} />

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((sf) => (
            <button
              key={sf.id}
              onClick={() => setStatusFilter(sf.id)}
              className={`px-3.5 py-1.5 rounded-xl text-sm font-medium transition-all inline-flex items-center gap-1.5 ${
                statusFilter === sf.id
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover'
              }`}
            >
              <span>{sf.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                  statusFilter === sf.id
                    ? 'bg-black/15 text-accent-contrast'
                    : 'bg-surface-muted text-ink-muted'
                }`}
              >
                {statusCounts[sf.id] ?? 0}
              </span>
            </button>
          ))}
        </div>

        {customOrder.length > 0 && (
          <button
            type="button"
            onClick={resetCustomOrder}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
            title="Restore default match order"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Order</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className={`${selectedMatch ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-3`}>
          {enrichedMatches.length === 0 ? (
            <EmptyState />
          ) : (
            enrichedMatches.map((m) => {
              const active = selectedMatch?.id === m.id;
              const isLive = m.normalizedStatus === 'live';
              const isUpcoming = m.normalizedStatus === 'upcoming';
              const isDragging = draggedMatchId === m.id;
              const isDragTarget = dragOverMatchId === m.id && draggedMatchId !== m.id;
              return (
                <div
                  key={m.id}
                  data-match-card-id={m.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedMatchId(m.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', m.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (!draggedMatchId || draggedMatchId === m.id) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pos = e.clientY - rect.top > rect.height / 2 ? 'after' : 'before';
                    if (dragOverMatchId !== m.id || dragOverPos !== pos) {
                      setDragOverMatchId(m.id);
                      setDragOverPos(pos);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const srcId = draggedMatchId || e.dataTransfer.getData('text/plain');
                    if (srcId && srcId !== m.id) {
                      reorderMatches(srcId, m.id, dragOverPos);
                    }
                    setDraggedMatchId(null);
                    setDragOverMatchId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedMatchId(null);
                    setDragOverMatchId(null);
                  }}
                  onTouchStart={(e) => {
                    if (e.target.closest('button, a, input, select')) return;
                    const touch = e.touches[0];
                    if (!touch) return;
                    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
                    if (touchHoldTimerRef.current) clearTimeout(touchHoldTimerRef.current);
                    touchHoldTimerRef.current = setTimeout(() => {
                      touchDraggingIdRef.current = m.id;
                      suppressNextClickRef.current = true;
                      setDraggedMatchId(m.id);
                      navigator.vibrate?.(15);
                    }, 260);
                  }}
                  onTouchMove={(e) => {
                    const touch = e.touches[0];
                    if (!touch) return;
                    if (!touchDraggingIdRef.current) {
                      const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
                      const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
                      if (dx > 8 || dy > 8) {
                        clearTimeout(touchHoldTimerRef.current);
                      }
                      return;
                    }
                    e.preventDefault();
                    dragPointerPosRef.current = { x: touch.clientX, y: touch.clientY };
                    const el = document.elementFromPoint(touch.clientX, touch.clientY);
                    const cardEl = el?.closest?.('[data-match-card-id]');
                    const targetId = cardEl?.getAttribute('data-match-card-id');
                    if (targetId && targetId !== touchDraggingIdRef.current) {
                      const rect = cardEl.getBoundingClientRect();
                      const pos = touch.clientY - rect.top > rect.height / 2 ? 'after' : 'before';
                      setDragOverMatchId(targetId);
                      setDragOverPos(pos);
                    }
                  }}
                  onTouchEnd={() => {
                    clearTimeout(touchHoldTimerRef.current);
                    if (touchDraggingIdRef.current) {
                      if (dragOverMatchId && dragOverMatchId !== touchDraggingIdRef.current) {
                        reorderMatches(touchDraggingIdRef.current, dragOverMatchId, dragOverPos);
                      }
                      touchDraggingIdRef.current = null;
                      setDraggedMatchId(null);
                      setDragOverMatchId(null);
                    }
                  }}
                  onTouchCancel={() => {
                    clearTimeout(touchHoldTimerRef.current);
                    touchDraggingIdRef.current = null;
                    setDraggedMatchId(null);
                    setDragOverMatchId(null);
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    setSelectedMatchId(m.id);
                    setSearchParams({ match: m.id });
                  }}
                  className={`cursor-pointer analytics-card p-4 sm:p-5 transition-all select-none ${
                    isDragging
                      ? 'opacity-50 scale-[0.99] ring-2 ring-accent/60'
                      : isDragTarget
                      ? dragOverPos === 'before'
                        ? 'border-t-4 border-t-accent ring-1 ring-accent/40'
                        : 'border-b-4 border-b-accent ring-1 ring-accent/40'
                      : isLive
                      ? 'border-emerald-500/70 ring-1 ring-emerald-500/40'
                      : active
                      ? 'ring-2 ring-accent border-accent'
                      : 'hover:border-line-strong'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="inline-flex items-center text-ink-muted/60 hover:text-ink cursor-grab active:cursor-grabbing shrink-0"
                          title="Hold & drag to move match up or down"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                        <span className="font-display font-bold text-sm sm:text-base text-ink">
                          {m.title}
                        </span>
                        {isLive ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold border border-emerald-500/30">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                            LIVE
                          </span>
                        ) : isUpcoming ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold border border-amber-200 dark:border-amber-500/30">
                            <CalendarClock className="w-3.5 h-3.5" /> Upcoming
                          </span>
                        ) : m.match_type === 'live_scored' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-medium">
                            <Radio className="w-3 h-3" /> Live-Scored
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-muted border border-line text-ink-muted text-xs font-medium">
                            <History className="w-3 h-3" /> Historical Import
                          </span>
                        )}
                      </div>

                      <div className="mt-2 flex items-center gap-2 flex-wrap text-xs sm:text-sm text-ink-muted">
                        <span>{m.season?.display_name}</span>
                        <span>•</span>
                        {m.category && <CategoryPill category={m.category.name} />}
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          {m.date_status === 'invalid' && <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />}
                          {formatDateDisplay(m)}
                        </span>
                        {m.overs_limit && (
                          <>
                            <span>•</span>
                            <span>{m.overs_limit} Overs</span>
                          </>
                        )}
                      </div>

                      {m.teamA || m.teamB ? (
                        <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                          <TeamBadge team={m.teamA} size="xs" />
                          <span className="text-xs text-ink-muted">vs</span>
                          <TeamBadge team={m.teamB} size="xs" />
                        </div>
                      ) : session ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditScheduleModal(m);
                          }}
                          className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-accent/10 hover:bg-accent/20 border border-accent/30 text-xs font-semibold text-accent-text transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          Teams TBD — click to assign teams
                        </button>
                      ) : (
                        <span className="mt-2.5 inline-flex items-center px-2.5 py-1 rounded-lg bg-surface-muted border border-line text-xs font-medium text-ink-muted">
                          Teams TBD
                        </span>
                      )}

                      {/* Live Innings Score Summary */}
                      {m.mInnings.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-3 text-xs font-semibold text-ink tabular-nums">
                          {m.mInnings.map((inn) => (
                            <span key={inn.id} className="px-2.5 py-1 rounded-lg bg-surface-muted border border-line">
                              {maps.teamsMap.get(inn.batting_team_id)?.short_code || `Inn ${inn.innings_number}`}:{' '}
                              {inn.total_runs}/{inn.total_wickets} ({ballsToOversDisplay(inn.balls_bowled)} ov)
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div
                      className="flex flex-wrap sm:flex-col items-end justify-between gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isUpcoming && session && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            title="Edit Scheduled Match"
                            aria-label="Edit Scheduled Match"
                            onClick={() => openEditScheduleModal(m)}
                            className="p-2 rounded-xl border border-line bg-surface hover:bg-surface-hover text-ink-muted hover:text-ink transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {canDeleteMatch(m) && (
                            <button
                              type="button"
                              title="Delete Match"
                              aria-label="Delete Match"
                              onClick={() => {
                                setDeleteMatchTarget(m);
                                setDeleteErr(null);
                              }}
                              className="p-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (!m.team_a_id || !m.team_b_id) {
                                openEditScheduleModal(m);
                                setSchedErr('Select the 2 teams first before starting this match.');
                                return;
                              }
                              openTossModal(m);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-semibold shadow-sm transition-colors"
                          >
                            <Play className="w-3.5 h-3.5" /> Start Match
                          </button>
                        </div>
                      )}
                      {isLive && (
                        <div className="flex flex-wrap items-center gap-2">
                          {session && canDeleteMatch(m) && (
                            <button
                              type="button"
                              title="Delete Live Match & Revert Stats"
                              aria-label="Delete Live Match & Revert Stats"
                              onClick={() => {
                                setDeleteMatchTarget(m);
                                setDeleteErr(null);
                              }}
                              className="p-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          <Link
                            to={`/matches/${m.id}/live`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-muted hover:bg-surface-hover border border-line text-ink text-xs font-semibold transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" /> Watch Live
                          </Link>
                          {session && (
                            <Link
                              to={`/matches/${m.id}/score`}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-semibold transition-colors"
                            >
                              <Swords className="w-3.5 h-3.5" /> Score Live
                            </Link>
                          )}
                        </div>
                      )}
                      {!isLive && !isUpcoming && (
                        <div className="flex items-center gap-2">
                          {session && canEditCompletedSkm3(m) && (
                            <Link
                              to={`/matches/${m.id}/score`}
                              title="Edit Completed Match"
                              aria-label="Edit Completed Match"
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-accent/40 bg-accent/10 hover:bg-accent/20 text-accent-text text-xs font-semibold transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Edit
                            </Link>
                          )}
                          {session && canDeleteMatch(m) && (
                            <button
                              type="button"
                              title="Delete Match & Revert Stats"
                              aria-label="Delete Match & Revert Stats"
                              onClick={() => {
                                setDeleteMatchTarget(m);
                                setDeleteErr(null);
                              }}
                              className="p-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          <div className="text-right">
                            <div className="text-sm font-bold text-ink tabular-nums">{m.totalRuns} runs</div>
                            <div className="text-xs text-ink-muted tabular-nums">{m.totalWickets} wkts</div>
                            {m.match_type === 'live_scored' && (
                              <Link
                                to={`/matches/${m.id}/live`}
                                className="inline-block mt-1 text-xs font-semibold text-accent-text hover:underline"
                              >
                                View Scorecard →
                              </Link>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Selected Match Quick Scorecard Drawer (Desktop lg+) */}
        {selectedMatch && (
          <div className="hidden lg:block lg:col-span-7 analytics-card overflow-hidden sticky top-24 animate-fade-in">
            <QuickScorecardPanel
              match={selectedMatch}
              maps={maps}
              onClose={() => {
                setSelectedMatchId(null);
                setSearchParams({});
              }}
            />
          </div>
        )}
      </div>

      {/* Selected Match Quick Scorecard Slide-Over Sheet (< lg Mobile/Tablet) */}
      {selectedMatch && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[90] lg:hidden bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
            onClick={() => {
              setSelectedMatchId(null);
              setSearchParams({});
            }}
          >
            <div
              className="analytics-card w-full sm:max-w-2xl max-h-[88vh] rounded-b-none sm:rounded-xl overflow-hidden flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <QuickScorecardPanel
                match={selectedMatch}
                maps={maps}
                onClose={() => {
                  setSelectedMatchId(null);
                  setSearchParams({});
                }}
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {/* SCHEDULE NEW MATCH MODAL */}
      {scheduleOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="analytics-card w-full max-w-lg p-6 space-y-5 shadow-2xl my-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-display font-bold text-ink">
                  {editingMatch ? 'Edit Scheduled Match' : 'Schedule New Match'}
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {editingMatch
                    ? 'Update Season, Category, Date, Overs, Venue, or Teams and save changes to database.'
                    : 'Select Season, Category, Date, and Team 1 vs Team 2.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setScheduleOpen(false);
                  setEditingMatch(null);
                }}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!session && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Sign in as Admin/Scorer in <Link to="/settings" className="underline font-semibold">Settings</Link> to save scheduled matches.</span>
              </div>
            )}

            <form onSubmit={handleScheduleMatch} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <SeasonSelectorWithCreate
                  seasons={seasons}
                  value={schedSeasonId}
                  onChange={setSchedSeasonId}
                  session={session}
                  reload={reload}
                  label="SKM Season"
                  onError={setSchedErr}
                  draftName={schedNewSeasonName}
                  onDraftNameChange={setSchedNewSeasonName}
                  draftYear={schedNewSeasonYear}
                  onDraftYearChange={setSchedNewSeasonYear}
                  creatingOverride={schedCreatingSeason}
                  onCreatingOverrideChange={setSchedCreatingSeason}
                />
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Category</label>
                  <select
                    value={schedCategoryId}
                    onChange={(e) => {
                      const nextCatId = e.target.value;
                      setSchedCategoryId(nextCatId);
                      if (!editingMatch) setSchedOvers(getDefaultOversForCategory(nextCatId));
                    }}
                    className="w-full h-10 px-3 rounded-xl border text-sm"
                  >
                    {categories.filter((c) => c.is_active).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Match Date</label>
                  <input
                    type="date"
                    required
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Overs</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={schedOvers}
                    onChange={(e) => setSchedOvers(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Venue</label>
                  <input
                    type="text"
                    value={schedVenue}
                    onChange={(e) => setSchedVenue(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border text-sm"
                  />
                </div>
              </div>

              {/* Team 1 vs Team 2 */}
              <div className="p-4 rounded-xl bg-surface-muted border border-line">
                <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-2.5 text-center">
                  Select Matchup (Team 1 vs Team 2)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
                  <div className="sm:col-span-5">
                    <select
                      value={schedTeamA}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSchedTeamA(val);
                        if (val && val === schedTeamB) setSchedTeamB('');
                      }}
                      className="w-full h-11 px-3 rounded-xl border text-sm font-semibold"
                    >
                      <option value="">Select Team 1...</option>
                      {teamAOptions.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-1 flex flex-col items-center justify-center gap-1">
                    <span className="font-display font-extrabold text-sm text-accent-text">
                      VS
                    </span>
                    {(schedTeamA || schedTeamB) && (
                      <button
                        type="button"
                        title="Swap Team 1 and Team 2"
                        onClick={() => {
                          setSchedTeamA(schedTeamB);
                          setSchedTeamB(schedTeamA);
                        }}
                        className="p-1 rounded-md text-ink-muted hover:text-accent-text hover:bg-surface-hover transition-colors"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="sm:col-span-5">
                    <select
                      value={schedTeamB}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSchedTeamB(val);
                        if (val && val === schedTeamA) setSchedTeamA('');
                      }}
                      className="w-full h-11 px-3 rounded-xl border text-sm font-semibold"
                    >
                      <option value="">Select Team 2...</option>
                      {teamBOptions.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {schedErr && <div className="text-xs text-rose-600 dark:text-rose-400">{schedErr}</div>}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setScheduleOpen(false);
                    setEditingMatch(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink hover:bg-surface-hover text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={schedBusy || !session}
                  className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-contrast text-sm font-semibold transition-colors"
                >
                  {editingMatch
                    ? schedBusy
                      ? 'Saving...'
                      : 'Save Changes'
                    : schedBusy
                    ? 'Scheduling...'
                    : 'Add to Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* START MATCH — STEP 4 TOSS MODAL */}
      {tossMatch && (
        <ModalPortal>
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="analytics-card w-full max-w-md p-6 space-y-5 shadow-2xl my-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-display font-bold text-ink">
                  Toss &amp; Start Live Match
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">{tossMatch.title}</p>
              </div>
              <button onClick={() => setTossMatch(null)} className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {!session && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Sign in as Admin/Scorer in <Link to="/settings" className="underline font-semibold">Settings</Link> to start scoring.</span>
              </div>
            )}

            <form onSubmit={handleStartLiveMatch} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                  Which team won the toss?
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[tossMatch.teamA, tossMatch.teamB].filter(Boolean).map((tm) => (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => setTossWinnerId(tm.id)}
                      className={`py-2.5 px-3 rounded-xl border text-sm font-semibold transition-all ${
                        tossWinnerId === tm.id
                          ? 'bg-accent border-accent text-accent-contrast'
                          : 'bg-surface-muted border-line text-ink hover:bg-surface-hover'
                      }`}
                    >
                      {tm.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                  Elected to:
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'bat', label: 'Bat First' },
                    { id: 'bowl', label: 'Bowl First' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTossDecision(opt.id)}
                      className={`py-2.5 px-3 rounded-xl border text-sm font-semibold transition-all ${
                        tossDecision === opt.id
                          ? 'bg-accent border-accent text-accent-contrast'
                          : 'bg-surface-muted border-line text-ink hover:bg-surface-hover'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Overs per innings
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={tossOvers}
                  onChange={(e) => setTossOvers(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border text-sm"
                />
              </div>

              {tossErr && <div className="text-xs text-rose-600 dark:text-rose-400">{tossErr}</div>}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setTossMatch(null)}
                  className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink hover:bg-surface-hover text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={tossBusy || !session}
                  className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-contrast text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Play className="w-4 h-4" />
                  {tossBusy ? 'Starting...' : 'Go Live & Score'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* DELETE SCHEDULED MATCH CONFIRMATION MODAL */}
      {deleteMatchTarget && (
        <ModalPortal>
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
          <div className="analytics-card w-full max-w-md p-6 space-y-4 shadow-2xl my-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-display font-bold text-ink">
                    {deleteMatchTarget.normalizedStatus === 'upcoming'
                      ? 'Delete Scheduled Match?'
                      : 'Delete Match & Revert All Stats?'}
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {deleteMatchTarget.normalizedStatus === 'upcoming'
                      ? 'This permanently deletes this scheduled match from the database.'
                      : 'This permanently deletes the match, ball-by-ball timeline, and player stats from the database. Player runs, wickets, averages, and totals will revert across all modules.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteMatchTarget(null)}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-muted border border-line text-sm">
              <div className="font-semibold text-ink">{deleteMatchTarget.title}</div>
              <div className="text-xs text-ink-muted mt-1">
                {formatDateDisplay(deleteMatchTarget)} • {deleteMatchTarget.season?.display_name} • {deleteMatchTarget.category?.name}
              </div>
            </div>

            {!session && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Sign in as Admin/Scorer in <Link to="/settings" className="underline font-semibold">Settings</Link> to delete scheduled matches.</span>
              </div>
            )}

            {deleteErr && <div className="text-xs text-rose-600 dark:text-rose-400">{deleteErr}</div>}

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDeleteMatchTarget(null)}
                className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink hover:bg-surface-hover text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy || !session}
                onClick={handleDeleteMatch}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                {deleteBusy ? 'Deleting...' : 'Delete Match'}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
