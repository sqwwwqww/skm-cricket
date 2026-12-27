import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  RotateCcw,
  Undo2,
  ArrowLeftRight,
  Wifi,
  WifiOff,
  RefreshCw,
  Eye,
  Flag,
  Edit3,
  Trash2,
  UserPlus,
  Sparkles,
  Check,
  X,
  Lock,
  Tv,
  Play,
  Square,
  Settings2,
  Award,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useCricketData } from '../context/DataContext';
import {
  ballsToOversDisplay,
  formatDecimal,
  calculateMatchMvp,
  formatMvpPoints,
} from '../lib/cricketStats';
import {
  WICKET_TYPES,
  isPowerOverEnabledForMatch,
  buildDeliveryPayload,
  computeNextInningsState,
  buildInningsScorecard,
  recordDeliveryInSupabase,
  undoLastDeliveryInSupabase,
  editDeliveryInSupabase,
  deleteDeliveryInSupabase,
  getOfflineQueue,
  saveOfflineQueue,
} from '../lib/liveScoringEngine';
import { LoadingSkeleton, ErrorBanner, PlayerLink } from '../components/ui/AnimatedPrimitives';
import { ModalPortal } from '../components/ui/ModalPortal';

function BallPill({ badge, isWicket, isFour, isSix }) {
  let cls = 'bg-surface-muted text-ink border-line';
  if (isWicket) cls = 'bg-rose-600 text-white border-rose-700';
  else if (isSix) cls = 'bg-amber-500 text-white border-amber-600';
  else if (isFour) cls = 'bg-accent text-accent-contrast border-accent';

  return (
    <span className={`inline-flex items-center justify-center min-w-[34px] h-8 px-2 rounded-lg border text-xs font-bold tabular-nums ${cls}`}>
      {badge}
    </span>
  );
}

export function LiveScoringPage() {
  const { id: matchId } = useParams();
  const navigate = useNavigate();
  const {
    loading: globalLoading,
    session,
    players,
    memberships,
    maps,
    silentReload,
  } = useCricketData();

  const [match, setMatch] = useState(null);
  const [inningsList, setInningsList] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [matchPlayers, setMatchPlayers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [aiSuggestions, setAiSuggestions] = useState([]);
  const [pageLoading, setPageLoading] = useState(true);
  const [pageError, setPageError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [statusMsg, setStatusMsg] = useState(null);

  const latestMatchRef = useRef(null);
  const latestInningsListRef = useRef([]);
  const latestDeliveriesRef = useRef([]);
  const pendingWritesRef = useRef(0);
  const writeQueueRef = useRef(Promise.resolve());
  const globalSyncTimerRef = useRef(null);
  const realtimeTimerRef = useRef(null);

  // Offline queue state
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [offlineQueue, setOfflineQueue] = useState(() => getOfflineQueue(matchId));

  // Extra runs picker & Wicket modal & Delivery editor
  const [extraModal, setExtraModal] = useState(null); // { type: 'wide'|'no_ball'|'bye'|'leg_bye'|'penalty' }
  const [extraAddRuns, setExtraAddRuns] = useState(0);

  const [wicketModal, setWicketModal] = useState(false);
  const [wType, setWType] = useState('caught');
  const [wDismissedId, setWDismissedId] = useState('');
  const [wFielderId, setWFielderId] = useState('');
  const [wIncomingId, setWIncomingId] = useState('');
  const [wBatRuns, setWBatRuns] = useState(0);

  const [editingDelivery, setEditingDelivery] = useState(null);
  const [quickPlayerName, setQuickPlayerName] = useState('');
  const [quickPlayerTeam, setQuickPlayerTeam] = useState('');
  const [showAudit, setShowAudit] = useState(false);
  const [showAiStub, setShowAiStub] = useState(false);
  const [timelineTab, setTimelineTab] = useState('overs'); // 'overs' | 'scorecard'
  const [confirmDialog, setConfirmDialog] = useState(null); // { title, message, confirmLabel, tone, onConfirm }
  const [pomId, setPomId] = useState('');
  const [completeModalOpen, setCompleteModalOpen] = useState(false);

  // Live Broadcast Sponsor Break & Bottom Ticker controls (synced to /overlay/live via Supabase Realtime)
  const DEFAULT_TICKER_TEXT =
    'Jayantkumar Ratilal Shah • Hema Shah • Chandrakant shah (Kaka) • Pratik Shah • Nilesh Kothari • Gajendra Chaturvedi • Atish Devani • Mayank Sanghvi • Well Wisher • Praful Jotangia • Well Wisher • Hitesh Asher • Well Wisher Overseas • Ravindra PAL • Khush Gohil • Jignesh Mehta • Upesh Desai • Hardik Mehta • Parin Vora • Well Wisher (Cold Drink) • Ravi Vishwakarma • Nandlal Bhai • Well Wisher Overseas • Jaideep • Vaibhav Shah • Harshil Sanghvi • Chandresh Sanghvi • Paresh Damania • Rajendra Salvi • Pradeep Bhai';
  const OLD_TICKER_PLACEHOLDERS = new Set([
    'ABC • DEF • FGH • IJK • LMN • Official SKM Society Cricket Sponsors',
    'Harshil Sanghvi • PJayantkumar Ratilal Shah • Hema Shah • Chandrakant shah (Kaka) • Pratik Shah • Nilesh Kothari • Gajendra Chaturvedi • Atish Devani • Mayank Sanghvi • Well Wisher • Praful Jotangia • Well Wisher • Hitesh Asher • Well Wisher Overseas • Ravindra PAL • Khush Gohil • Jignesh Mehta • Upesh Desai • Hardik Mehta • Parin Vora • Well Wisher (Cold Drink) • Ravi Vishwakarma • Nandlal Bhai • Well Wisher Overseas • Jaideep • Vaibhav Shah • Harshil Sanghvi • Chandresh Sanghvi • Paresh Damania • Rajendra Salvi • Pradeep Bhai',
  ]);
  const DEFAULT_TICKER_DURATION_SEC = 75;
  const [broadcastCtrl, setBroadcastCtrl] = useState({
    sponsor_active: false,
    sponsor_title: 'Official Tournament Sponsor',
    sponsor_video_url: '',
    display_mode: 'fullscreen',
  });
  const [tickerCtrl, setTickerCtrl] = useState({
    sponsor_active: false,
    sponsor_title: DEFAULT_TICKER_TEXT,
    sponsor_video_url: String(DEFAULT_TICKER_DURATION_SEC),
    display_mode: 'fullscreen',
  });
  const [sponsorModalOpen, setSponsorModalOpen] = useState(false);
  const [sponsorBusy, setSponsorBusy] = useState(false);
  const [sponsorDraft, setSponsorDraft] = useState({
    sponsor_title: 'Official Tournament Sponsor',
    sponsor_video_url: '',
    display_mode: 'fullscreen',
    ticker_text: DEFAULT_TICKER_TEXT,
    ticker_duration_sec: DEFAULT_TICKER_DURATION_SEC,
  });

  const getTickerDurationSec = (ctrl) => {
    const n = Number(ctrl?.sponsor_video_url);
    return Number.isFinite(n) && n >= 15 && n <= 300 ? n : DEFAULT_TICKER_DURATION_SEC;
  };

  const loadBroadcastControl = useCallback(async () => {
    const { data } = await supabase
      .from('broadcast_controls')
      .select('*')
      .in('id', ['global', 'ticker']);
    if (Array.isArray(data)) {
      const globalRow = data.find((r) => r.id === 'global');
      const tickerRow = data.find((r) => r.id === 'ticker');
      if (globalRow) setBroadcastCtrl(globalRow);
      if (tickerRow) {
        const rawTitle = tickerRow.sponsor_title?.trim();
        setTickerCtrl({
          ...tickerRow,
          sponsor_title:
            !rawTitle || OLD_TICKER_PLACEHOLDERS.has(rawTitle) ? DEFAULT_TICKER_TEXT : rawTitle,
        });
      }
    }
  }, []);

  useEffect(() => {
    loadBroadcastControl();
    const ch = supabase
      .channel('scorer-broadcast-controls')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'broadcast_controls' }, loadBroadcastControl)
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [loadBroadcastControl]);

  // Auto-reset Sponsor button back to "Show Sponsor" when the sponsor video finishes
  useEffect(() => {
    if (!session || !broadcastCtrl?.sponsor_active || !broadcastCtrl?.sponsor_video_url) {
      return undefined;
    }
    let cancelled = false;
    let timerId = null;
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    const rawUrl = broadcastCtrl.sponsor_video_url;
    probe.src = rawUrl.startsWith('/')
      ? `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}v=${encodeURIComponent(broadcastCtrl.updated_at || '1')}`
      : rawUrl;

    const scheduleReset = (durationSec) => {
      if (cancelled || !Number.isFinite(durationSec) || durationSec <= 0) return;
      const startedAt = broadcastCtrl.updated_at ? Date.parse(broadcastCtrl.updated_at) : Date.now();
      const elapsed = Number.isFinite(startedAt) ? Math.max(0, Date.now() - startedAt) : 0;
      const remainingMs = Math.max(300, Math.ceil(durationSec * 1000) - elapsed + 400);
      timerId = setTimeout(async () => {
        if (cancelled) return;
        const { data } = await supabase
          .from('broadcast_controls')
          .update({ sponsor_active: false, updated_at: new Date().toISOString() })
          .eq('id', 'global')
          .select()
          .single();
        if (!cancelled && data) setBroadcastCtrl(data);
      }, remainingMs);
    };

    probe.onloadedmetadata = () => scheduleReset(probe.duration);
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      probe.src = '';
    };
  }, [session, broadcastCtrl?.sponsor_active, broadcastCtrl?.sponsor_video_url, broadcastCtrl?.updated_at]);

  // Auto-reset Ticker button back to "Show Ticker" when the ticker scroll finishes
  useEffect(() => {
    if (!session || !tickerCtrl?.sponsor_active) return undefined;
    const durationMs = getTickerDurationSec(tickerCtrl) * 1000;
    const startedAt = tickerCtrl.updated_at ? Date.parse(tickerCtrl.updated_at) : Date.now();
    const elapsed = Number.isFinite(startedAt) ? Math.max(0, Date.now() - startedAt) : 0;
    const remainingMs = Math.max(300, durationMs - elapsed + 400);
    const timerId = setTimeout(async () => {
      const { data } = await supabase
        .from('broadcast_controls')
        .update({ sponsor_active: false, updated_at: new Date().toISOString() })
        .eq('id', 'ticker')
        .select()
        .single();
      if (data) setTickerCtrl(data);
    }, remainingMs);
    return () => clearTimeout(timerId);
  }, [session, tickerCtrl?.sponsor_active, tickerCtrl?.updated_at, tickerCtrl?.sponsor_video_url]);

  const handleToggleSponsor = async () => {
    if (!session) return;
    const nextActive = !broadcastCtrl?.sponsor_active;
    setSponsorBusy(true);
    try {
      const { data, error } = await supabase
        .from('broadcast_controls')
        .upsert({
          id: 'global',
          sponsor_active: nextActive,
          sponsor_title: broadcastCtrl?.sponsor_title || 'Official Tournament Sponsor',
          sponsor_video_url: broadcastCtrl?.sponsor_video_url || null,
          display_mode: broadcastCtrl?.display_mode || 'fullscreen',
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw error;
      if (data) setBroadcastCtrl(data);
      setStatusMsg({
        tone: 'success',
        text: nextActive
          ? 'Sponsor overlay is now LIVE on YouTube / PRISM.'
          : 'Sponsor overlay hidden — back to live scoreboard.',
      });
    } catch (err) {
      setStatusMsg({ tone: 'error', text: err.message });
    } finally {
      setSponsorBusy(false);
    }
  };

  const handleToggleTicker = async () => {
    if (!session) return;
    const nextActive = !tickerCtrl?.sponsor_active;
    setSponsorBusy(true);
    try {
      const { data, error } = await supabase
        .from('broadcast_controls')
        .upsert({
          id: 'ticker',
          sponsor_active: nextActive,
          sponsor_title: tickerCtrl?.sponsor_title?.trim() || DEFAULT_TICKER_TEXT,
          sponsor_video_url: String(getTickerDurationSec(tickerCtrl)),
          display_mode: 'fullscreen',
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw error;
      if (data) setTickerCtrl(data);
      setStatusMsg({
        tone: 'success',
        text: nextActive
          ? 'Bottom sponsor ticker is now scrolling LIVE.'
          : 'Bottom sponsor ticker stopped.',
      });
    } catch (err) {
      setStatusMsg({ tone: 'error', text: err.message });
    } finally {
      setSponsorBusy(false);
    }
  };

  const handleSaveSponsorSettings = async (activateNow = false) => {
    if (!session) return;
    setSponsorBusy(true);
    try {
      const nextActive = activateNow ? true : Boolean(broadcastCtrl?.sponsor_active);
      const { data, error } = await supabase
        .from('broadcast_controls')
        .upsert({
          id: 'global',
          sponsor_active: nextActive,
          sponsor_title: sponsorDraft.sponsor_title.trim() || 'Official Tournament Sponsor',
          sponsor_video_url: sponsorDraft.sponsor_video_url.trim() || null,
          display_mode: sponsorDraft.display_mode === 'corner' ? 'corner' : 'fullscreen',
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw error;
      if (data) setBroadcastCtrl(data);

      const nextDurationSec = Math.min(300, Math.max(15, Number(sponsorDraft.ticker_duration_sec) || DEFAULT_TICKER_DURATION_SEC));
      const { data: tickerData, error: tickerErr } = await supabase
        .from('broadcast_controls')
        .upsert({
          id: 'ticker',
          sponsor_active: Boolean(tickerCtrl?.sponsor_active),
          sponsor_title: sponsorDraft.ticker_text.trim() || DEFAULT_TICKER_TEXT,
          sponsor_video_url: String(nextDurationSec),
          display_mode: 'fullscreen',
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (!tickerErr && tickerData) setTickerCtrl(tickerData);

      setSponsorModalOpen(false);
      setStatusMsg({
        tone: 'success',
        text: activateNow ? 'Sponsor overlay saved & playing LIVE!' : 'Sponsor settings saved.',
      });
    } catch (err) {
      setStatusMsg({ tone: 'error', text: err.message });
    } finally {
      setSponsorBusy(false);
    }
  };

  const applyDeliveriesState = useCallback((updater) => {
    setDeliveries((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      latestDeliveriesRef.current = next;
      return next;
    });
  }, []);

  const applyInningsState = useCallback((updater) => {
    setInningsList((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      latestInningsListRef.current = next;
      return next;
    });
  }, []);

  const scheduleGlobalSync = useCallback(() => {
    clearTimeout(globalSyncTimerRef.current);
    globalSyncTimerRef.current = setTimeout(() => {
      if (pendingWritesRef.current === 0) {
        silentReload();
      }
    }, 1200);
  }, [silentReload]);

  useEffect(() => () => {
    clearTimeout(globalSyncTimerRef.current);
    clearTimeout(realtimeTimerRef.current);
  }, []);

  const loadMatchData = useCallback(async (force = false) => {
    try {
      const [mRes, innRes, delRes, mpRes, audRes, aiRes] = await Promise.all([
        supabase.from('matches').select('*').eq('id', matchId).maybeSingle(),
        supabase.from('match_innings').select('*').eq('match_id', matchId).order('innings_number'),
        supabase.from('ball_events').select('*').eq('match_id', matchId).order('sequence_number'),
        supabase.from('match_players').select('*').eq('match_id', matchId),
        supabase.from('scoring_audit_log').select('*').eq('match_id', matchId).order('created_at', { ascending: false }).limit(20),
        supabase.from('ai_event_suggestions').select('*').eq('match_id', matchId).eq('status', 'pending'),
      ]);
      if (mRes.error) throw mRes.error;
      if (!mRes.data) {
        setMatch(null);
        setPageError('This match was deleted or does not exist.');
        return;
      }
      // Avoid stomping on active optimistic scoring if background writes are still in-flight
      if (!force && pendingWritesRef.current > 0) return;
      latestMatchRef.current = mRes.data;
      setMatch(mRes.data);
      applyInningsState(innRes.data || []);
      applyDeliveriesState(delRes.data || []);
      setMatchPlayers(mpRes.data || []);
      setAuditLogs(audRes.data || []);
      setAiSuggestions(aiRes.data || []);
      setPomId(mRes.data.player_of_match_id || '');
      setQuickPlayerTeam((prev) => prev || mRes.data.team_a_id || '');
      setPageError(null);
    } catch (err) {
      setPageError(err.message);
    } finally {
      setPageLoading(false);
    }
  }, [matchId, applyDeliveriesState, applyInningsState]);

  useEffect(() => {
    loadMatchData(true);
  }, [loadMatchData]);

  // Realtime sync on match + deliveries (debounced & paused while local scoring writes are in-flight)
  useEffect(() => {
    const triggerMatchSync = () => {
      if (pendingWritesRef.current > 0) return;
      clearTimeout(realtimeTimerRef.current);
      realtimeTimerRef.current = setTimeout(() => {
        if (pendingWritesRef.current === 0) loadMatchData(false);
      }, 450);
    };

    const ch = supabase
      .channel(`score-console-${matchId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` }, triggerMatchSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_innings', filter: `match_id=eq.${matchId}` }, triggerMatchSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ball_events', filter: `match_id=eq.${matchId}` }, triggerMatchSync)
      .subscribe();
    return () => {
      clearTimeout(realtimeTimerRef.current);
      supabase.removeChannel(ch);
    };
  }, [matchId, loadMatchData]);

  // Online/offline listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const currentInnings = useMemo(() => {
    if (!match || inningsList.length === 0) return null;
    return (
      inningsList.find((i) => i.innings_number === match.current_innings_number) ||
      inningsList[inningsList.length - 1]
    );
  }, [match, inningsList]);

  const currentInningsDeliveries = useMemo(
    () => (currentInnings ? deliveries.filter((d) => d.innings_id === currentInnings.id) : []),
    [deliveries, currentInnings]
  );

  const powerOverEnabled = useMemo(
    () => isPowerOverEnabledForMatch(match, maps.categoriesMap),
    [match, maps.categoriesMap]
  );

  const scorecard = useMemo(
    () => buildInningsScorecard(currentInnings, currentInningsDeliveries, maps.playersMap, powerOverEnabled),
    [currentInnings, currentInningsDeliveries, maps.playersMap, powerOverEnabled]
  );

  // Deduplicated squad list across both teams for MOM dropdown
  const allMatchPlayersDeduped = useMemo(() => {
    const seen = new Map();
    for (const p of [...(matchPlayers || [])]) {
      const pl = maps.playersMap.get(p.player_id);
      if (pl && !seen.has(pl.id)) seen.set(pl.id, pl);
    }
    if (seen.size === 0) {
      for (const pl of [...players]) {
        if (pl && !seen.has(pl.id)) seen.set(pl.id, pl);
      }
    }
    return [...seen.values()];
  }, [matchPlayers, maps.playersMap, players]);

  // Suggested MOM contenders across BOTH teams using exact SKM MVP points formula
  const suggestedMomContenders = useMemo(() => {
    if (!inningsList.length) return [];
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
        if (p.batted) {
          parts.push(`${p.runs}${p.notOut ? '*' : ''} (${p.balls}b)`);
        }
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
          breakdown: mvp.breakdown,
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
    // Smart threshold: only show genuine MOM contenders within 50% of the top performer (max 3)
    const minContenderScore = topScore * 0.5;
    const contenders = scored.filter((p) => p.impactScore >= minContenderScore);
    return contenders.slice(0, 3);
  }, [inningsList, deliveries, maps.playersMap, maps.teamsMap, powerOverEnabled]);

  // Squad lists for batting & bowling teams (fallback to all category players if roster wasn't set yet)
  const getTeamSquad = useCallback(
    (teamId) => {
      if (!teamId) return [];
      const fromMp = matchPlayers
        .filter((mp) => mp.team_id === teamId)
        .map((mp) => maps.playersMap.get(mp.player_id))
        .filter(Boolean);
      if (fromMp.length > 0) return fromMp;

      const fromMem = memberships
        .filter(
          (m) =>
            m.team_id === teamId &&
            m.season_id === match?.season_id &&
            m.category_id === match?.category_id
        )
        .map((m) => maps.playersMap.get(m.player_id))
        .filter(Boolean);
      if (fromMem.length > 0) return fromMem;

      return players;
    },
    [matchPlayers, memberships, match, maps.playersMap, players]
  );

  const battingSquad = useMemo(
    () => getTeamSquad(currentInnings?.batting_team_id),
    [getTeamSquad, currentInnings]
  );
  const bowlingSquad = useMemo(
    () => getTeamSquad(currentInnings?.bowling_team_id),
    [getTeamSquad, currentInnings]
  );

  const dismissedBatterIds = useMemo(() => {
    const s = new Set();
    for (const d of currentInningsDeliveries) {
      if (d.is_wicket && d.dismissed_player_id) s.add(d.dismissed_player_id);
    }
    return s;
  }, [currentInningsDeliveries]);

  const availableBatters = useMemo(
    () =>
      battingSquad.filter(
        (p) =>
          !dismissedBatterIds.has(p.id) &&
          p.id !== currentInnings?.striker_id &&
          p.id !== currentInnings?.non_striker_id
      ),
    [battingSquad, dismissedBatterIds, currentInnings]
  );

  const notify = (text, tone = 'info') => {
    setStatusMsg({ text, tone });
    setTimeout(() => setStatusMsg(null), 3500);
  };

  const syncOfflineQueue = useCallback(async () => {
    const q = getOfflineQueue(matchId);
    if (q.length === 0 || !currentInnings) return;
    setBusy(true);
    try {
      const remaining = [...q];
      while (remaining.length > 0) {
        const nextAction = remaining[0];
        await recordDeliveryInSupabase({
          matchId,
          innings: currentInnings,
          existingDeliveries: currentInningsDeliveries,
          deliveryParams: nextAction.deliveryParams,
          incomingBatterId: nextAction.incomingBatterId,
          actorEmail: session?.user?.email,
          powerOverEnabled,
        });
        remaining.shift();
        saveOfflineQueue(matchId, remaining);
        setOfflineQueue([...remaining]);
        await loadMatchData();
      }
      await silentReload();
      notify('Offline scoring actions synced cleanly!', 'success');
    } catch (err) {
      notify(`Sync paused: ${err.message}`, 'error');
    } finally {
      setBusy(false);
    }
  }, [matchId, currentInnings, currentInningsDeliveries, session, loadMatchData, silentReload]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) {
      syncOfflineQueue();
    }
  }, [isOnline, offlineQueue.length, syncOfflineQueue]);

  const getLatestCurrentInnings = useCallback(() => {
    const m = latestMatchRef.current || match;
    const list = latestInningsListRef.current;
    if (!m || list.length === 0) return null;
    return list.find((i) => i.innings_number === m.current_innings_number) || list[list.length - 1];
  }, [match]);

  const enqueueWrite = useCallback(
    (taskFn) => {
      pendingWritesRef.current += 1;
      setPendingSyncCount(pendingWritesRef.current);
      const run = writeQueueRef.current.then(taskFn);
      writeQueueRef.current = run
        .catch(() => {
          // Individual tasks notify/handle their own errors cleanly so queue keeps running
        })
        .finally(() => {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
          setPendingSyncCount(pendingWritesRef.current);
          if (pendingWritesRef.current === 0) {
            scheduleGlobalSync();
          }
        });
      return run;
    },
    [scheduleGlobalSync]
  );

  const handleUpdateCrease = (field, playerIdVal) => {
    const activeInn = getLatestCurrentInnings();
    if (!activeInn || !session) return;
    const nextVal = playerIdVal || null;

    // Instant UI update
    applyInningsState((prev) =>
      prev.map((inn) => (inn.id === activeInn.id ? { ...inn, [field]: nextVal } : inn))
    );

    enqueueWrite(async () => {
      try {
        const { error: uErr } = await supabase
          .from('match_innings')
          .update({ [field]: nextVal })
          .eq('id', activeInn.id);
        if (uErr) throw uErr;
        await supabase.rpc('recompute_live_match', { p_match_id: matchId });
      } catch (err) {
        notify(err.message, 'error');
        loadMatchData(true);
      }
    });
  };

  const handleSwapStrike = () => {
    const activeInn = getLatestCurrentInnings();
    if (!activeInn || !session) return;
    const nextStriker = activeInn.non_striker_id;
    const nextNonStriker = activeInn.striker_id;

    // Instant UI update
    applyInningsState((prev) =>
      prev.map((inn) =>
        inn.id === activeInn.id
          ? { ...inn, striker_id: nextStriker, non_striker_id: nextNonStriker }
          : inn
      )
    );

    enqueueWrite(async () => {
      try {
        const { error: uErr } = await supabase
          .from('match_innings')
          .update({
            striker_id: nextStriker,
            non_striker_id: nextNonStriker,
          })
          .eq('id', activeInn.id);
        if (uErr) throw uErr;
      } catch (err) {
        notify(err.message, 'error');
        loadMatchData(true);
      }
    });
  };

  const handleScoreBall = (deliveryParams, incomingBatterId = null) => {
    if (!session) {
      notify('Please sign in as Admin/Scorer in Settings to score.', 'error');
      return;
    }
    const activeInn = getLatestCurrentInnings();
    if (!activeInn) return;
    if (match?.status === 'completed' || activeInn.is_completed || activeInn.status === 'completed') {
      notify('This innings/match is already completed.', 'warn');
      return;
    }

    const activeDeliveries = latestDeliveriesRef.current.filter((d) => d.innings_id === activeInn.id);
    const innOversLimit = activeInn.overs_limit || match?.overs_limit || match?.overs_per_innings || 10;
    const maxLegalBalls = innOversLimit * 6;
    const legalBallsBefore = activeDeliveries.filter((d) => d.is_legal_delivery).length;

    if (legalBallsBefore >= maxLegalBalls) {
      if (activeInn.innings_number === 1) {
        notify(`1st Innings (${innOversLimit} overs) complete — starting 2nd Innings!`, 'info');
        executeEndFirstInnings();
      } else {
        notify(`All ${innOversLimit} overs completed — select Player of the Match to complete match.`, 'info');
        setCompleteModalOpen(true);
      }
      return;
    }

    if (!activeInn.striker_id || !activeInn.non_striker_id || !activeInn.current_bowler_id) {
      notify('Select Striker, Non-Striker, and Current Bowler before scoring.', 'error');
      return;
    }

    const idempotencyKey = `${activeInn.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const paramsWithKey = { ...deliveryParams, idempotencyKey };

    if (!navigator.onLine) {
      const nextQ = [...offlineQueue, { deliveryParams: paramsWithKey, incomingBatterId }];
      saveOfflineQueue(matchId, nextQ);
      setOfflineQueue(nextQ);
      notify('Offline: Ball queued locally and will sync when online.', 'warn');
      return;
    }

    // 1. Synchronously compute next delivery & innings state for INSTANT UI response
    const built = buildDeliveryPayload({
      matchId,
      innings: activeInn,
      existingDeliveries: activeDeliveries,
      powerOverEnabled,
      ...paramsWithKey,
    });
    const nextInningsPatch = computeNextInningsState({
      innings: activeInn,
      built,
      incomingBatterId,
    });
    const tempId = `temp-${idempotencyKey}`;
    const optimisticRow = {
      ...built.row,
      id: tempId,
      created_at: new Date().toISOString(),
    };

    applyDeliveriesState((prev) => [...prev, optimisticRow]);
    applyInningsState((prev) =>
      prev.map((inn) =>
        inn.id === activeInn.id
          ? {
            ...inn,
            ...nextInningsPatch,
            total_runs: (inn.total_runs || 0) + (built.row.total_runs_on_ball || 0),
            total_wickets: (inn.total_wickets || 0) + (built.row.is_wicket ? 1 : 0),
            balls_bowled: (inn.balls_bowled || 0) + (built.row.is_legal_delivery ? 1 : 0),
            extras_total: (inn.extras_total || 0) + (built.row.extra_runs || 0),
          }
          : inn
      )
    );

    const nextLegalBalls = legalBallsBefore + (built.row.is_legal_delivery ? 1 : 0);
    const nextTotalRuns = (activeInn.total_runs || 0) + (built.row.total_runs_on_ball || 0);
    const chaseTarget = activeInn.target_runs || match?.target_runs;
    const reachedChaseTarget = activeInn.innings_number === 2 && chaseTarget && nextTotalRuns >= chaseTarget;
    const completedAllOvers = nextLegalBalls >= maxLegalBalls;

    if (built.overCompleted && !completedAllOvers) {
      if (powerOverEnabled && built.row.over_number === 3) {
        notify('Over 3 completed! Next up is OVER 4 (POWER OVER): Runs ×2, Wicket -5!', 'info');
      } else {
        notify('Over completed! Strike rotated — select the next bowler.', 'info');
      }
    }

    // 2. Persist asynchronously in serialized queue without freezing buttons
    const actorEmail = session.user.email;
    const wasNotLiveYet = match?.status === 'upcoming' || match?.status === 'scheduled';
    if (wasNotLiveYet) {
      setMatch((prev) => (prev ? { ...prev, status: 'live' } : prev));
    }
    enqueueWrite(async () => {
      try {
        if (wasNotLiveYet) {
          await supabase.from('matches').update({ status: 'live' }).eq('id', matchId);
          scheduleGlobalSync();
        }
        const res = await recordDeliveryInSupabase({
          matchId,
          innings: activeInn,
          existingDeliveries: activeDeliveries,
          deliveryParams: paramsWithKey,
          incomingBatterId,
          actorEmail,
          powerOverEnabled,
        });
        if (res?.inserted) {
          applyDeliveriesState((prev) =>
            prev.map((d) => (d.id === tempId ? res.inserted : d))
          );
        }
      } catch (err) {
        const msg = err.message || '';
        if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
          setOfflineQueue((prevQ) => {
            const nextQ = [...prevQ, { deliveryParams: paramsWithKey, incomingBatterId }];
            saveOfflineQueue(matchId, nextQ);
            return nextQ;
          });
          notify('Network unreachable: Ball queued locally for sync.', 'warn');
        } else {
          notify(msg, 'error');
          loadMatchData(true);
        }
      }
    });

    // Auto-transition to 2nd Innings or open Complete Match once overs/target finish
    if (completedAllOvers && activeInn.innings_number === 1) {
      notify(`1st Innings (${innOversLimit} overs) completed! Starting 2nd Innings chase...`, 'success');
      executeEndFirstInnings();
    } else if (activeInn.innings_number === 2 && (reachedChaseTarget || completedAllOvers)) {
      notify(
        reachedChaseTarget
          ? 'Target chased! Review Suggested MOM and Complete Match.'
          : `All ${innOversLimit} overs completed! Review Suggested MOM and Complete Match.`,
        'success'
      );
      setCompleteModalOpen(true);
    }
  };

  const handleUndoLast = () => {
    const activeInn = getLatestCurrentInnings();
    if (!session || !activeInn) return;
    const activeDeliveries = latestDeliveriesRef.current.filter((d) => d.innings_id === activeInn.id);
    if (activeDeliveries.length === 0) return;

    const sorted = [...activeDeliveries].sort((a, b) => (a.sequence_number || 0) - (b.sequence_number || 0));
    const last = sorted[sorted.length - 1];

    const remainingMatchBalls = latestDeliveriesRef.current.filter((d) => d.id !== last.id).length;

    // Instant UI rollback
    applyDeliveriesState((prev) => prev.filter((d) => d.id !== last.id));
    applyInningsState((prev) =>
      prev.map((inn) =>
        inn.id === activeInn.id
          ? {
            ...inn,
            striker_id: last.striker_id || inn.striker_id,
            non_striker_id: last.non_striker_id || inn.non_striker_id,
            current_bowler_id: last.bowler_id || inn.current_bowler_id,
            total_runs: Math.max(0, (inn.total_runs || 0) - (last.total_runs_on_ball || 0)),
            total_wickets: Math.max(0, (inn.total_wickets || 0) - (last.is_wicket ? 1 : 0)),
            balls_bowled: Math.max(0, (inn.balls_bowled || 0) - (last.is_legal_delivery ? 1 : 0)),
            extras_total: Math.max(0, (inn.extras_total || 0) - (last.extra_runs || 0)),
          }
          : inn
      )
    );
    if (remainingMatchBalls === 0) {
      setMatch((prev) =>
        prev ? { ...prev, status: 'upcoming', current_innings_number: 1, target_runs: null } : prev
      );
      notify('All balls undone — match status reverted to Upcoming.', 'info');
    } else {
      notify('Last delivery undone.', 'info');
    }

    const actorEmail = session.user.email;
    enqueueWrite(async () => {
      try {
        await undoLastDeliveryInSupabase({
          matchId,
          innings: activeInn,
          deliveries: activeDeliveries,
          actorEmail,
          powerOverEnabled,
        });
        if (remainingMatchBalls === 0) {
          await supabase
            .from('matches')
            .update({ status: 'upcoming', current_innings_number: 1, target_runs: null })
            .eq('id', matchId);
          scheduleGlobalSync();
        }
      } catch (err) {
        notify(err.message, 'error');
        loadMatchData(true);
      }
    });
  };

  const handleQuickAddMatchPlayer = async (e) => {
    e.preventDefault();
    if (!session || !quickPlayerName.trim() || !quickPlayerTeam) return;
    const cleaned = quickPlayerName.trim().replace(/\s+/g, ' ');
    const norm = cleaned.toLowerCase();
    setBusy(true);
    try {
      let playerObj = players.find((p) => p.normalized_name === norm);
      if (!playerObj) {
        const { data: created, error: pErr } = await supabase
          .from('players')
          .insert({
            full_name: cleaned,
            normalized_name: norm,
            category_id: match.category_id,
            source_origin: 'live_scoring',
          })
          .select()
          .single();
        if (pErr) throw pErr;
        playerObj = created;
      }
      await supabase.from('team_memberships').upsert(
        {
          season_id: match.season_id,
          category_id: match.category_id,
          team_id: quickPlayerTeam,
          player_id: playerObj.id,
          role: 'player',
          source_sheet: 'Live Match Day',
        },
        { onConflict: 'season_id,category_id,team_id,player_id' }
      );
      await supabase.from('match_players').upsert(
        {
          match_id: matchId,
          team_id: quickPlayerTeam,
          player_id: playerObj.id,
          is_playing_xi: true,
        },
        { onConflict: 'match_id,player_id' }
      );
      setQuickPlayerName('');
      await silentReload();
      await loadMatchData();
      notify(`Added "${playerObj.full_name}" to squad.`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeEndFirstInnings = async () => {
    if (!session || !currentInnings) return;
    setBusy(true);
    try {
      await writeQueueRef.current;
      const latestInn = getLatestCurrentInnings() || currentInnings;
      const target = (latestInn.total_runs || 0) + 1;
      await supabase
        .from('match_innings')
        .update({ is_completed: true, status: 'completed' })
        .eq('id', latestInn.id);

      await supabase.from('match_innings').upsert(
        {
          match_id: matchId,
          innings_number: 2,
          batting_team_id: latestInn.bowling_team_id,
          bowling_team_id: latestInn.batting_team_id,
          target_runs: target,
          overs_limit: match.overs_limit || 10,
          status: 'in_progress',
        },
        { onConflict: 'match_id,innings_number' }
      );

      await supabase
        .from('matches')
        .update({ current_innings_number: 2, target_runs: target })
        .eq('id', matchId);

      await loadMatchData(true);
      await silentReload();
      notify(`1st Innings complete! Target is ${target}. Select opening batters & bowler for 2nd innings.`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEndFirstInnings = () => {
    if (!session || !currentInnings) return;
    setConfirmDialog({
      title: 'End 1st Innings?',
      message: 'Finalize 1st Innings and start the 2nd Innings chase?',
      confirmLabel: 'Start 2nd Innings',
      tone: 'accent',
      onConfirm: executeEndFirstInnings,
    });
  };

  const executeReopenFirstInnings = async () => {
    if (!session || !match) return;
    setBusy(true);
    try {
      await writeQueueRef.current;
      const inn1 = latestInningsListRef.current.find((i) => i.innings_number === 1);
      const inn2 = latestInningsListRef.current.find((i) => i.innings_number === 2);
      if (!inn1) {
        notify('1st innings record not found.', 'error');
        return;
      }

      const inn2BallsCount = inn2
        ? deliveries.filter((d) => d.innings_id === inn2.id).length
        : 0;

      // If 2nd innings has zero deliveries yet, remove the empty 2nd innings row cleanly
      if (inn2 && inn2BallsCount === 0) {
        await supabase.from('match_innings').delete().eq('id', inn2.id);
      }

      await supabase
        .from('match_innings')
        .update({ is_completed: false, status: 'in_progress' })
        .eq('id', inn1.id);

      await supabase
        .from('matches')
        .update({
          status: 'live',
          current_innings_number: 1,
          target_runs: null,
        })
        .eq('id', matchId);

      await loadMatchData();
      notify('Returned to 1st Innings — you can now undo or edit 1st innings balls.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReopenFirstInnings = () => {
    if (!session || !match) return;
    const inn2 = latestInningsListRef.current.find((i) => i.innings_number === 2);
    const inn2BallsCount = inn2
      ? deliveries.filter((d) => d.innings_id === inn2.id).length
      : 0;
    setConfirmDialog({
      title: 'Go Back to 1st Innings?',
      message:
        inn2BallsCount > 0
          ? `2nd innings already has ${inn2BallsCount} ball(s). Reopen 1st innings to undo or edit balls? (Existing 2nd innings balls will be kept.)`
          : 'Undo ending the 1st innings and go back to edit or undo 1st innings balls?',
      confirmLabel: 'Back to 1st Innings',
      tone: 'accent',
      onConfirm: executeReopenFirstInnings,
    });
  };

  const executeCompleteMatch = async () => {
    if (!session || !match) return;
    setBusy(true);
    try {
      await writeQueueRef.current;
      const latestInn = getLatestCurrentInnings() || currentInnings;
      if (latestInn) {
        await supabase
          .from('match_innings')
          .update({ is_completed: true, status: 'completed' })
          .eq('id', latestInn.id);
      }

      const inn1 = latestInningsListRef.current.find((i) => i.innings_number === 1);
      const inn2 = latestInningsListRef.current.find((i) => i.innings_number === 2);
      let winnerId = null;
      let resultSummary = 'Match Completed';

      if (inn1 && inn2) {
        const t1Name = maps.teamsMap.get(inn1.batting_team_id)?.name || 'Team 1';
        const t2Name = maps.teamsMap.get(inn2.batting_team_id)?.name || 'Team 2';
        if (inn2.total_runs > inn1.total_runs) {
          winnerId = inn2.batting_team_id;
          const wktsRemaining = Math.max(1, 10 - (inn2.total_wickets || 0));
          resultSummary = `${t2Name} won by ${wktsRemaining} wicket${wktsRemaining !== 1 ? 's' : ''}`;
        } else if (inn1.total_runs > inn2.total_runs) {
          winnerId = inn1.batting_team_id;
          const margin = inn1.total_runs - inn2.total_runs;
          resultSummary = `${t1Name} won by ${margin} run${margin !== 1 ? 's' : ''}`;
        } else {
          resultSummary = 'Match Tied';
        }
      }

      await supabase
        .from('matches')
        .update({
          status: 'completed',
          winner_team_id: winnerId,
          result_summary: resultSummary,
          player_of_match_id: pomId || null,
        })
        .eq('id', matchId);

      await supabase.rpc('recompute_live_match', { p_match_id: matchId });
      await silentReload();
      navigate(`/matches/${matchId}/live`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteMatch = () => {
    if (!session || !match) return;
    setCompleteModalOpen(true);
  };

  const handleAcceptAiSuggestion = async (sug) => {
    if (!session) return;
    await handleScoreBall({
      deliveryType: sug.event_type === 'wide' ? 'wide' : 'legal',
      runsOffBat: sug.event_type === 'four' ? 4 : sug.event_type === 'six' ? 6 : sug.suggested_runs || 0,
      extraRuns: sug.event_type === 'wide' ? 1 : 0,
    });
    await supabase.from('ai_event_suggestions').update({ status: 'accepted' }).eq('id', sug.id);
    await loadMatchData();
  };

  if (globalLoading || pageLoading) return <LoadingSkeleton rows={6} />;
  if (pageError || !match) return <ErrorBanner message={pageError || 'Match not found'} onRetry={loadMatchData} />;

  const battingTeam = maps.teamsMap.get(currentInnings?.batting_team_id);
  const bowlingTeam = maps.teamsMap.get(currentInnings?.bowling_team_id);
  const strikerStats = scorecard?.batters.find((b) => b.playerId === currentInnings?.striker_id);
  const nonStrikerStats = scorecard?.batters.find((b) => b.playerId === currentInnings?.non_striker_id);
  const bowlerStats = scorecard?.bowlers.find((b) => b.playerId === currentInnings?.current_bowler_id);

  const targetRuns = currentInnings?.target_runs || match.target_runs;
  const maxBalls = (currentInnings?.overs_limit || match.overs_limit || 10) * 6;
  const ballsRemaining = Math.max(0, maxBalls - (scorecard?.legalBalls || 0));
  const runsNeeded = targetRuns ? Math.max(0, targetRuns - (scorecard?.totalRuns || 0)) : null;
  const rrr = targetRuns && ballsRemaining > 0 ? (runsNeeded / (ballsRemaining / 6)) : null;

  const currentOverNum = Math.floor((scorecard?.legalBalls || 0) / 6) + 1;
  const isPowerOver = powerOverEnabled && currentOverNum === 4;
  const currentOverObj = scorecard?.overs.find((o) => o.overNumber === currentOverNum);

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/matches" className="p-2 rounded-xl bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent/15 text-accent-text border border-accent/30 text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-accent animate-ping" />
                LIVE SCORING CONSOLE
              </span>
              <span className="text-xs text-ink-muted">
                Innings {currentInnings?.innings_number || 1}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-display font-bold text-ink mt-0.5">
              {match.title}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sync Indicator */}
          {offlineQueue.length > 0 || !isOnline ? (
            <button
              onClick={syncOfflineQueue}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>Pending Sync ({offlineQueue.length})</span>
              {isOnline && <RefreshCw className="w-3.5 h-3.5 ml-1" />}
            </button>
          ) : pendingSyncCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-semibold">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Saving ({pendingSyncCount})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent/15 border border-accent/30 text-accent-text text-xs font-semibold">
              <Wifi className="w-3.5 h-3.5" /> Synced Live
            </span>
          )}

          <Link
            to={`/matches/${matchId}/live`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-line text-xs font-semibold text-ink hover:bg-surface-hover transition-colors"
          >
            <Eye className="w-3.5 h-3.5" /> Public Live View
          </Link>

          {session && (
            <div className="inline-flex items-center rounded-xl border border-amber-400/50 bg-amber-500/10 p-0.5 gap-0.5">
              <button
                type="button"
                disabled={sponsorBusy}
                onClick={handleToggleSponsor}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${broadcastCtrl?.sponsor_active
                  ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                  : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                  }`}
                title="Toggle Sponsor Video / Break Card on /overlay/live"
              >
                {broadcastCtrl?.sponsor_active ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop Sponsor</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-current" />
                    <span>Show Sponsor</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={sponsorBusy}
                onClick={handleToggleTicker}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${tickerCtrl?.sponsor_active
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-surface hover:bg-surface-hover text-ink border border-line'
                  }`}
                title="Toggle continuous scrolling sponsor strip at the bottom of /overlay/live"
              >
                {tickerCtrl?.sponsor_active ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop Ticker</span>
                  </>
                ) : (
                  <>
                    <Tv className="w-3 h-3" />
                    <span>Show Ticker</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSponsorDraft({
                    sponsor_title: broadcastCtrl?.sponsor_title || 'Official Tournament Sponsor',
                    sponsor_video_url: broadcastCtrl?.sponsor_video_url || '',
                    display_mode: broadcastCtrl?.display_mode || 'fullscreen',
                    ticker_text: tickerCtrl?.sponsor_title || DEFAULT_TICKER_TEXT,
                    ticker_duration_sec: getTickerDurationSec(tickerCtrl),
                  });
                  setSponsorModalOpen(true);
                }}
                className="p-1.5 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                title="Configure Sponsor Video URL & Mode"
                aria-label="Sponsor settings"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {!session && (
        <div className="analytics-card p-4 bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-sm text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>You are viewing in read-only mode. <Link to="/settings" className="underline font-bold">Sign in as Admin/Scorer</Link> to record balls.</span>
        </div>
      )}

      {/* Floating Status Toast (always visible while scrolled on mobile) */}
      {statusMsg && (
        <ModalPortal>
          <div className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-[110] max-w-[92vw] sm:max-w-md pointer-events-auto animate-fade-up">
            <div
              className={`px-4 py-3 rounded-xl shadow-2xl border text-sm font-medium flex items-center gap-2.5 backdrop-blur-md ${statusMsg.tone === 'error'
                ? 'bg-rose-950/95 text-white border-rose-500/50'
                : statusMsg.tone === 'warn'
                  ? 'bg-amber-950/95 text-amber-100 border-amber-500/50'
                  : 'bg-brand/95 text-white border-accent/50'
                }`}
            >
              <span className="flex-1">{statusMsg.text}</span>
              <button
                type="button"
                onClick={() => setStatusMsg(null)}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* MAIN SCOREBOARD */}
      <div
        className="analytics-card p-5 sm:p-6 text-white border-line"
        style={{ background: 'linear-gradient(135deg, var(--skm-sidebar-bg) 0%, var(--skm-primary) 100%)' }}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-accent">
              {battingTeam?.name || 'Batting Team'} vs {bowlingTeam?.name || 'Bowling Team'}
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="text-4xl sm:text-5xl font-display font-extrabold tabular-nums">
                {scorecard?.totalRuns || 0}/{scorecard?.totalWickets || 0}
              </span>
              <span className="text-lg sm:text-xl text-white/80 font-semibold tabular-nums">
                ({scorecard?.oversDisplay || '0.0'} / {currentInnings?.overs_limit || match.overs_limit || 10} ov)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] text-white/65">CRR</div>
              <div className="text-base font-bold tabular-nums">{formatDecimal(scorecard?.crr || 0, 2)}</div>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] text-white/65">Partnership</div>
              <div className="text-base font-bold tabular-nums">
                {scorecard?.currentPartnership.runs || 0} ({scorecard?.currentPartnership.balls || 0})
              </div>
            </div>
            {targetRuns ? (
              <>
                <div className="px-3.5 py-2 rounded-xl bg-accent/15 border border-accent/40">
                  <div className="text-[11px] text-accent">Target</div>
                  <div className="text-base font-bold tabular-nums">{targetRuns}</div>
                </div>
                <div className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30">
                  <div className="text-[11px] text-amber-300">Req RR</div>
                  <div className="text-base font-bold tabular-nums">
                    {rrr !== null ? formatDecimal(rrr, 2) : '—'}
                  </div>
                </div>
              </>
            ) : (
              <div className="col-span-2 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 flex flex-col justify-center">
                <div className="text-[11px] text-white/65">Extras</div>
                <div className="text-base font-bold tabular-nums">{currentInnings?.extras_total || 0}</div>
              </div>
            )}
          </div>
        </div>
        {targetRuns && runsNeeded !== null && (
          <div className="mt-3 text-xs sm:text-sm text-accent font-medium">
            {battingTeam?.name} need {runsNeeded} run{runsNeeded !== 1 ? 's' : ''} in {ballsRemaining} ball{ballsRemaining !== 1 ? 's' : ''} to win.
          </div>
        )}
      </div>

      {/* CREASE SELECTORS + SWAP STRIKE PILL BETWEEN STRIKER & NON-STRIKER */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          {/* Striker */}
          <div className="flex-1 analytics-card p-4 space-y-2.5 border-accent/50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-accent-text">
                Striker ★
              </span>
            </div>
            <select
              value={currentInnings?.striker_id || ''}
              onChange={(e) => handleUpdateCrease('striker_id', e.target.value)}
              disabled={busy || !session}
              className="w-full h-11 px-3 rounded-xl border border-line bg-surface text-ink text-sm font-semibold"
            >
              <option value="">Select Striker...</option>
              {battingSquad
                .filter((p) => !dismissedBatterIds.has(p.id) && p.id !== currentInnings?.non_striker_id)
                .map((p) => (
                  <option key={p.id} value={p.id}>{p.full_name}</option>
                ))}
            </select>
            {strikerStats && (
              <div className="flex justify-between text-xs text-ink-muted tabular-nums pt-1">
                <span><strong className="text-base text-ink">{strikerStats.runs}</strong> ({strikerStats.balls}b)</span>
                <span>{strikerStats.fours}×4 • {strikerStats.sixes}×6</span>
                <span>SR {formatDecimal(strikerStats.strikeRate, 1)}</span>
              </div>
            )}
          </div>

          {/* Swap Strike Pill between Striker & Non-Striker */}
          <div className="flex items-center justify-center shrink-0">
            <button
              type="button"
              onClick={handleSwapStrike}
              disabled={busy || !session}
              title="Swap Striker and Non-Striker"
              className="min-h-[44px] px-3.5 py-2 rounded-full bg-surface border border-accent/40 hover:bg-accent hover:text-accent-contrast text-accent-text text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-40"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap Strike</span>
            </button>
          </div>

          {/* Non-Striker */}
          <div className="flex-1 analytics-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Non-Striker
              </span>
            </div>
            <select
              value={currentInnings?.non_striker_id || ''}
              onChange={(e) => handleUpdateCrease('non_striker_id', e.target.value)}
              disabled={busy || !session}
              className="w-full h-11 px-3 rounded-xl border border-line bg-surface text-ink text-sm font-semibold"
            >
              <option value="">Select Non-Striker...</option>
              {battingSquad
                .filter((p) => !dismissedBatterIds.has(p.id) && p.id !== currentInnings?.striker_id)
                .map((p) => (
                  <option key={p.id} value={p.id}>{p.full_name}</option>
                ))}
            </select>
            {nonStrikerStats && (
              <div className="flex justify-between text-xs text-ink-muted tabular-nums pt-1">
                <span><strong className="text-base text-ink">{nonStrikerStats.runs}</strong> ({nonStrikerStats.balls}b)</span>
                <span>{nonStrikerStats.fours}×4 • {nonStrikerStats.sixes}×6</span>
                <span>SR {formatDecimal(nonStrikerStats.strikeRate, 1)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Current Bowler */}
        <div className="lg:col-span-4 analytics-card p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-accent-text">
              Current Bowler
            </span>
            {currentInnings?.last_over_bowler_id && (
              <span className="text-[11px] text-ink-muted truncate">
                Prev: {maps.playersMap.get(currentInnings.last_over_bowler_id)?.full_name}
              </span>
            )}
          </div>
          <select
            value={currentInnings?.current_bowler_id || ''}
            onChange={(e) => handleUpdateCrease('current_bowler_id', e.target.value)}
            disabled={busy || !session}
            className="w-full h-11 px-3 rounded-xl border border-line bg-surface text-ink text-sm font-semibold"
          >
            <option value="">Select Bowler...</option>
            {bowlingSquad.map((p) => {
              const isPrev = p.id === currentInnings?.last_over_bowler_id;
              return (
                <option key={p.id} value={p.id}>
                  {p.full_name} {isPrev ? '(Bowled prev over — consecutive allowed)' : ''}
                </option>
              );
            })}
          </select>
          {bowlerStats && (
            <div className="flex justify-between text-xs text-ink-muted tabular-nums pt-1">
              <span><strong className="text-ink">{bowlerStats.oversDisplay}</strong> ov</span>
              <span>{bowlerStats.maidens}M • {bowlerStats.runs}R • <strong className="text-ink">{bowlerStats.wickets}W</strong></span>
              <span>Econ {formatDecimal(bowlerStats.economy)}</span>
            </div>
          )}
        </div>
      </div>

      {/* BALL-BY-BALL SCORING BUTTONS */}
      <div className={`analytics-card p-5 space-y-4 ${isPowerOver ? 'ring-2 ring-amber-500/70 border-amber-400 dark:border-amber-500/60' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-display font-bold uppercase tracking-wider text-ink-muted">
              Ball-by-Ball Scoring Pad
            </h2>
            {isPowerOver && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500 text-white text-xs font-extrabold tracking-wide shadow-sm">
                ⚡ POWER OVER (OVER 4): RUNS ×2 • WICKET -5
              </span>
            )}
          </div>
          <button
            onClick={handleUndoLast}
            disabled={busy || !session || currentInningsDeliveries.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-muted hover:bg-surface-hover border border-line disabled:opacity-40 text-xs sm:text-sm font-semibold text-ink transition-colors"
          >
            <RotateCcw className="w-4 h-4" /> Undo Last Ball
          </button>
        </div>

        {ballsRemaining === 0 && match.status !== 'completed' && (
          <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-ink">
            <span>
              All {currentInnings?.overs_limit || match.overs_limit || 10} overs completed for Innings {currentInnings?.innings_number || 1}.
            </span>
            {currentInnings?.innings_number === 1 ? (
              <button
                type="button"
                disabled={busy || !session}
                onClick={executeEndFirstInnings}
                className="px-3.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-bold"
              >
                Start 2nd Innings →
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !session}
                onClick={() => setCompleteModalOpen(true)}
                className="px-3.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-bold"
              >
                Complete Match &amp; Pick MOM
              </button>
            )}
          </div>
        )}

        {/* Runs 0..6 + Society 1 (Keep Strike) */}
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5">
          {[
            { runs: 0, keepStrike: false, label: '0' },
            { runs: 1, keepStrike: false, label: '1' },
            { runs: 1, keepStrike: true, label: '1', subLabel: 'Keep Strike' },
            { runs: 2, keepStrike: false, label: '2' },
            { runs: 3, keepStrike: false, label: '3' },
            { runs: 4, keepStrike: false, label: '4' },
            { runs: 5, keepStrike: false, label: '5' },
            { runs: 6, keepStrike: false, label: '6' },
          ].map((btn, idx) => (
            <button
              key={`${btn.runs}-${btn.keepStrike ? 'keep' : 'swap'}-${idx}`}
              disabled={busy || !session}
              onClick={() =>
                handleScoreBall({
                  deliveryType: 'legal',
                  runsOffBat: btn.runs,
                  extraRuns: 0,
                  keepStrike: btn.keepStrike,
                })
              }
              title={
                btn.keepStrike
                  ? '1 run without changing strike (same batter stays on strike)'
                  : `${btn.runs} run${btn.runs !== 1 ? 's' : ''}`
              }
              className={`min-h-[56px] sm:min-h-[64px] rounded-2xl font-display font-extrabold text-xl transition-all active:scale-95 disabled:opacity-50 shadow-sm border flex flex-col items-center justify-center leading-tight ${btn.runs === 4
                ? 'bg-accent hover:bg-accent-hover text-accent-contrast border-accent'
                : btn.runs === 6
                  ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600'
                  : btn.keepStrike
                    ? 'bg-accent/15 hover:bg-accent/25 text-accent-text border-accent/40'
                    : 'bg-surface hover:bg-surface-hover text-ink border-line'
                }`}
            >
              <span>{btn.label}</span>
              {btn.subLabel && (
                <span className="text-[10px] font-sans font-bold uppercase tracking-tight opacity-85">
                  {isPowerOver ? '+2 Keep' : btn.subLabel}
                </span>
              )}
              {!btn.subLabel && isPowerOver && btn.runs > 0 && (
                <span className="text-[10px] font-sans font-bold uppercase tracking-tight opacity-85">
                  +{btn.runs * 2}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Extras & Wicket */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { id: 'wide', label: 'Wide', cls: 'bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-500/30' },
            { id: 'no_ball', label: 'No Ball', cls: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-500/30' },
            { id: 'no_pace', label: 'No Pace', cls: 'bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-200 dark:border-violet-500/30' },
            { id: 'bye', label: 'Bye', cls: 'bg-surface-muted text-ink border-line hover:bg-surface-hover' },
            { id: 'penalty', label: 'Penalty', cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-500/30' },
          ].map((ex) => (
            <button
              key={ex.id}
              disabled={busy || !session}
              onClick={() => {
                setExtraModal({ type: ex.id, label: ex.label });
                setExtraAddRuns(0);
              }}
              className={`min-h-[48px] rounded-xl border font-semibold text-sm transition-all active:scale-95 disabled:opacity-50 ${ex.cls}`}
            >
              {ex.label}
            </button>
          ))}

          <button
            disabled={busy || !session}
            onClick={() => {
              setWDismissedId(currentInnings?.striker_id || '');
              setWType('caught');
              setWFielderId('');
              setWIncomingId(availableBatters[0]?.id || '');
              setWBatRuns(0);
              setWicketModal(true);
            }}
            className="min-h-[48px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-display font-bold text-sm shadow-sm transition-all active:scale-95 disabled:opacity-50"
          >
            {isPowerOver ? 'WICKET (-5)' : 'WICKET'}
          </button>
        </div>

        {/* Extra Runs Quick Drawer */}
        {extraModal && (
          <div className="p-4 rounded-xl bg-surface-muted border border-line flex flex-wrap items-center justify-between gap-3 animate-fade-in">
            <div className="text-sm font-semibold text-ink">
              {extraModal.label}:{' '}
              <span className="text-xs font-normal text-ink-muted">
                {extraModal.type === 'wide'
                  ? `1 Wide + additional runs${isPowerOver ? ' (Power Over ×2)' : ''}`
                  : extraModal.type === 'no_ball'
                    ? `1 No Ball + runs (Keep Strike adds 0 to striker)${isPowerOver ? ' (Power Over ×2)' : ''}`
                    : extraModal.type === 'no_pace'
                      ? `Fast delivery — ball not counted, runs credited to striker${isPowerOver ? ' (Power Over ×2)' : ''}`
                      : extraModal.type === 'bye'
                        ? `Legal ball — bye runs added to team total only (not individual batter)${isPowerOver ? ' (Power Over ×2)' : ''}`
                        : extraModal.type === 'penalty'
                          ? `Penalty runs awarded to batting team (ball not counted)${isPowerOver ? ' (Power Over ×2)' : ''}`
                          : `Select runs${isPowerOver ? ' (Power Over ×2)' : ''}`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(extraModal.type === 'bye' || extraModal.type === 'penalty'
                ? [
                  { n: 1, keepStrike: false },
                  { n: 2, keepStrike: false },
                  { n: 3, keepStrike: false },
                  { n: 4, keepStrike: false },
                  { n: 5, keepStrike: false },
                  { n: 6, keepStrike: false },
                ]
                : [
                  { n: 0, keepStrike: false },
                  { n: 1, keepStrike: false },
                  { n: 1, keepStrike: true },
                  { n: 2, keepStrike: false },
                  { n: 3, keepStrike: false },
                  { n: 4, keepStrike: false },
                  { n: 6, keepStrike: false },
                ]
              ).map((opt, idx) => (
                <button
                  key={`${opt.n}-${opt.keepStrike ? 'keep' : 'std'}-${idx}`}
                  onClick={() => {
                    if (extraModal.type === 'wide') {
                      handleScoreBall({
                        deliveryType: 'wide',
                        runsOffBat: 0,
                        extraRuns: 1 + opt.n,
                        keepStrike: opt.keepStrike,
                      });
                    } else if (extraModal.type === 'no_ball') {
                      handleScoreBall({
                        deliveryType: 'no_ball',
                        // Keep Strike on NB means 1 extra run with NO run credited to striker
                        runsOffBat: opt.keepStrike ? 0 : opt.n,
                        extraRuns: opt.keepStrike ? 1 + opt.n : 1,
                        keepStrike: opt.keepStrike,
                      });
                    } else if (extraModal.type === 'no_pace') {
                      handleScoreBall({
                        deliveryType: 'no_pace',
                        runsOffBat: opt.n,
                        extraRuns: 0,
                        keepStrike: opt.keepStrike,
                      });
                    } else {
                      handleScoreBall({
                        deliveryType: extraModal.type,
                        runsOffBat: 0,
                        extraRuns: opt.n,
                        keepStrike: false,
                      });
                    }
                    setExtraModal(null);
                  }}
                  title={
                    opt.keepStrike
                      ? extraModal.type === 'no_pace'
                        ? 'Striker keeps strike and gets runs on No Pace'
                        : 'Add 1 extra run without changing strike (0 runs added to striker)'
                      : undefined
                  }
                  className={`min-h-[44px] px-3.5 py-2 rounded-lg text-sm font-bold transition-colors ${opt.keepStrike
                    ? 'bg-accent/20 hover:bg-accent/30 text-accent-text border border-accent/40'
                    : 'bg-accent hover:bg-accent-hover text-accent-contrast'
                    }`}
                >
                  {extraModal.type === 'wide'
                    ? `WD + ${opt.n}${opt.keepStrike ? ' (Keep Strike)' : ''}`
                    : extraModal.type === 'no_ball'
                      ? `NB + ${opt.n}${opt.keepStrike ? ' (Keep Strike)' : ''}`
                      : extraModal.type === 'no_pace'
                        ? `NP + ${opt.n}${opt.keepStrike ? ' (Keep Strike)' : ''}`
                        : extraModal.type === 'bye'
                          ? `${opt.n} Bye`
                          : `${opt.n} Pen`}
                </button>
              ))}
              <button
                onClick={() => setExtraModal(null)}
                className="min-h-[44px] px-3 py-2 rounded-lg bg-surface border border-line text-ink hover:bg-surface-hover text-xs font-medium transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* CURRENT OVER & BALL-BY-BALL TIMELINE + INLINE LIVE SCORECARD TAB */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 analytics-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-muted border border-line">
              <button
                type="button"
                onClick={() => setTimelineTab('overs')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${timelineTab === 'overs'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-ink-muted hover:text-ink'
                  }`}
              >
                Over Timeline
              </button>
              <button
                type="button"
                onClick={() => setTimelineTab('scorecard')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${timelineTab === 'scorecard'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-ink-muted hover:text-ink'
                  }`}
              >
                Live Scorecard
              </button>
            </div>
            {timelineTab === 'overs' && (
              <span className="text-xs text-ink-muted">
                Tap any ball to edit or delete • Newest over first
              </span>
            )}
          </div>

          {timelineTab === 'overs' ? (
            <>
              {currentOverObj && (
                <div className="p-3.5 rounded-xl bg-accent/10 border border-accent/30">
                  <div className="text-xs font-bold uppercase text-accent-text mb-2">
                    {currentOverObj.bowlerName || `Over ${currentOverObj.overNumber}`} • {currentOverObj.runs} runs
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {currentOverObj.balls.map((b) => (
                      <button
                        key={b.id}
                        onClick={() => setEditingDelivery({ ...b })}
                        className="hover:scale-105 transition-transform"
                      >
                        <BallPill badge={b.badge} isWicket={b.is_wicket} isFour={b.is_four} isSix={b.is_six} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {[...(scorecard?.overs || [])]
                  .sort((a, b) => b.overNumber - a.overNumber)
                  .map((ov) => (
                    <div key={ov.overNumber} className="p-3 rounded-xl bg-surface-muted border border-line flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-ink min-w-[110px] max-w-[160px] truncate tabular-nums">
                        {ov.bowlerName || `OVER ${ov.overNumber}`}
                        <div className="font-normal text-ink-muted">{ov.runs}r, {ov.wickets}w</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 flex-1">
                        {ov.balls.map((b) => (
                          <button
                            key={b.id}
                            onClick={() => setEditingDelivery({ ...b })}
                            className="hover:scale-105 transition-transform"
                          >
                            <BallPill badge={b.badge} isWicket={b.is_wicket} isFour={b.is_four} isSix={b.is_six} />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </>
          ) : (
            <div className="space-y-4 max-h-[26rem] overflow-y-auto">
              {/* Inline Batting Scorecard */}
              <div className="border border-line rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-surface-muted border-b border-line text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {battingTeam?.name || 'Batting'} Scorecard
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead className="bg-surface-muted/60 text-ink-muted border-b border-line text-xs">
                      <tr>
                        <th className="py-2 px-3 text-left">Batter</th>
                        <th className="py-2 px-2 text-left">Status</th>
                        <th className="py-2 px-2 text-right">R</th>
                        <th className="py-2 px-2 text-right">B</th>
                        <th className="py-2 px-2 text-right">4s/6s</th>
                        <th className="py-2 px-3 text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(scorecard?.batters || []).map((b) => (
                        <tr key={b.playerId} className={b.isStriker || b.isNonStriker ? 'bg-accent/10' : ''}>
                          <td className="py-2 px-3">
                            <PlayerLink
                              playerId={b.playerId}
                              name={`${b.name}${b.isStriker ? ' ★' : ''}`}
                              avatarUrl={b.avatarUrl}
                              showAvatar={false}
                            />
                          </td>
                          <td className="py-2 px-2 text-xs text-ink-muted">{b.dismissalText}</td>
                          <td className="py-2 px-2 text-right font-bold tabular-nums text-ink">{b.runs}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-ink-muted">{b.balls}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-ink-muted">{b.fours}/{b.sixes}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(b.strikeRate, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Inline Bowling Scorecard */}
              <div className="border border-line rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-surface-muted border-b border-line text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {bowlingTeam?.name || 'Bowling'} Figures
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead className="bg-surface-muted/60 text-ink-muted border-b border-line text-xs">
                      <tr>
                        <th className="py-2 px-3 text-left">Bowler</th>
                        <th className="py-2 px-2 text-right">O</th>
                        <th className="py-2 px-2 text-right">M</th>
                        <th className="py-2 px-2 text-right">R</th>
                        <th className="py-2 px-2 text-right">W</th>
                        <th className="py-2 px-3 text-right">ECO</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {(scorecard?.bowlers || []).map((bw) => (
                        <tr key={bw.playerId} className={bw.isCurrent ? 'bg-accent/10' : ''}>
                          <td className="py-2 px-3">
                            <PlayerLink
                              playerId={bw.playerId}
                              name={`${bw.name}${bw.isCurrent ? ' *' : ''}`}
                              avatarUrl={bw.avatarUrl}
                              showAvatar={false}
                            />
                          </td>
                          <td className="py-2 px-2 text-right tabular-nums text-ink">{bw.oversDisplay}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-ink">{bw.maidens}</td>
                          <td className="py-2 px-2 text-right tabular-nums text-ink">{bw.runs}</td>
                          <td className="py-2 px-2 text-right font-bold tabular-nums text-accent-text">{bw.wickets}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(bw.economy, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Match Actions + Quick Add Player + AI Stub + Audit Log */}
        <div className="lg:col-span-5 space-y-4">
          {/* Innings & Match Completion */}
          <div className="analytics-card p-5 space-y-3">
            <h3 className="text-base font-display font-bold text-ink">
              Innings &amp; Match Controls
            </h3>
            <div className="flex flex-wrap gap-2.5">
              {deliveries.length === 0 && match?.status === 'live' && (
                <button
                  disabled={busy || !session}
                  onClick={async () => {
                    if (!session) return;
                    setBusy(true);
                    try {
                      await supabase
                        .from('matches')
                        .update({ status: 'upcoming', current_innings_number: 1, target_runs: null })
                        .eq('id', matchId);
                      setMatch((prev) =>
                        prev ? { ...prev, status: 'upcoming', current_innings_number: 1, target_runs: null } : prev
                      );
                      await silentReload();
                      notify('Match reverted to Upcoming.', 'success');
                      navigate('/matches');
                    } catch (err) {
                      notify(err.message, 'error');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <Undo2 className="w-4 h-4" /> Back to Upcoming
                </button>
              )}
              {currentInnings?.innings_number === 1 && (
                <button
                  disabled={busy || !session}
                  onClick={handleEndFirstInnings}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-brand hover:bg-brand/90 text-white text-sm font-semibold disabled:opacity-50 transition-colors"
                >
                  End 1st Innings → Start Chase
                </button>
              )}
              {currentInnings?.innings_number === 2 && (
                <button
                  disabled={busy || !session}
                  onClick={handleReopenFirstInnings}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-surface-muted hover:bg-surface-hover border border-line text-ink text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <Undo2 className="w-4 h-4" /> Back to 1st Innings
                </button>
              )}
              <button
                disabled={busy || !session}
                onClick={handleCompleteMatch}
                className="flex-1 py-2.5 px-3 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                <Flag className="w-4 h-4" /> Complete Match
              </button>
            </div>
            {suggestedMomContenders.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  <Award className="w-3.5 h-3.5" />
                  <span>Suggested MOM (MVP Points)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedMomContenders.map((c) => {
                    const selected = pomId === c.playerId;
                    return (
                      <button
                        key={c.playerId}
                        type="button"
                        title={c.tooltipText}
                        onClick={() => setPomId(selected ? '' : c.playerId)}
                        className={`text-left px-2.5 py-1.5 rounded-xl border text-xs transition-colors ${selected
                          ? 'border-accent bg-accent text-accent-contrast font-bold shadow-sm'
                          : 'border-line bg-surface-muted hover:bg-surface-hover text-ink'
                          }`}
                      >
                        <div className="font-bold flex items-center justify-between gap-2">
                          <span>
                            {c.name}
                            {c.teamShort ? ` (${c.teamShort})` : ''}
                          </span>
                          <span className="text-[11px] font-extrabold tabular-nums">
                            {formatMvpPoints(c.impactScore)} pts
                          </span>
                        </div>
                        <div className="text-[11px] opacity-85 tabular-nums">{c.summary}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-ink-muted mb-1">Player of the Match (optional)</label>
              <select value={pomId} onChange={(e) => setPomId(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm">
                <option value="">Select Player of the Match...</option>
                {allMatchPlayersDeduped.map((p) => (
                  <option key={p.id} value={p.id}>{p.full_name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick-Add New Player to Match */}
          <div className="analytics-card p-5 space-y-2.5">
            <h3 className="text-sm font-display font-bold text-ink flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-accent-text" /> Quick-Add Player to Match Squad
            </h3>
            <form onSubmit={handleQuickAddMatchPlayer} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={quickPlayerName}
                onChange={(e) => setQuickPlayerName(e.target.value)}
                placeholder="Player full name..."
                className="flex-1 h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm min-w-[140px]"
              />
              <select value={quickPlayerTeam} onChange={(e) => setQuickPlayerTeam(e.target.value)} className="h-10 px-2.5 rounded-xl border border-line bg-surface text-ink text-sm">
                {[maps.teamsMap.get(match.team_a_id), maps.teamsMap.get(match.team_b_id)].filter(Boolean).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <button type="submit" disabled={busy || !session} className="h-10 px-3.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-semibold transition-colors">
                Add
              </button>
            </form>
          </div>

          {/* Audit Log + Collapsed AI Queue Toggle */}
          <div className="analytics-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowAudit((v) => !v)}
                className="text-xs font-semibold text-ink hover:text-accent-text transition-colors"
              >
                Audit Log ({auditLogs.length})
              </button>
              <button
                type="button"
                onClick={() => setShowAiStub((v) => !v)}
                className="px-2 py-1 rounded-lg bg-surface-muted border border-line text-[11px] font-medium text-ink-muted hover:text-ink inline-flex items-center gap-1 transition-colors"
              >
                <Sparkles className="w-3 h-3" />
                AI Queue ({aiSuggestions.length})
              </button>
            </div>

            {showAiStub && (
              <div className="pt-2 border-t border-line space-y-2 text-xs">
                {aiSuggestions.length === 0 ? (
                  <p className="text-ink-muted">
                    No pending AI camera suggestions. Detected events will appear here when video integration is connected.
                  </p>
                ) : (
                  aiSuggestions.map((s) => (
                    <div key={s.id} className="p-2.5 rounded-lg bg-surface-muted border border-line flex items-center justify-between gap-2">
                      <span>AI detected: <strong>{s.event_type}</strong> ({Math.round((s.confidence || 0) * 100)}%)</span>
                      <div className="flex gap-1">
                        <button onClick={() => handleAcceptAiSuggestion(s)} className="p-1.5 rounded bg-accent text-accent-contrast"><Check className="w-3.5 h-3.5" /></button>
                        <button onClick={() => supabase.from('ai_event_suggestions').update({ status: 'rejected' }).eq('id', s.id).then(loadMatchData)} className="p-1.5 rounded bg-rose-600 text-white"><X className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {showAudit && (
              <div className="pt-2 border-t border-line max-h-40 overflow-y-auto space-y-1.5 text-xs">
                {auditLogs.map((a) => (
                  <div key={a.id} className="flex justify-between text-ink-muted">
                    <span>{a.action} {a.details?.badge ? `(${a.details.badge})` : ''}</span>
                    <span>{new Date(a.created_at).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* WICKET ENTRY MODAL */}
      {wicketModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
            <div className="analytics-card w-full max-w-md p-6 space-y-4 shadow-2xl my-auto">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-display font-bold text-rose-600 dark:text-rose-400">Record Wicket</h2>
                <button onClick={() => setWicketModal(false)} className="p-1.5 text-ink-muted hover:text-ink"><X className="w-5 h-5" /></button>
              </div>

              <div className="space-y-3 text-sm">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Wicket Type</label>
                  <select
                    value={wType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      setWType(nextType);
                      if (nextType === 'direct_out' && currentInnings?.striker_id) {
                        setWDismissedId(currentInnings.striker_id);
                      }
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                  >
                    {WICKET_TYPES.map((wt) => (
                      <option key={wt.id} value={wt.id}>
                        {wt.label} {!wt.bowlerCredit && wt.id !== 'other' ? '(No bowler wicket credit)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Dismissed Batter</label>
                  <select value={wDismissedId} onChange={(e) => setWDismissedId(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink">
                    {[currentInnings?.striker_id, currentInnings?.non_striker_id]
                      .filter(Boolean)
                      .map((pid) => (
                        <option key={pid} value={pid}>
                          {maps.playersMap.get(pid)?.full_name} {pid === currentInnings?.striker_id ? '(Striker)' : '(Non-Striker)'}
                        </option>
                      ))}
                  </select>
                </div>

                {WICKET_TYPES.find((wt) => wt.id === wType)?.needsFielder && (
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1">Fielder / Wicketkeeper</label>
                    <select value={wFielderId} onChange={(e) => setWFielderId(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink">
                      <option value="">Select Fielder...</option>
                      {bowlingSquad.map((p) => (
                        <option key={p.id} value={p.id}>{p.full_name}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                    Runs completed before wicket <span className="font-normal opacity-80">(e.g. tap 1 if run out going for 2nd)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {[0, 1, 2, 3].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setWBatRuns(r)}
                        className={`flex-1 h-10 rounded-xl border text-sm font-bold transition-colors ${
                          wBatRuns === r
                            ? 'bg-accent text-accent-contrast border-accent shadow-sm'
                            : 'bg-surface border-line text-ink hover:bg-surface-hover'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      max={4}
                      value={wBatRuns}
                      onChange={(e) => setWBatRuns(Number(e.target.value))}
                      className="w-16 h-10 px-2.5 rounded-xl border border-line bg-surface text-ink text-center font-bold tabular-nums"
                      aria-label="Custom runs completed before wicket"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Incoming Batter</label>
                  <select value={wIncomingId} onChange={(e) => setWIncomingId(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink">
                    <option value="">Select Incoming Batter (or All Out)...</option>
                    {availableBatters.map((p) => (
                      <option key={p.id} value={p.id}>{p.full_name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setWicketModal(false)} className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink hover:bg-surface-hover text-sm font-medium transition-colors">Cancel</button>
                <button
                  onClick={async () => {
                    await handleScoreBall(
                      {
                        deliveryType: 'legal',
                        runsOffBat: wBatRuns,
                        extraRuns: 0,
                        isWicket: true,
                        wicketType: wType,
                        dismissedPlayerId: wDismissedId,
                        fielderId: wFielderId || null,
                      },
                      wIncomingId || null
                    );
                    setWicketModal(false);
                  }}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
                >
                  Confirm Wicket
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* EDIT / DELETE DELIVERY MODAL */}
      {editingDelivery && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
            <div className="analytics-card w-full max-w-md p-6 space-y-4 shadow-2xl my-auto">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-display font-bold text-ink flex items-center gap-2">
                  <Edit3 className="w-4 h-4" /> Edit Delivery (Over {editingDelivery.over_number}.{editingDelivery.ball_number})
                </h2>
                <button onClick={() => setEditingDelivery(null)} className="p-1.5 text-ink-muted hover:text-ink"><X className="w-5 h-5" /></button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Delivery Type</label>
                  <select
                    value={editingDelivery.delivery_type}
                    onChange={(e) => setEditingDelivery({ ...editingDelivery, delivery_type: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                  >
                    <option value="legal">Legal</option>
                    <option value="wide">Wide</option>
                    <option value="no_ball">No Ball</option>
                    <option value="no_pace">No Pace</option>
                    <option value="bye">Bye</option>
                    <option value="penalty">Penalty</option>
                    <option value="bye">Bye (Legacy)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Runs Off Bat</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={editingDelivery.runs_off_bat}
                    onChange={(e) => setEditingDelivery({ ...editingDelivery, runs_off_bat: Number(e.target.value) })}
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Extra Runs</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={editingDelivery.extra_runs}
                    onChange={(e) => setEditingDelivery({ ...editingDelivery, extra_runs: Number(e.target.value) })}
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Striker</label>
                  <select
                    value={editingDelivery.striker_id || ''}
                    onChange={(e) => {
                      const nextStrikerId = e.target.value;
                      setEditingDelivery({
                        ...editingDelivery,
                        striker_id: nextStrikerId,
                        dismissed_player_id:
                          editingDelivery.is_wicket && editingDelivery.wicket_type === 'direct_out'
                            ? nextStrikerId
                            : editingDelivery.dismissed_player_id,
                      });
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                  >
                    {battingSquad.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Bowler</label>
                  <select
                    value={editingDelivery.bowler_id || ''}
                    onChange={(e) => setEditingDelivery({ ...editingDelivery, bowler_id: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                  >
                    {bowlingSquad.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                  </select>
                </div>

                <div className="col-span-2 pt-1 border-t border-line">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingDelivery.is_wicket)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setEditingDelivery({
                          ...editingDelivery,
                          is_wicket: checked,
                          wicket_type: checked ? (editingDelivery.wicket_type || 'caught') : null,
                          dismissed_player_id: checked
                            ? (editingDelivery.dismissed_player_id || editingDelivery.striker_id || '')
                            : null,
                          fielder_id: checked ? (editingDelivery.fielder_id || '') : null,
                        });
                      }}
                      className="w-4 h-4 accent-rose-600 rounded"
                    />
                    <span>Wicket on this ball</span>
                  </label>
                </div>

                {editingDelivery.is_wicket && (
                  <>
                    <div className="col-span-2">
                      <label className="block text-xs font-semibold text-ink-muted mb-1">Wicket Type</label>
                      <select
                        value={editingDelivery.wicket_type || 'caught'}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setEditingDelivery({
                            ...editingDelivery,
                            wicket_type: nextType,
                            dismissed_player_id:
                              nextType === 'direct_out'
                                ? editingDelivery.striker_id || editingDelivery.dismissed_player_id
                                : editingDelivery.dismissed_player_id,
                          });
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                      >
                        {WICKET_TYPES.map((wt) => (
                          <option key={wt.id} value={wt.id}>
                            {wt.label} {!wt.bowlerCredit && wt.id !== 'other' ? '(No bowler wicket credit)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">Dismissed Batter</label>
                      <select
                        value={editingDelivery.dismissed_player_id || editingDelivery.striker_id || ''}
                        onChange={(e) => setEditingDelivery({ ...editingDelivery, dismissed_player_id: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                      >
                        {battingSquad.map((p) => (
                          <option key={p.id} value={p.id}>{p.full_name}</option>
                        ))}
                      </select>
                    </div>

                    {WICKET_TYPES.find((wt) => wt.id === editingDelivery.wicket_type)?.needsFielder && (
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">Fielder / Wicketkeeper</label>
                        <select
                          value={editingDelivery.fielder_id || ''}
                          onChange={(e) => setEditingDelivery({ ...editingDelivery, fielder_id: e.target.value })}
                          className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink"
                        >
                          <option value="">Select Fielder...</option>
                          {bowlingSquad.map((p) => (
                            <option key={p.id} value={p.id}>{p.full_name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = editingDelivery;
                    setConfirmDialog({
                      title: 'Delete Delivery?',
                      message: `Delete Over ${target.over_number}.${target.ball_number} (${target.badge}) and recalculate match stats?`,
                      confirmLabel: 'Delete Ball',
                      tone: 'danger',
                      onConfirm: async () => {
                        await writeQueueRef.current;
                        const resolvedId =
                          (target.idempotency_key &&
                            latestDeliveriesRef.current.find((d) => d.idempotency_key === target.idempotency_key)?.id) ||
                          target.id;
                        const willBeEmpty =
                          latestDeliveriesRef.current.filter((d) => d.id !== resolvedId).length === 0;
                        await deleteDeliveryInSupabase({
                          matchId,
                          deliveryId: resolvedId,
                          actorEmail: session?.user?.email,
                        });
                        if (willBeEmpty) {
                          await supabase
                            .from('matches')
                            .update({ status: 'upcoming', current_innings_number: 1, target_runs: null })
                            .eq('id', matchId);
                          setMatch((prev) =>
                            prev ? { ...prev, status: 'upcoming', current_innings_number: 1, target_runs: null } : prev
                          );
                        }
                        setEditingDelivery(null);
                        await loadMatchData(true);
                        scheduleGlobalSync();
                      },
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Ball
                </button>

                <div className="flex gap-2">
                  <button onClick={() => setEditingDelivery(null)} className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink hover:bg-surface-hover text-sm transition-colors">Cancel</button>
                  <button
                    onClick={async () => {
                      await writeQueueRef.current;
                      const resolvedId =
                        (editingDelivery.idempotency_key &&
                          latestDeliveriesRef.current.find((d) => d.idempotency_key === editingDelivery.idempotency_key)?.id) ||
                        editingDelivery.id;
                      await editDeliveryInSupabase({
                        matchId,
                        deliveryId: resolvedId,
                        patch: editingDelivery,
                        actorEmail: session?.user?.email,
                      });
                      setEditingDelivery(null);
                      await loadMatchData(true);
                      scheduleGlobalSync();
                    }}
                    className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold transition-colors"
                  >
                    Save Correction
                  </button>
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
      {/* SPONSOR OVERLAY SETTINGS MODAL */}
      {sponsorModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="analytics-card w-full max-w-md p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Tv className="w-5 h-5 text-amber-500" />
                  <h2 className="text-lg font-display font-bold text-ink">Broadcast Sponsor Settings</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSponsorModalOpen(false)}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-sm">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Sponsor Title</label>
                  <input
                    type="text"
                    value={sponsorDraft.sponsor_title}
                    onChange={(e) => setSponsorDraft((d) => ({ ...d, sponsor_title: e.target.value }))}
                    placeholder="Official Tournament Sponsor"
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">
                    Sponsor Video URL <span className="font-normal opacity-75">(optional — leave blank for break card)</span>
                  </label>
                  <input
                    type="text"
                    value={sponsorDraft.sponsor_video_url}
                    onChange={(e) => setSponsorDraft((d) => ({ ...d, sponsor_video_url: e.target.value }))}
                    placeholder="/sponsors/sponsor1.mp4 or https://.../ad.mp4"
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Display Layout on Live Stream</label>
                  <select
                    value={sponsorDraft.display_mode}
                    onChange={(e) => setSponsorDraft((d) => ({ ...d, display_mode: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm"
                  >
                    <option value="fullscreen">Fullscreen Sponsor Break (between overs)</option>
                    <option value="corner">Top-Right Corner Box (during play)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">
                    Bottom Scrolling Ticker Text <span className="font-normal opacity-75">(Show Ticker button)</span>
                  </label>
                  <input
                    type="text"
                    value={sponsorDraft.ticker_text}
                    onChange={(e) => setSponsorDraft((d) => ({ ...d, ticker_text: e.target.value }))}
                    placeholder={DEFAULT_TICKER_TEXT}
                    className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-ink-muted">
                      Ticker Scroll Duration <span className="font-normal opacity-75">(higher = slower)</span>
                    </label>
                    <span className="text-xs font-bold tabular-nums text-accent-text">
                      {sponsorDraft.ticker_duration_sec}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={180}
                    step={5}
                    value={sponsorDraft.ticker_duration_sec}
                    onChange={(e) =>
                      setSponsorDraft((d) => ({ ...d, ticker_duration_sec: Number(e.target.value) }))
                    }
                    className="w-full accent-[var(--skm-accent)] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-ink-muted mt-0.5">
                    <span>20s (Fast)</span>
                    <span>75s (Default)</span>
                    <span>180s (Slow)</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSponsorModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink hover:bg-surface-hover text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sponsorBusy}
                  onClick={() => handleSaveSponsorSettings(false)}
                  className="px-4 py-2 rounded-xl bg-brand text-white hover:opacity-90 text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  type="button"
                  disabled={sponsorBusy}
                  onClick={() => handleSaveSponsorSettings(true)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-bold transition-colors disabled:opacity-50"
                >
                  Save & Show Live
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* COMPLETE MATCH & SUGGESTED MOM MODAL */}
      {completeModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="analytics-card w-full max-w-lg p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-500" />
                  <h2 className="text-lg font-display font-bold text-ink">Complete Match &amp; Man of the Match</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCompleteModalOpen(false)}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {suggestedMomContenders.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    Suggested MOM (MVP Formula Across Both Teams)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {suggestedMomContenders.map((c, idx) => {
                      const selected = pomId === c.playerId;
                      return (
                        <button
                          key={c.playerId}
                          type="button"
                          title={c.tooltipText}
                          onClick={() => setPomId(selected ? '' : c.playerId)}
                          className={`text-left p-3 rounded-xl border transition-all ${selected
                            ? 'border-accent bg-accent text-accent-contrast shadow-sm'
                            : 'border-line bg-surface-muted hover:bg-surface-hover text-ink'
                            }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-bold text-sm truncate">
                              {idx === 0 ? '★ ' : ''}{c.name}
                            </span>
                            <span className="text-xs font-extrabold tabular-nums shrink-0">
                              {formatMvpPoints(c.impactScore)} pts
                            </span>
                          </div>
                          <div className="text-xs opacity-90 tabular-nums mt-1 font-medium flex items-center justify-between gap-2">
                            <span>{c.summary}</span>
                            {c.teamShort && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/15 shrink-0">
                                {c.teamShort}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Player of the Match (or choose any player)
                </label>
                <select
                  value={pomId}
                  onChange={(e) => setPomId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm"
                >
                  <option value="">No Player of the Match selected</option>
                  {allMatchPlayersDeduped.map((p) => (
                    <option key={p.id} value={p.id}>{p.full_name}</option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setCompleteModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink hover:bg-surface-hover text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setCompleteModalOpen(false);
                    await executeCompleteMatch();
                  }}
                  className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Flag className="w-4 h-4" /> Complete &amp; Publish
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* STYLED CONFIRMATION MODAL */}
      {confirmDialog && (
        <ModalPortal>
          <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="analytics-card w-full max-w-sm p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-display font-bold text-ink">{confirmDialog.title}</h2>
                <button
                  type="button"
                  onClick={() => setConfirmDialog(null)}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-ink-muted">{confirmDialog.message}</p>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDialog(null)}
                  className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink hover:bg-surface-hover text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const fn = confirmDialog.onConfirm;
                    setConfirmDialog(null);
                    if (fn) await fn();
                  }}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 ${confirmDialog.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-accent hover:bg-accent-hover text-accent-contrast'
                    }`}
                >
                  {confirmDialog.confirmLabel || 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

