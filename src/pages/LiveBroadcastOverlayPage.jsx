import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useCricketData } from '../context/DataContext';
import { formatDecimal } from '../lib/cricketStats';
import { buildInningsScorecard, isPowerOverEnabledForMatch } from '../lib/liveScoringEngine';
import {
  BroadcastCelebrationOverlay,
  detectCelebrationEvent,
  seedCelebrationState,
} from '../components/live/BroadcastCelebrationOverlay';

/** Sponsor video player that attempts unmuted autoplay first and falls back to muted if blocked. */
/** Sponsor video player that attempts unmuted autoplay first and falls back to muted if blocked. */
function SponsorVideoPlayer({ src, onEnded, className }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !src) return;
    el.muted = false;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        el.muted = true;
        el.play().catch(() => { });
      });
    }
  }, [src]);

  return (
    <video
      ref={videoRef}
      src={src}
      autoPlay
      playsInline
      onEnded={onEnded}
      className={className}
    />
  );
}

/** Shorten long names cleanly for tight TV lower-third broadcast bars. */
function formatBroadcastName(fullName) {
  const clean = (fullName || 'TBD').trim();
  if (!clean) return 'TBD';
  const parts = clean.split(/\s+/);
  if (parts.length >= 2 && clean.length > 14) {
    return `${parts[0][0].toUpperCase()}. ${parts[parts.length - 1].toUpperCase()}`;
  }
  return clean.toUpperCase();
}

function TeamCrest({ team, fallbackCode = 'SKM' }) {
  const bg = team?.primary_color || '#18110B';
  const border = team?.secondary_color || '#F59E0B';
  const code = (team?.short_code || team?.name?.slice(0, 3) || fallbackCode).toUpperCase();

  if (team?.logo_url) {
    return (
      <img
        src={team.logo_url}
        alt={team.name || code}
        className="w-8 h-8 sm:w-9 sm:h-9 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] shrink-0"
      />
    );
  }

  return (
    <div
      className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center font-extrabold text-[10px] sm:text-[11px] tracking-wider text-white shadow-md shrink-0 border-2"
      style={{ backgroundColor: bg, borderColor: border }}
    >
      {code}
    </div>
  );
}

/**
 * Transparent TV-style lower-third scoreboard overlay for OBS Browser Source and PRISM Live Studio.
 * Supports /matches/:id/overlay (pinned match) and /overlay/live (auto-follows active LIVE match).
 * Optional query params: ?bottom=14 (px), ?scale=1, ?bg=green (chroma key fallback).
 */
export function LiveBroadcastOverlayPage({ embedded = false, matchIdOverride = null } = {}) {
  const { id: paramMatchId } = useParams();
  const routeMatchId = matchIdOverride || paramMatchId || null;
  const [searchParams] = useSearchParams();
  const { maps } = useCricketData();

  const [resolvedMatchId, setResolvedMatchId] = useState(routeMatchId || null);
  const [match, setMatch] = useState(null);
  const [inningsList, setInningsList] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [broadcastCtrl, setBroadcastCtrl] = useState(null);
  const [tickerCtrl, setTickerCtrl] = useState(null);
  const [dismissedTriggerAt, setDismissedTriggerAt] = useState(null);
  const [dismissedTickerAt, setDismissedTickerAt] = useState(null);
  const [celebrationEvent, setCelebrationEvent] = useState(null);
  const seenBallIdsRef = useRef(new Set());
  const triggeredMilestonesRef = useRef(new Set());
  const seededMatchIdRef = useRef(null);
  const clearCelebration = useCallback(() => setCelebrationEvent(null), []);

  const DEFAULT_TICKER_TEXT =
    'Jayantkumar Ratilal Shah • Hema Shah • Chandrakant shah (Kaka) • Pratik Shah • Nilesh Kothari • Gajendra Chaturvedi • Atish Devani • Mayank Sanghvi • Well Wisher • Praful Jotangia • Well Wisher • Hitesh Asher • Well Wisher Overseas • Ravindra PAL • Khush Gohil • Jignesh Mehta • Upesh Desai • Hardik Mehta • Parin Vora • Well Wisher (Cold Drink) • Ravi Vishwakarma • Nandlal Bhai • Well Wisher Overseas • Jaideep • Vaibhav Shah • Harshil Sanghvi • Chandresh Sanghvi • Paresh Damania • Rajendra Salvi • Pradeep Bhai';
  const OLD_TICKER_PLACEHOLDERS = new Set([
    'ABC • DEF • FGH • IJK • LMN • Official SKM Society Cricket Sponsors',
    'Harshil Sanghvi • PJayantkumar Ratilal Shah • Hema Shah • Chandrakant shah (Kaka) • Pratik Shah • Nilesh Kothari • Gajendra Chaturvedi • Atish Devani • Mayank Sanghvi • Well Wisher • Praful Jotangia • Well Wisher • Hitesh Asher • Well Wisher Overseas • Ravindra PAL • Khush Gohil • Jignesh Mehta • Upesh Desai • Hardik Mehta • Parin Vora • Well Wisher (Cold Drink) • Ravi Vishwakarma • Nandlal Bhai • Well Wisher Overseas • Jaideep • Vaibhav Shah • Harshil Sanghvi • Chandresh Sanghvi • Paresh Damania • Rajendra Salvi • Pradeep Bhai',
  ]);

  const loadBroadcastControl = useCallback(async () => {
    const { data, error } = await supabase
      .from('broadcast_controls')
      .select('*')
      .in('id', ['global', 'ticker']);
    if (!error && Array.isArray(data)) {
      const globalRow = data.find((r) => r.id === 'global') || null;
      const tickerRow = data.find((r) => r.id === 'ticker') || null;
      if (globalRow) setBroadcastCtrl(globalRow);
      if (tickerRow) setTickerCtrl(tickerRow);
    }
  }, []);

  useEffect(() => {
    loadBroadcastControl();
    const ch = supabase
      .channel('overlay-broadcast-controls')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'broadcast_controls' }, loadBroadcastControl)
      .subscribe();
    const poll = setInterval(loadBroadcastControl, 4000);
    return () => {
      clearInterval(poll);
      supabase.removeChannel(ch);
    };
  }, [loadBroadcastControl]);

  const bgMode = searchParams.get('bg'); // 'green' or default transparent
  const bottomPx = Number(searchParams.get('bottom'));
  const scaleParam = Number(searchParams.get('scale'));
  const hasCustomBottom = Number.isFinite(bottomPx) && bottomPx >= 0 && bottomPx <= 240;
  const scale = Number.isFinite(scaleParam) && scaleParam >= 0.5 && scaleParam <= 2 ? scaleParam : 1;

  // Ensure document root stays transparent unless embedded or chroma-key green (?bg=green)
  useEffect(() => {
    if (embedded) return undefined;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlBg = html.style.background;
    const prevBodyBg = body.style.background;
    const prevBodyBgColor = body.style.backgroundColor;

    const bgValue = bgMode === 'green' ? '#00b140' : 'transparent';
    html.style.background = bgValue;
    body.style.background = bgValue;
    body.style.backgroundColor = bgValue;

    return () => {
      html.style.background = prevHtmlBg;
      body.style.background = prevBodyBg;
      body.style.backgroundColor = prevBodyBgColor;
    };
  }, [bgMode, embedded]);

  // Keep resolvedMatchId synced with route param or discover the latest active LIVE match
  const discoverLiveMatch = useCallback(async () => {
    if (routeMatchId) {
      setResolvedMatchId(routeMatchId);
      return routeMatchId;
    }
    const { data, error } = await supabase
      .from('matches')
      .select('id')
      .eq('status', 'live')
      .order('created_at', { ascending: false })
      .limit(1);
    if (!error) {
      const nextId = data?.[0]?.id || null;
      setResolvedMatchId(nextId);
      return nextId;
    }
    return null;
  }, [routeMatchId]);

  const loadMatchState = useCallback(
    async (explicitId = null) => {
      const targetId = explicitId || routeMatchId || resolvedMatchId;
      if (!targetId) {
        setMatch(null);
        setInningsList([]);
        setDeliveries([]);
        setInitialLoaded(true);
        return;
      }

      const [mRes, innRes, delRes] = await Promise.all([
        supabase.from('matches').select('*').eq('id', targetId).maybeSingle(),
        supabase.from('match_innings').select('*').eq('match_id', targetId).order('innings_number'),
        supabase.from('ball_events').select('*').eq('match_id', targetId).order('sequence_number'),
      ]);

      if (!mRes.error && mRes.data) {
        const nextMatch = mRes.data;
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
      }
      setInitialLoaded(true);
    },
    [routeMatchId, resolvedMatchId, maps.playersMap]
  );

  // Initial load & live match auto-discovery for /overlay/live
  useEffect(() => {
    let cancelled = false;
    async function init() {
      const id = await discoverLiveMatch();
      if (!cancelled) {
        await loadMatchState(id);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [discoverLiveMatch, loadMatchState]);

  // Listen to matches changes when on auto-switching /overlay/live so switching between matches is automatic
  useEffect(() => {
    if (routeMatchId) return undefined;
    const ch = supabase
      .channel('overlay-live-discovery')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, async () => {
        const id = await discoverLiveMatch();
        await loadMatchState(id);
      })
      .subscribe();

    const discoveryPoll = setInterval(async () => {
      const id = await discoverLiveMatch();
      await loadMatchState(id);
    }, 6000);

    return () => {
      clearInterval(discoveryPoll);
      supabase.removeChannel(ch);
    };
  }, [routeMatchId, discoverLiveMatch, loadMatchState]);

  // Subscribe to Realtime updates + polling fallback for the active match
  useEffect(() => {
    if (!resolvedMatchId) return undefined;

    const refresh = () => loadMatchState(resolvedMatchId);
    const ch = supabase
      .channel(`overlay-match-${resolvedMatchId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches', filter: `id=eq.${resolvedMatchId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_innings', filter: `match_id=eq.${resolvedMatchId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ball_events', filter: `match_id=eq.${resolvedMatchId}` }, refresh)
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    const intervalMs = realtimeConnected ? 8000 : 3000;
    const poll = setInterval(refresh, intervalMs);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(ch);
    };
  }, [resolvedMatchId, realtimeConnected, loadMatchState]);

  const activeInnings = useMemo(() => {
    if (!inningsList.length) return null;
    const currentNum = match?.current_innings_number || 1;
    return (
      inningsList.find((i) => i.innings_number === currentNum) ||
      inningsList[inningsList.length - 1]
    );
  }, [inningsList, match?.current_innings_number]);

  const powerOverEnabled = useMemo(
    () => isPowerOverEnabledForMatch(match, maps.categoriesMap),
    [match, maps.categoriesMap]
  );

  const scorecard = useMemo(() => {
    if (!activeInnings) return null;
    const innDel = deliveries.filter((d) => d.innings_id === activeInnings.id);
    return buildInningsScorecard(activeInnings, innDel, maps.playersMap, powerOverEnabled);
  }, [activeInnings, deliveries, maps.playersMap, powerOverEnabled]);

  const inn1Scorecard = useMemo(() => {
    const inn1 = inningsList.find((i) => i.innings_number === 1);
    if (!inn1) return null;
    const inn1Del = deliveries.filter((d) => d.innings_id === inn1.id);
    return buildInningsScorecard(inn1, inn1Del, maps.playersMap, powerOverEnabled);
  }, [inningsList, deliveries, maps.playersMap, powerOverEnabled]);

  const tickerDurationSec = useMemo(() => {
    const parsed = Number(tickerCtrl?.sponsor_video_url);
    return Number.isFinite(parsed) && parsed >= 15 && parsed <= 300 ? parsed : 75;
  }, [tickerCtrl?.sponsor_video_url]);

  const sponsorVideoSrc = useMemo(() => {
    const raw = broadcastCtrl?.sponsor_video_url;
    if (!raw) return null;
    if (raw.startsWith('/')) {
      const sep = raw.includes('?') ? '&' : '?';
      return `${raw}${sep}v=${encodeURIComponent(broadcastCtrl?.updated_at || '1')}`;
    }
    return raw;
  }, [broadcastCtrl?.sponsor_video_url, broadcastCtrl?.updated_at]);

  const handleSponsorVideoEnded = useCallback(async () => {
    const triggerTs = broadcastCtrl?.updated_at;
    setDismissedTriggerAt(triggerTs);
    try {
      await supabase
        .from('broadcast_controls')
        .update({ sponsor_active: false, updated_at: new Date().toISOString() })
        .eq('id', 'global');
    } catch {
      // ignore if anon lacks RLS update permission; LiveScoringPage timer also resets it
    }
  }, [broadcastCtrl?.updated_at]);

  const handleTickerEnded = useCallback(async () => {
    const triggerTs = tickerCtrl?.updated_at;
    setDismissedTickerAt(triggerTs);
    try {
      await supabase
        .from('broadcast_controls')
        .update({ sponsor_active: false, updated_at: new Date().toISOString() })
        .eq('id', 'ticker');
    } catch {
      // ignore if anon lacks RLS update permission; LiveScoringPage timer also resets it
    }
  }, [tickerCtrl?.updated_at]);

  const containerStyle = {
    bottom: hasCustomBottom ? `${bottomPx}px` : undefined,
    transform: scale !== 1 ? `scale(${scale})` : undefined,
    transformOrigin: 'bottom center',
  };

  const positionClass = embedded ? 'absolute' : 'fixed';
  const rootClass = embedded
    ? 'relative w-full h-full bg-transparent pointer-events-none select-none overflow-hidden'
    : 'w-screen h-screen bg-transparent pointer-events-none select-none overflow-hidden';

  if (!initialLoaded) {
    return <div className={rootClass} />;
  }

  // Friendly minimal waiting pill when no match is live yet on /overlay/live
  if (!match || !activeInnings || !scorecard) {
    return (
      <div className={rootClass}>
        <div
          style={containerStyle}
          className={`${positionClass} inset-x-0 bottom-3 sm:bottom-5 flex justify-center px-3`}
        >
          <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#18110B]/90 border border-amber-400/60 text-amber-100 shadow-xl backdrop-blur-sm">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs sm:text-sm font-bold tracking-wide uppercase">
              {match ? `${match.title} • Ready to start` : 'SKM Cricket • Waiting for Live Match'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const battingTeam = maps.teamsMap.get(activeInnings.batting_team_id);
  const bowlingTeam = maps.teamsMap.get(activeInnings.bowling_team_id);
  const category = maps.categoriesMap.get(match.category_id);

  const striker =
    scorecard.batters.find((b) => b.isStriker) ||
    scorecard.batters.find((b) => !b.dismissed) ||
    null;
  const nonStriker =
    scorecard.batters.find((b) => b.isNonStriker && b.playerId !== striker?.playerId) ||
    scorecard.batters.find((b) => !b.dismissed && b.playerId !== striker?.playerId) ||
    null;
  const currentBowler =
    scorecard.bowlers.find((bw) => bw.isCurrent) ||
    scorecard.bowlers[scorecard.bowlers.length - 1] ||
    null;

  const oversLimit = activeInnings.overs_limit || match.overs_limit || match.overs_per_innings || 10;
  const totalAllowedBalls = oversLimit * 6;
  const legalBalls = scorecard.legalBalls || 0;
  const currentOverNum = Math.floor(legalBalls / 6) + 1;
  const isPowerOver = powerOverEnabled && match.status === 'live' && currentOverNum === 4;

  const isChase =
    activeInnings.innings_number === 2 ||
    Boolean(activeInnings.target_runs || match.target_runs);
  const targetRuns =
    activeInnings.target_runs ||
    match.target_runs ||
    (inn1Scorecard ? inn1Scorecard.totalRuns + 1 : 0);
  const runsNeeded = Math.max(0, targetRuns - scorecard.totalRuns);
  const ballsLeft = Math.max(0, totalAllowedBalls - legalBalls);

  const recentOverBalls = scorecard.overs?.[0]?.balls?.slice(-6) || [];
  const lastBall = recentOverBalls[recentOverBalls.length - 1] || null;
  const isBoundaryOrWicket =
    lastBall && (lastBall.is_wicket || lastBall.is_four || lastBall.is_six);

  const showSponsorOverlay =
    Boolean(broadcastCtrl?.sponsor_active) &&
    broadcastCtrl?.updated_at !== dismissedTriggerAt;
  const isFullscreenSponsor = showSponsorOverlay && broadcastCtrl?.display_mode !== 'corner';
  const showTicker =
    Boolean(tickerCtrl?.sponsor_active) &&
    tickerCtrl?.updated_at !== dismissedTickerAt;
  const rawTickerTitle = tickerCtrl?.sponsor_title?.trim();
  const tickerText =
    !rawTickerTitle || OLD_TICKER_PLACEHOLDERS.has(rawTickerTitle)
      ? DEFAULT_TICKER_TEXT
      : rawTickerTitle;

  const sponsorOverlayEl = showSponsorOverlay ? (
    isFullscreenSponsor ? (
      <div
        className={`${positionClass} inset-0 z-50 flex items-center justify-center ${broadcastCtrl.sponsor_video_url ? 'bg-black' : 'bg-black/95 p-4 sm:p-8'
          }`}
      >
        {sponsorVideoSrc ? (
          <SponsorVideoPlayer
            key={`${sponsorVideoSrc}-${broadcastCtrl.updated_at}`}
            src={sponsorVideoSrc}
            onEnded={handleSponsorVideoEnded}
            className="w-full h-full object-contain bg-black"
          />
        ) : (
          <div className="w-full max-w-2xl rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-[#18110B] via-[#271B10] to-[#18110B] text-amber-50 p-6 sm:p-10 text-center shadow-2xl space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-[#18110B] text-xs font-black tracking-widest uppercase">
              Official Sponsor Break
            </div>
            <h2 className="text-2xl sm:text-4xl font-display font-black tracking-wide text-amber-200 uppercase break-words">
              {broadcastCtrl.sponsor_title || 'SKM Cricket Tournament Sponsor'}
            </h2>
            <p className="text-xs sm:text-sm text-amber-100/75">
              SKM Society Cricket • Live match coverage resumes shortly
            </p>
          </div>
        )}
      </div>
    ) : (
      <div className={`${positionClass} top-3 right-3 sm:top-5 sm:right-6 z-40 w-44 sm:w-64`}>
        {sponsorVideoSrc ? (
          <SponsorVideoPlayer
            key={`${sponsorVideoSrc}-${broadcastCtrl.updated_at}`}
            src={sponsorVideoSrc}
            onEnded={handleSponsorVideoEnded}
            className="w-full aspect-video object-cover rounded-xl border-2 border-amber-400 shadow-2xl bg-black"
          />
        ) : (
          <div className="rounded-xl border-2 border-amber-400 bg-[#18110B]/95 text-amber-50 px-3.5 py-2.5 shadow-2xl">
            <div className="text-[10px] font-black tracking-widest text-amber-400 uppercase">
              Sponsored By
            </div>
            <div className="text-xs sm:text-sm font-bold truncate mt-0.5">
              {broadcastCtrl.sponsor_title || 'Official Sponsor'}
            </div>
          </div>
        )}
      </div>
    )
  ) : null;

  const tickerEl = showTicker ? (
    <div
      className="w-full max-w-[1280px] h-6 sm:h-7 mb-1 rounded-lg bg-[#18110B]/95 border border-amber-400/70 text-amber-100 flex items-center overflow-hidden shadow-lg"
    >
      <div className="px-2.5 h-full flex items-center bg-amber-400 text-[#18110B] text-[10px] font-black uppercase tracking-widest shrink-0 z-10">
        Sponsors
      </div>
      <div className="flex-1 overflow-hidden relative">
        <div
          key={tickerCtrl?.updated_at || 'ticker'}
          onAnimationEnd={handleTickerEnded}
          style={{ animationDuration: `${tickerDurationSec}s` }}
          className="animate-skm-ticker-once text-[11px] sm:text-xs font-bold tracking-wide text-amber-200 whitespace-nowrap"
        >
          <span>{tickerText}</span>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className={rootClass}>
      <BroadcastCelebrationOverlay event={celebrationEvent} onDone={clearCelebration} />
      {sponsorOverlayEl}
      <div
        className={`${positionClass} inset-x-0 bottom-2 sm:bottom-3 px-2 sm:px-6 flex justify-center pointer-events-none`}
      >
        <div
          style={containerStyle}
          className="w-full max-w-[1280px] flex flex-col items-center gap-1 pointer-events-auto"
        >
          {tickerEl}
          {/* Optional subtle top pill row for Power Over / Boundary / Category */}
          <div className="w-full max-w-[1280px] flex items-center justify-between px-2 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded bg-[#18110B]/90 text-amber-300 border border-amber-400/50 shadow">
                {category ? `SKM-3 • ${category.name}` : 'SKM LIVE'}
              </span>
              {isPowerOver && (
                <span className="px-2 py-0.5 rounded bg-amber-400 text-[#18110B] shadow animate-pulse">
                  ⚡ POWER OVER (2X RUNS | -5 WKT)
                </span>
              )}
            </div>
            {isBoundaryOrWicket && match.status === 'live' && (
              <span
                className={`px-2.5 py-0.5 rounded shadow font-black ${lastBall.is_wicket
                  ? 'bg-rose-600 text-white'
                  : lastBall.is_six
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-sky-400 text-slate-950'
                  }`}
              >
                {lastBall.is_wicket ? 'WICKET!' : lastBall.is_six ? 'SIX!' : 'FOUR!'}
              </span>
            )}
          </div>

          {/* Main Broadcast Scoreboard Strip */}
          <div className="w-full max-w-[1280px] rounded-xl overflow-hidden shadow-[0_10px_30px_rgba(0,0,0,0.45)] border-2 border-amber-300/80 bg-gradient-to-r from-[#FACC15] via-[#FDE047] to-[#F59E0B] text-[#18110B] flex items-stretch">
            {/* Left Gold Accent Strip + Batting Team Crest */}
            <div className="flex items-center gap-2 sm:gap-2.5 pl-2 sm:pl-3 pr-2 sm:pr-3.5 py-1 bg-gradient-to-b from-amber-300/40 to-amber-500/30 border-r border-amber-900/15">
              <TeamCrest team={battingTeam} fallbackCode="BAT" />

              {/* Two Active Batters */}
              <div className="min-w-[125px] sm:min-w-[195px] space-y-0">
                {/* Striker */}
                <div className="flex items-center justify-between gap-2 sm:gap-3.5 text-[11px] sm:text-[13px] leading-tight font-extrabold">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-[#18110B] text-[10px] font-black shrink-0" aria-hidden="true">
                      ▸
                    </span>
                    <span className="truncate">{formatBroadcastName(striker?.name)}</span>
                  </div>
                  <div className="flex items-baseline gap-1.5 sm:gap-2 tabular-nums shrink-0">
                    <span className="text-xs sm:text-base font-black">{striker ? striker.runs : 0}</span>
                    <span className="text-[10px] sm:text-[11px] font-bold opacity-80">
                      {striker ? striker.balls : 0}
                    </span>
                  </div>
                </div>

                {/* Non-Striker */}
                <div className="flex items-center justify-between gap-2 sm:gap-3.5 text-[11px] sm:text-[13px] leading-tight font-bold opacity-90">
                  <div className="flex items-center gap-1 min-w-0 pl-3 sm:pl-3.5">
                    <span className="truncate">{formatBroadcastName(nonStriker?.name)}</span>
                  </div>
                  <div className="flex items-baseline gap-1.5 sm:gap-2 tabular-nums shrink-0">
                    <span className="text-xs sm:text-base font-extrabold">{nonStriker ? nonStriker.runs : 0}</span>
                    <span className="text-[10px] sm:text-[11px] font-semibold opacity-80">
                      {nonStriker ? nonStriker.balls : 0}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Center Dark Team Name Block */}
            <div className="bg-[#18110B] text-amber-50 px-2.5 sm:px-4 py-1 flex flex-col justify-center items-center text-center min-w-[74px] sm:min-w-[120px] -skew-x-6 mx-[-4px] z-10">
              <div className="skew-x-6 leading-none">
                <div className="text-[8px] sm:text-[10px] font-bold tracking-widest text-amber-300 uppercase">
                  {battingTeam?.short_code || 'TEAM'}
                </div>
                <div className="text-[11px] sm:text-sm font-black tracking-wide uppercase truncate max-w-[82px] sm:max-w-[125px] mt-0.5">
                  {(battingTeam?.name || 'BATTING').toUpperCase()}
                </div>
              </div>
            </div>

            {/* Center Cream Score Block */}
            <div className="bg-[#FEF3C7] text-[#18110B] px-3 sm:px-5 py-1 flex items-center justify-center -skew-x-6 z-10 border-x border-amber-900/20">
              <div className="skew-x-6 text-base sm:text-2xl font-black leading-none tracking-tight tabular-nums whitespace-nowrap">
                {scorecard.totalRuns}-{scorecard.totalWickets}
              </div>
            </div>

            {/* Adjacent Dark Overs / Balls Block */}
            <div className="bg-[#18110B] text-white px-2.5 sm:px-4 py-1 flex flex-col justify-center items-center text-center -skew-x-6 mx-[-4px] z-10">
              <div className="skew-x-6 leading-tight tabular-nums">
                <div className="text-[8px] sm:text-[10px] font-bold tracking-widest text-amber-300 uppercase">
                  OVERS
                </div>
                <div className="text-[11px] sm:text-base font-black leading-none">
                  {scorecard.oversDisplay}
                  <span className="text-[9px] sm:text-[11px] font-semibold text-amber-200/80">
                    /{oversLimit}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Gold Block: Chase Target OR Current Bowler + Recent Balls */}
            <div className="flex-1 flex items-center justify-between gap-2 pl-3 sm:pl-4 pr-2 sm:pr-3 py-1">
              {match.status === 'completed' && match.result_summary ? (
                <div className="flex-1 text-center font-black text-xs sm:text-sm uppercase tracking-wide truncate px-2">
                  {match.result_summary}
                </div>
              ) : isChase ? (
                <div className="flex-1 flex items-center justify-between gap-2 sm:gap-4 min-w-0 tabular-nums">
                  <div className="min-w-0 leading-tight">
                    <div className="text-[8px] sm:text-[10px] font-extrabold uppercase opacity-80 tracking-wider">
                      BOWLER
                    </div>
                    <div className="text-[11px] sm:text-[14px] font-black uppercase truncate">
                      {formatBroadcastName(currentBowler?.name)}{' '}
                      {currentBowler
                        ? `${currentBowler.wickets}-${currentBowler.runs} (${currentBowler.oversDisplay})`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 sm:gap-3.5 shrink-0">
                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <div className="leading-none text-right text-[8px] sm:text-[10px] font-extrabold uppercase opacity-85">
                        <div>RUNS</div>
                        <div>NEED</div>
                      </div>
                      <span className="text-base sm:text-2xl font-black leading-none">{runsNeeded}</span>
                    </div>
                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <div className="leading-none text-right text-[8px] sm:text-[10px] font-extrabold uppercase opacity-85">
                        <div>BALLS</div>
                        <div>LEFT</div>
                      </div>
                      <span className="text-base sm:text-2xl font-black leading-none">{ballsLeft}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
                  <div className="min-w-0 leading-tight">
                    <div className="text-[9px] sm:text-[11px] font-extrabold uppercase opacity-80 tracking-wider">
                      BOWLER • CRR {formatDecimal(scorecard.crr || 0, 2)}
                    </div>
                    <div className="text-xs sm:text-[15px] font-black uppercase truncate tabular-nums">
                      {formatBroadcastName(currentBowler?.name)}{' '}
                      {currentBowler
                        ? `${currentBowler.wickets}-${currentBowler.runs} (${currentBowler.oversDisplay})`
                        : ''}
                    </div>
                  </div>

                  {/* Recent balls of current over (hidden on very narrow widths if needed, fits cleanly on landscape) */}
                  {recentOverBalls.length > 0 && (
                    <div className="hidden sm:flex items-center gap-1 shrink-0">
                      {recentOverBalls.map((b, idx) => (
                        <span
                          key={b.id || idx}
                          className={`px-1.5 py-0.5 rounded text-[10px] sm:text-xs font-black tabular-nums ${b.is_wicket
                            ? 'bg-rose-600 text-white'
                            : b.is_six
                              ? 'bg-emerald-700 text-white'
                              : b.is_four
                                ? 'bg-sky-700 text-white'
                                : 'bg-[#18110B]/90 text-amber-200'
                            }`}
                        >
                          {b.badge}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bowling Team Crest */}
              <TeamCrest team={bowlingTeam} fallbackCode="BWL" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
