import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Share2, CheckCircle2, Trophy, Swords, Wifi, RefreshCw, Tv, Zap, Pencil, Award } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useCricketData } from '../context/DataContext';
import {
  formatDateDisplay,
  formatDecimal,
  ballsToOversDisplay,
  calculateMatchMvp,
  formatMvpPoints,
} from '../lib/cricketStats';
import { buildInningsScorecard, isPowerOverEnabledForMatch } from '../lib/liveScoringEngine';
import {
  BroadcastCelebrationOverlay,
  detectCelebrationEvent,
  seedCelebrationState,
} from '../components/live/BroadcastCelebrationOverlay';
import {
  PlayerLink,
  CategoryPill,
  LoadingSkeleton,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

function PublicBallPill({ ball }) {
  let cls = 'bg-surface border-line text-ink';
  if (ball.is_wicket) {
    cls = 'bg-rose-600 text-white border-rose-700';
  } else if (ball.is_six) {
    cls = 'bg-amber-500 text-white border-amber-600';
  } else if (ball.is_four) {
    cls = 'bg-accent text-accent-contrast border-accent';
  } else if (ball.delivery_type === 'wide') {
    cls = 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35';
  } else if (ball.delivery_type === 'no_ball') {
    cls = 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35';
  } else if (ball.delivery_type === 'no_pace') {
    cls = 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/35';
  }

  return (
    <span className={`inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md border text-[11px] font-bold tabular-nums ${cls}`}>
      {ball.badge}
    </span>
  );
}

export function LiveMatchPublicPage() {
  const { id: matchId } = useParams();
  const { loading: globalLoading, session, memberships, maps } = useCricketData();

  const [match, setMatch] = useState(null);
  const [inningsList, setInningsList] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [matchPlayers, setMatchPlayers] = useState([]);
  const [activeInningsTab, setActiveInningsTab] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [celebrationEvent, setCelebrationEvent] = useState(null);
  const seenBallIdsRef = useRef(new Set());
  const triggeredMilestonesRef = useRef(new Set());
  const seededMatchIdRef = useRef(null);
  const clearCelebration = useCallback(() => setCelebrationEvent(null), []);

  const loadPublicMatch = useCallback(async () => {
    try {
      const [mRes, innRes, delRes, mpRes] = await Promise.all([
        supabase.from('matches').select('*').eq('id', matchId).maybeSingle(),
        supabase.from('match_innings').select('*').eq('match_id', matchId).order('innings_number'),
        supabase.from('ball_events').select('*').eq('match_id', matchId).order('sequence_number'),
        supabase.from('match_players').select('*').eq('match_id', matchId),
      ]);
      if (mRes.error) throw mRes.error;
      const nextMatch = mRes.data;
      if (!nextMatch) {
        setMatch(null);
        setError('This match was deleted or does not exist.');
        return;
      }
      const nextDeliveries = delRes.data || [];

      if (seededMatchIdRef.current !== nextMatch.id) {
        seenBallIdsRef.current = new Set();
        triggeredMilestonesRef.current = new Set();
        seedCelebrationState(nextDeliveries, seenBallIdsRef.current, triggeredMilestonesRef.current);
        seededMatchIdRef.current = nextMatch.id;
      } else {
        const evt = detectCelebrationEvent({
          match: nextMatch,
          nextDeliveries,
          seenBallIds: seenBallIdsRef.current,
          triggeredMilestones: triggeredMilestonesRef.current,
          playersMap: maps.playersMap,
        });
        nextDeliveries.forEach((d) => {
          if (d?.id && !String(d.id).startsWith('temp-')) seenBallIdsRef.current.add(d.id);
        });
        if (evt) setCelebrationEvent(evt);
      }

      setMatch(nextMatch);
      setInningsList(innRes.data || []);
      setDeliveries(nextDeliveries);
      setMatchPlayers(mpRes.data || []);
      if (nextMatch.current_innings_number) {
        setActiveInningsTab(nextMatch.current_innings_number);
      }
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [matchId, maps.playersMap]);

  useEffect(() => {
    loadPublicMatch();
  }, [loadPublicMatch]);

  // Real-time live viewer sync + automatic polling fallback for flaky mobile networks
  useEffect(() => {
    const ch = supabase
      .channel(`public-live-${matchId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` }, loadPublicMatch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_innings', filter: `match_id=eq.${matchId}` }, loadPublicMatch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ball_events', filter: `match_id=eq.${matchId}` }, loadPublicMatch)
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    const onReconnect = () => {
      if (document.visibilityState !== 'hidden') loadPublicMatch();
    };
    window.addEventListener('focus', onReconnect);
    window.addEventListener('online', onReconnect);
    document.addEventListener('visibilitychange', onReconnect);

    return () => {
      window.removeEventListener('focus', onReconnect);
      window.removeEventListener('online', onReconnect);
      document.removeEventListener('visibilitychange', onReconnect);
      supabase.removeChannel(ch);
    };
  }, [matchId, loadPublicMatch]);

  // Polling fallback when match is live: every 4s if Realtime isn't subscribed, 15s safety check otherwise
  useEffect(() => {
    if (match?.status !== 'live') return undefined;
    const intervalMs = realtimeConnected ? 15000 : 4000;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadPublicMatch();
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [match?.status, realtimeConnected, loadPublicMatch]);

  const activeInnings = useMemo(
    () => inningsList.find((i) => i.innings_number === activeInningsTab) || inningsList[0] || null,
    [inningsList, activeInningsTab]
  );

  const powerOverEnabled = useMemo(
    () => isPowerOverEnabledForMatch(match, maps.categoriesMap),
    [match, maps.categoriesMap]
  );

  const scorecard = useMemo(() => {
    if (!activeInnings) return null;
    const innDel = deliveries.filter((d) => d.innings_id === activeInnings.id);
    return buildInningsScorecard(activeInnings, innDel, maps.playersMap, powerOverEnabled);
  }, [activeInnings, deliveries, maps.playersMap, powerOverEnabled]);

  const yetToBatPlayers = useMemo(() => {
    if (!activeInnings || !scorecard || !match) return [];
    const battedIds = new Set(scorecard.batters.map((b) => b.playerId));
    const fromMp = matchPlayers
      .filter((mp) => mp.team_id === activeInnings.batting_team_id)
      .map((mp) => maps.playersMap.get(mp.player_id))
      .filter(Boolean);
    const roster =
      fromMp.length > 0
        ? fromMp
        : memberships
            .filter(
              (m) =>
                m.team_id === activeInnings.batting_team_id &&
                m.season_id === match.season_id &&
                m.category_id === match.category_id
            )
            .map((m) => maps.playersMap.get(m.player_id))
            .filter(Boolean);

    const seen = new Set();
    return roster.filter((p) => {
      if (battedIds.has(p.id) || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  }, [activeInnings, scorecard, match, matchPlayers, memberships, maps.playersMap]);

  // Smart Suggested MOM contenders across both teams (same SKM MVP formula & 50% threshold, max 3)
  const suggestedMomContenders = useMemo(() => {
    if (!inningsList.length || !deliveries.length) return [];
    const byPlayer = new Map();

    const ensureEntry = (playerId, name, teamId) => {
      if (!byPlayer.has(playerId)) {
        const tm = teamId ? maps.teamsMap.get(teamId) : null;
        byPlayer.set(playerId, {
          playerId,
          name: name || maps.playersMap.get(playerId)?.full_name || 'Player',
          teamShort: tm?.short_code || tm?.name?.slice(0, 3)?.toUpperCase() || '',
          runs: 0,
          balls: 0,
          notOut: false,
          batted: false,
          wickets: 0,
          maidens: 0,
          runsConceded: 0,
          ballsBowled: 0,
          bowled: false,
          catches: 0,
          stumpings: 0,
          runOuts: 0,
        });
      }
      return byPlayer.get(playerId);
    };

    for (const inn of inningsList) {
      const innDel = deliveries.filter((d) => d.innings_id === inn.id);
      const sc = buildInningsScorecard(inn, innDel, maps.playersMap, powerOverEnabled);
      if (!sc) continue;

      for (const b of sc.batters || []) {
        if (b.balls === 0 && b.runs === 0 && !b.dismissed) continue;
        const entry = ensureEntry(b.playerId, b.name, inn.batting_team_id);
        entry.batted = true;
        entry.runs += b.runs || 0;
        entry.balls += b.balls || 0;
        if (!b.dismissed) entry.notOut = true;
      }

      for (const bw of sc.bowlers || []) {
        if (bw.balls === 0 && bw.wickets === 0 && bw.runs === 0) continue;
        const entry = ensureEntry(bw.playerId, bw.name, inn.bowling_team_id);
        entry.bowled = true;
        entry.wickets += bw.wickets || 0;
        entry.maidens += bw.maidens || 0;
        entry.runsConceded += bw.runs || 0;
        entry.ballsBowled += bw.balls || 0;
      }

      for (const d of innDel) {
        if (!d.is_wicket || !d.fielder_id) continue;
        const entry = ensureEntry(d.fielder_id, null, inn.bowling_team_id);
        if (d.wicket_type === 'caught') entry.catches += 1;
        else if (d.wicket_type === 'stumped') entry.stumpings += 1;
        else if (d.wicket_type === 'run_out') entry.runOuts += 1;
      }
    }

    const scored = [...byPlayer.values()]
      .map((p) => {
        const mvp = calculateMatchMvp(p);
        const parts = [];
        if (p.batted) parts.push(`${p.runs}${p.notOut ? '*' : ''} (${p.balls}b)`);
        if (p.bowled && p.ballsBowled > 0) {
          parts.push(`${p.wickets}/${p.runsConceded} (${ballsToOversDisplay(p.ballsBowled)} ov)`);
        }
        const fParts = [];
        if (p.catches > 0) fParts.push(`${p.catches}C`);
        if (p.stumpings > 0) fParts.push(`${p.stumpings}St`);
        if (p.runOuts > 0) fParts.push(`${p.runOuts}RO`);
        if (fParts.length > 0) parts.push(fParts.join(' '));

        return {
          ...p,
          impactScore: mvp.total,
          tooltipText: mvp.breakdown
            .map((b) => `${b.label}: ${b.pts > 0 ? `+${formatMvpPoints(b.pts)}` : formatMvpPoints(b.pts)}`)
            .join('\n'),
          summary: parts.join(' • '),
        };
      })
      .filter((p) => p.impactScore > 0 && p.summary)
      .sort((a, b) => b.impactScore - a.impactScore);

    if (scored.length === 0) return [];
    const topScore = scored[0].impactScore;
    return scored.filter((p) => p.impactScore >= topScore * 0.5).slice(0, 3);
  }, [inningsList, deliveries, maps.playersMap, maps.teamsMap, powerOverEnabled]);

  if (globalLoading || loading) return <LoadingSkeleton rows={6} />;
  if (error || !match) return <ErrorBanner message={error || 'Match not found'} onRetry={loadPublicMatch} />;

  const isLive = match.status === 'live';
  const season = maps.seasonsMap.get(match.season_id);
  const category = maps.categoriesMap.get(match.category_id);
  const pomPlayer = match.player_of_match_id ? maps.playersMap.get(match.player_of_match_id) : null;

  const striker = scorecard?.batters.find((b) => b.isStriker);
  const nonStriker = scorecard?.batters.find((b) => b.isNonStriker);
  const currentBowler = scorecard?.bowlers.find((bw) => bw.isCurrent);

  const targetRuns = activeInnings?.target_runs || (activeInnings?.innings_number === 2 ? match.target_runs : null);
  const maxBalls = (activeInnings?.overs_limit || match.overs_limit || 10) * 6;
  const ballsRemaining = Math.max(0, maxBalls - (scorecard?.legalBalls || 0));
  const runsNeeded = targetRuns ? Math.max(0, targetRuns - (scorecard?.totalRuns || 0)) : null;
  const rrr = targetRuns && ballsRemaining > 0 ? runsNeeded / (ballsRemaining / 6) : null;

  const orderedOvers = scorecard
    ? isLive
      ? [...scorecard.overs].sort((a, b) => b.overNumber - a.overNumber)
      : [...scorecard.overs].sort((a, b) => a.overNumber - b.overNumber)
    : [];

  return (
    <div className="space-y-6 animate-fade-up">
      <BroadcastCelebrationOverlay event={celebrationEvent} onDone={clearCelebration} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/matches" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Matches
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isLive && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold ${
                realtimeConnected
                  ? 'bg-accent/15 border-accent/35 text-accent-text'
                  : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300'
              }`}
              title={realtimeConnected ? 'Live Realtime WebSocket connected' : 'Auto-refreshing every 4s (polling fallback)'}
            >
              {realtimeConnected ? <Wifi className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{realtimeConnected ? 'Live Sync' : 'Auto-Refresh'}</span>
            </span>
          )}
          <button
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-line text-xs font-semibold text-ink hover:bg-surface-hover transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            {copied ? 'Link Copied!' : 'Share Scorecard'}
          </button>
          <Link
            to={`/matches/${matchId}/overlay`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/25 transition-colors"
            title="Open transparent YouTube/PRISM Live overlay bar in a new tab"
          >
            <Tv className="w-3.5 h-3.5" /> TV Overlay
          </Link>
          {session && (isLive || (match.match_type === 'live_scored' && /skm[\s-]*3/i.test(`${maps.seasonsMap.get(match.season_id)?.display_name || ''} ${maps.seasonsMap.get(match.season_id)?.name || ''} ${maps.seasonsMap.get(match.season_id)?.slug || ''}`))) && (
            <Link
              to={`/matches/${matchId}/score`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-semibold transition-colors"
            >
              {isLive ? (
                <>
                  <Swords className="w-3.5 h-3.5" /> Open Scorer Console
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5" /> Edit Match
                </>
              )}
            </Link>
          )}
        </div>
      </div>

      {/* Match Header Hero */}
      <div
        className="analytics-card p-6 text-white border-line space-y-4"
        style={{ background: 'linear-gradient(135deg, var(--skm-sidebar-bg) 0%, var(--skm-primary) 100%)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                LIVE MATCH
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> {match.status.toUpperCase()}
              </span>
            )}
            <span className="text-xs text-white/80">{season?.display_name}</span>
            {category && <CategoryPill category={category.name} />}
            <span className="text-xs text-white/65">• {formatDateDisplay(match)}</span>
          </div>
          {match.venue && <span className="text-xs text-white/65">{match.venue}</span>}
        </div>

        <h1 className="text-xl sm:text-2xl font-display font-bold">{match.title}</h1>

        {/* Innings Score Pills */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {inningsList.map((inn) => {
            const tm = maps.teamsMap.get(inn.batting_team_id);
            const innBalls = deliveries.filter((d) => d.innings_id === inn.id);
            const sc = buildInningsScorecard(inn, innBalls, maps.playersMap, powerOverEnabled);
            return (
              <button
                key={inn.id}
                onClick={() => setActiveInningsTab(inn.innings_number)}
                className={`p-4 rounded-xl border text-left transition-all ${
                  activeInningsTab === inn.innings_number
                    ? 'bg-white/15 border-accent ring-1 ring-accent/40'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="text-xs text-white/80 font-semibold">{tm?.name || `Innings ${inn.innings_number}`}</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-display font-extrabold tabular-nums">
                    {sc?.totalRuns || 0}/{sc?.totalWickets || 0}
                  </span>
                  <span className="text-sm text-white/80 tabular-nums">
                    ({sc?.oversDisplay || '0.0'} / {inn.overs_limit || match.overs_limit || 10} ov)
                  </span>
                </div>
                <div className="mt-1 text-xs text-white/65 tabular-nums">
                  CRR: {formatDecimal(sc?.crr || 0, 2)}
                  {inn.target_runs ? ` • Target: ${inn.target_runs}` : ''}
                </div>
              </button>
            );
          })}
        </div>

        {match.result_summary && (
          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-accent">
            <span>{match.result_summary}</span>
            {pomPlayer && (
              <span className="inline-flex items-center gap-1.5 text-amber-300 text-xs">
                <Trophy className="w-4 h-4" /> Player of the Match: {pomPlayer.full_name}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Suggested MOM (MVP Points) on Completed Matches */}
      {!isLive && suggestedMomContenders.length > 0 && (
        <div className="analytics-card p-4 sm:p-5 border-amber-400/35 bg-amber-500/5 space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            <Award className="w-4 h-4" />
            <span>Suggested MOM (MVP Points)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {suggestedMomContenders.map((c, idx) => (
              <div
                key={c.playerId}
                title={c.tooltipText}
                className={`px-3 py-2 rounded-xl border text-xs ${
                  idx === 0
                    ? 'border-amber-400/60 bg-amber-500/15 text-ink'
                    : 'border-line bg-surface text-ink'
                }`}
              >
                <div className="font-bold flex items-center justify-between gap-3">
                  <span>
                    {c.name}
                    {c.teamShort ? ` (${c.teamShort})` : ''}
                  </span>
                  <span className="font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                    {formatMvpPoints(c.impactScore)} pts
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 tabular-nums">{c.summary}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Prominent "At the Crease" Live Bar */}
      {isLive && activeInnings && scorecard && (striker || nonStriker || currentBowler) && (
        <div className="analytics-card p-4 sm:p-5 border-accent/35 bg-accent/5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent-text">
              <Zap className="w-3.5 h-3.5" />
              <span>At the Crease</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
              <span className="px-2.5 py-1 rounded-lg bg-surface border border-line font-semibold text-ink">
                Partnership: {scorecard.currentPartnership.runs} ({scorecard.currentPartnership.balls}b)
              </span>
              {targetRuns && runsNeeded !== null ? (
                <span className="px-2.5 py-1 rounded-lg bg-accent/15 border border-accent/30 font-semibold text-accent-text">
                  Need {runsNeeded} in {ballsRemaining}b • RRR {rrr !== null ? formatDecimal(rrr, 2) : '—'}
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-surface border border-line text-ink-muted font-medium">
                  CRR {formatDecimal(scorecard.crr || 0, 2)}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Striker */}
            <div className="p-3 rounded-xl bg-surface border border-accent/40 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-accent-text mb-1">
                  Striker ★
                </div>
                {striker ? (
                  <PlayerLink
                    playerId={striker.playerId}
                    name={striker.name}
                    avatarUrl={striker.avatarUrl}
                    subtitle={`SR ${formatDecimal(striker.strikeRate, 1)}`}
                  />
                ) : (
                  <span className="text-xs text-ink-muted">Not selected</span>
                )}
              </div>
              {striker && (
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-lg font-display font-extrabold text-ink">
                    {striker.runs} <span className="text-xs font-normal text-ink-muted">({striker.balls})</span>
                  </div>
                  <div className="text-[11px] text-ink-muted">{striker.fours}×4 • {striker.sixes}×6</div>
                </div>
              )}
            </div>

            {/* Non-Striker */}
            <div className="p-3 rounded-xl bg-surface border border-line flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-1">
                  Non-Striker
                </div>
                {nonStriker ? (
                  <PlayerLink
                    playerId={nonStriker.playerId}
                    name={nonStriker.name}
                    avatarUrl={nonStriker.avatarUrl}
                    subtitle={`SR ${formatDecimal(nonStriker.strikeRate, 1)}`}
                  />
                ) : (
                  <span className="text-xs text-ink-muted">Not selected</span>
                )}
              </div>
              {nonStriker && (
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-lg font-display font-bold text-ink">
                    {nonStriker.runs} <span className="text-xs font-normal text-ink-muted">({nonStriker.balls})</span>
                  </div>
                  <div className="text-[11px] text-ink-muted">{nonStriker.fours}×4 • {nonStriker.sixes}×6</div>
                </div>
              )}
            </div>

            {/* Bowler */}
            <div className="p-3 rounded-xl bg-surface border border-line flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-1">
                  Bowler
                </div>
                {currentBowler ? (
                  <PlayerLink
                    playerId={currentBowler.playerId}
                    name={currentBowler.name}
                    avatarUrl={currentBowler.avatarUrl}
                    subtitle={`Econ ${formatDecimal(currentBowler.economy, 2)}`}
                  />
                ) : (
                  <span className="text-xs text-ink-muted">Selecting bowler...</span>
                )}
              </div>
              {currentBowler && (
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-lg font-display font-bold text-accent-text">
                    {currentBowler.wickets}/{currentBowler.runs}
                  </div>
                  <div className="text-[11px] text-ink-muted">{currentBowler.oversDisplay} ov • {currentBowler.maidens}M</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {!activeInnings || !scorecard ? (
        <div className="analytics-card p-8 text-center text-sm text-ink-muted">
          Match has not started scoring yet.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Batting Scorecard */}
          <div className="analytics-card overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-display font-bold text-ink">
                {maps.teamsMap.get(activeInnings.batting_team_id)?.name} Batting Scorecard
              </h2>
              <span className="text-xs text-ink-muted tabular-nums">
                Extras: {activeInnings.extras_total} (b {activeInnings.extras_byes}, lb {activeInnings.extras_legbyes}, w {activeInnings.extras_wides}, nb {activeInnings.extras_noballs}, p {activeInnings.extras_penalty})
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-ink-muted text-xs border-b border-line">
                  <tr>
                    <th className="py-3 px-4 text-left">Batter</th>
                    <th className="py-3 px-3 text-left">Dismissal</th>
                    <th className="py-3 px-3 text-right">R</th>
                    <th className="py-3 px-3 text-right">B</th>
                    <th className="py-3 px-3 text-right">4s</th>
                    <th className="py-3 px-3 text-right">6s</th>
                    <th className="py-3 px-4 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {scorecard.batters.map((b) => {
                    const atCrease = isLive && !b.dismissed && (b.isStriker || b.isNonStriker);
                    return (
                      <tr
                        key={b.playerId}
                        className={`transition-colors ${
                          atCrease
                            ? 'bg-accent/10 hover:bg-accent/15'
                            : 'hover:bg-surface-hover'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <PlayerLink
                              playerId={b.playerId}
                              name={`${b.name}${b.isStriker ? ' ★' : ''}`}
                              avatarUrl={b.avatarUrl}
                            />
                            {atCrease && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-accent/20 text-accent-text shrink-0">
                                {b.isStriker ? 'On Strike' : 'Crease'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-ink-muted">{b.dismissalText}</td>
                        <td className="py-3 px-3 text-right font-bold tabular-nums text-ink">{b.runs}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{b.balls}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{b.fours}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{b.sixes}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink-muted">{formatDecimal(b.strikeRate, 1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {yetToBatPlayers.length > 0 && (
              <div className="px-5 py-3.5 border-t border-line bg-surface-muted/60 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted mr-1">
                  Yet to Bat:
                </span>
                {yetToBatPlayers.map((p) => (
                  <span
                    key={p.id}
                    className="px-2.5 py-1 rounded-lg bg-surface border border-line text-xs"
                  >
                    <PlayerLink playerId={p.id} name={p.full_name} showAvatar={false} />
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Bowling Scorecard */}
          <div className="analytics-card overflow-hidden">
            <div className="px-5 py-4 border-b border-line">
              <h2 className="text-base font-display font-bold text-ink">
                {maps.teamsMap.get(activeInnings.bowling_team_id)?.name} Bowling Scorecard
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-ink-muted text-xs border-b border-line">
                  <tr>
                    <th className="py-3 px-4 text-left">Bowler</th>
                    <th className="py-3 px-3 text-right">O</th>
                    <th className="py-3 px-3 text-right">M</th>
                    <th className="py-3 px-3 text-right">R</th>
                    <th className="py-3 px-3 text-right">W</th>
                    <th className="py-3 px-4 text-right">ECO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {scorecard.bowlers.map((bw) => {
                    const isBowlingNow = isLive && bw.isCurrent;
                    return (
                      <tr
                        key={bw.playerId}
                        className={`transition-colors ${
                          isBowlingNow
                            ? 'bg-accent/10 hover:bg-accent/15'
                            : 'hover:bg-surface-hover'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <PlayerLink
                              playerId={bw.playerId}
                              name={`${bw.name}${bw.isCurrent ? ' *' : ''}`}
                              avatarUrl={bw.avatarUrl}
                            />
                            {isBowlingNow && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-accent/20 text-accent-text shrink-0">
                                Bowling
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink">{bw.oversDisplay}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink">{bw.maidens}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-ink">{bw.runs}</td>
                        <td className="py-3 px-3 text-right font-bold tabular-nums text-accent-text">{bw.wickets}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink-muted">{formatDecimal(bw.economy, 2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Fall of Wickets & Over-by-Over */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="analytics-card p-5 space-y-2">
              <h3 className="text-base font-display font-bold text-ink">Fall of Wickets</h3>
              {scorecard.fow.length === 0 ? (
                <p className="text-sm text-ink-muted">No wickets fallen.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {scorecard.fow.map((f) => (
                    <span key={f.wicketNumber} className="px-3 py-1.5 rounded-lg bg-surface-muted border border-line text-xs font-medium text-ink">
                      <strong>{f.score}-{f.wicketNumber}</strong> ({f.playerName}, {f.overDisplay} ov)
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="analytics-card p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-display font-bold text-ink">Over-by-Over Summary</h3>
                <span className="text-[11px] text-ink-muted">
                  {isLive ? 'Newest over first' : 'Chronological'}
                </span>
              </div>
              {orderedOvers.length === 0 ? (
                <p className="text-sm text-ink-muted">No deliveries bowled yet.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {orderedOvers.map((ov) => (
                    <div key={ov.overNumber} className="flex items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-surface-muted border border-line">
                      <span className="font-bold text-ink shrink-0 max-w-[160px] truncate tabular-nums">
                        {ov.bowlerName || `Ov ${ov.overNumber}`} <span className="font-normal text-ink-muted">({ov.runs}r)</span>
                      </span>
                      <div className="flex flex-wrap gap-1 justify-end">
                        {ov.balls.map((b) => (
                          <PublicBallPill key={b.id} ball={b} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
