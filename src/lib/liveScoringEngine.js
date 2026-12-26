import { supabase } from './supabase';
import { ballsToOversDisplay } from './cricketStats';

export const BOWLER_CREDITED_WICKETS = new Set([
  'bowled',
  'caught',
  'lbw',
  'stumped',
  'hit_wicket',
  'direct_out',
]);

export const WICKET_TYPES = [
  { id: 'caught', label: 'Caught', needsFielder: true, bowlerCredit: true },
  { id: 'bowled', label: 'Bowled', needsFielder: false, bowlerCredit: true },
  { id: 'lbw', label: 'LBW', needsFielder: false, bowlerCredit: true },
  { id: 'run_out', label: 'Run Out', needsFielder: true, bowlerCredit: false },
  { id: 'stumped', label: 'Stumped', needsFielder: true, bowlerCredit: true },
  { id: 'hit_wicket', label: 'Hit Wicket', needsFielder: false, bowlerCredit: true },
  { id: 'retired_out', label: 'Retired Out', needsFielder: false, bowlerCredit: false },
  { id: 'direct_out', label: 'Direct Out', needsFielder: false, bowlerCredit: true },
  { id: 'other', label: 'Other', needsFielder: false, bowlerCredit: false },
];

export function isPowerOverEnabledForMatch(match, categoriesMap = null) {
  if (!match) return true;
  const cat = categoriesMap?.get(match.category_id);
  const label = (cat?.slug || cat?.name || '').toLowerCase();
  if (label) return label !== 'kids';
  return !/\bkids\b/i.test(match.title || '');
}

export function formatBallBadge(d, powerOverEnabled = true) {
  const isPowerOver = powerOverEnabled && d.over_number === 4;
  if (d.is_wicket) {
    if (isPowerOver) return d.runs_off_bat > 0 ? `${d.runs_off_bat}+W-5` : 'W (-5)';
    return d.runs_off_bat > 0 ? `${d.runs_off_bat}+W` : 'W';
  }
  if (d.delivery_type === 'wide') {
    const base = isPowerOver ? 2 : 1;
    return d.extra_runs > base ? `WD+${d.extra_runs - base}` : isPowerOver ? 'WD(2)' : 'WD';
  }
  if (d.delivery_type === 'no_ball') {
    const base = isPowerOver ? 2 : 1;
    const totalExtra = (d.runs_off_bat || 0) + Math.max(0, (d.extra_runs || 0) - base);
    return totalExtra > 0 ? `NB+${totalExtra}` : isPowerOver ? 'NB(2)' : 'NB';
  }
  if (d.delivery_type === 'no_pace') {
    return d.runs_off_bat > 0 ? `NP+${d.runs_off_bat}` : 'NP';
  }
  if (d.delivery_type === 'bye') return `${d.extra_runs}B`;
  if (d.delivery_type === 'leg_bye') return `${d.extra_runs}LB`;
  if (d.delivery_type === 'penalty') return `${d.extra_runs}P`;
  return String(d.runs_off_bat ?? 0);
}

export function buildDeliveryPayload({
  matchId,
  innings,
  existingDeliveries,
  deliveryType,
  runsOffBat = 0,
  extraRuns = 0,
  isWicket = false,
  wicketType = null,
  dismissedPlayerId = null,
  fielderId = null,
  keepStrike = false,
  idempotencyKey,
  powerOverEnabled = true,
}) {
  const legalBallsBefore = existingDeliveries.filter((d) => d.is_legal_delivery).length;
  const maxSeq = existingDeliveries.reduce((m, d) => Math.max(m, d.sequence_number || 0), 0);

  const isLegal =
    deliveryType === 'legal' || deliveryType === 'bye' || deliveryType === 'leg_bye';

  const overNumber = Math.floor(legalBallsBefore / 6) + 1;
  const ballNumber = (legalBallsBefore % 6) + (isLegal ? 1 : 0);

  // Over 4 is the Power Over (disabled for Kids): all runs doubled (x2), and any wicket subtracts 5
  const isPowerOver = powerOverEnabled && overNumber === 4;
  const multiplier = isPowerOver ? 2 : 1;
  const baseRunsOffBat = runsOffBat || 0;
  const baseExtraRuns = extraRuns || 0;

  const effectiveRunsOffBat = baseRunsOffBat * multiplier;
  const effectiveExtraRuns = baseExtraRuns * multiplier;
  const wicketPenalty = isPowerOver && isWicket ? 5 : 0;
  const totalRunsOnBall = effectiveRunsOffBat + effectiveExtraRuns - wicketPenalty;

  const isFour = baseRunsOffBat === 4;
  const isSix = baseRunsOffBat === 6;

  // Strike rotation uses physical (pre-doubled) runs unless keepStrike is enabled
  let runsForStrikeRotation = 0;
  if (deliveryType === 'legal' || deliveryType === 'no_pace') runsForStrikeRotation = baseRunsOffBat;
  else if (deliveryType === 'bye' || deliveryType === 'leg_bye') runsForStrikeRotation = baseExtraRuns;
  else if (deliveryType === 'wide') runsForStrikeRotation = Math.max(0, baseExtraRuns - 1);
  else if (deliveryType === 'no_ball') runsForStrikeRotation = baseRunsOffBat + Math.max(0, baseExtraRuns - 1);

  const shouldSwapStrikeForRuns = keepStrike ? false : runsForStrikeRotation % 2 === 1;
  const overCompleted = isLegal && (legalBallsBefore + 1) % 6 === 0;

  return {
    row: {
      match_id: matchId,
      innings_id: innings.id,
      sequence_number: maxSeq + 1,
      idempotency_key:
        idempotencyKey ||
        `${innings.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      over_number: overNumber,
      ball_number: Math.max(1, ballNumber),
      striker_id: innings.striker_id,
      non_striker_id: innings.non_striker_id,
      bowler_id: innings.current_bowler_id,
      delivery_type: deliveryType,
      extra_type: deliveryType === 'legal' ? null : deliveryType,
      is_legal_delivery: isLegal,
      runs_off_bat: effectiveRunsOffBat,
      extra_runs: effectiveExtraRuns,
      total_runs_on_ball: totalRunsOnBall,
      is_four: isFour,
      is_six: isSix,
      is_wicket: isWicket,
      wicket_type: isWicket ? wicketType : null,
      dismissed_player_id: isWicket ? dismissedPlayerId : null,
      fielder_id: isWicket ? fielderId || null : null,
    },
    shouldSwapStrikeForRuns,
    overCompleted,
    isPowerOver,
  };
}

export function computeNextInningsState({ innings, built, incomingBatterId = null }) {
  let nextStriker = innings.striker_id;
  let nextNonStriker = innings.non_striker_id;

  if (built.row.is_wicket) {
    if (built.row.dismissed_player_id === nextStriker) {
      nextStriker = incomingBatterId || null;
    } else if (built.row.dismissed_player_id === nextNonStriker) {
      nextNonStriker = incomingBatterId || null;
    }
  }

  if (built.shouldSwapStrikeForRuns) {
    const tmp = nextStriker;
    nextStriker = nextNonStriker;
    nextNonStriker = tmp;
  }

  if (built.overCompleted) {
    const tmp = nextStriker;
    nextStriker = nextNonStriker;
    nextNonStriker = tmp;
  }

  return {
    striker_id: nextStriker,
    non_striker_id: nextNonStriker,
    current_bowler_id: built.overCompleted ? null : innings.current_bowler_id,
    last_over_bowler_id: built.overCompleted ? innings.current_bowler_id : innings.last_over_bowler_id,
    status: 'in_progress',
  };
}

export async function recordDeliveryInSupabase({
  matchId,
  innings,
  existingDeliveries,
  deliveryParams,
  incomingBatterId = null,
  actorEmail = null,
  powerOverEnabled = true,
}) {
  const built = buildDeliveryPayload({
    matchId,
    innings,
    existingDeliveries,
    powerOverEnabled,
    ...deliveryParams,
  });

  const { data: inserted, error: insErr } = await supabase
    .from('ball_events')
    .insert(built.row)
    .select()
    .single();
  if (insErr) throw insErr;

  const inningsUpdate = computeNextInningsState({ innings, built, incomingBatterId });

  const [{ error: innErr }] = await Promise.all([
    supabase.from('match_innings').update(inningsUpdate).eq('id', innings.id),
    supabase.from('scoring_audit_log').insert({
      match_id: matchId,
      innings_id: innings.id,
      delivery_id: inserted.id,
      action: 'record_delivery',
      actor_email: actorEmail,
      details: { badge: formatBallBadge(built.row, powerOverEnabled), over: built.row.over_number, ball: built.row.ball_number },
    }),
  ]);
  if (innErr) throw innErr;

  const { error: rpcErr } = await supabase.rpc('recompute_live_match', { p_match_id: matchId });
  if (rpcErr) throw rpcErr;

  return { inserted, overCompleted: built.overCompleted };
}

export async function undoLastDeliveryInSupabase({ matchId, innings, deliveries, actorEmail, powerOverEnabled = true }) {
  if (!deliveries || deliveries.length === 0) return null;
  const sorted = [...deliveries].sort((a, b) => (a.sequence_number || 0) - (b.sequence_number || 0));
  const last = sorted[sorted.length - 1];

  const isTemp = String(last.id || '').startsWith('temp-');
  const delQuery =
    isTemp && last.idempotency_key
      ? supabase.from('ball_events').delete().eq('idempotency_key', last.idempotency_key)
      : supabase.from('ball_events').delete().eq('id', last.id);

  const { error: delErr } = await delQuery;
  if (delErr) throw delErr;

  await Promise.all([
    supabase
      .from('match_innings')
      .update({
        striker_id: last.striker_id || innings.striker_id,
        non_striker_id: last.non_striker_id || innings.non_striker_id,
        current_bowler_id: last.bowler_id || innings.current_bowler_id,
      })
      .eq('id', innings.id),
    supabase.from('scoring_audit_log').insert({
      match_id: matchId,
      innings_id: innings.id,
      delivery_id: isTemp ? null : last.id,
      action: 'undo_delivery',
      actor_email: actorEmail,
      details: { undoneBadge: formatBallBadge(last, powerOverEnabled), over: last.over_number, ball: last.ball_number },
    }),
  ]);

  const { error: rpcErr } = await supabase.rpc('recompute_live_match', { p_match_id: matchId });
  if (rpcErr) throw rpcErr;

  return last;
}

export async function editDeliveryInSupabase({ matchId, deliveryId, patch, actorEmail }) {
  const isLegal =
    patch.delivery_type === 'legal' ||
    patch.delivery_type === 'bye' ||
    patch.delivery_type === 'leg_bye';
  const runsOffBat = Number(patch.runs_off_bat || 0);
  const extraRuns = Number(patch.extra_runs || 0);

  const { error: updErr } = await supabase
    .from('ball_events')
    .update({
      delivery_type: patch.delivery_type,
      extra_type: patch.delivery_type === 'legal' ? null : patch.delivery_type,
      is_legal_delivery: isLegal,
      runs_off_bat: runsOffBat,
      extra_runs: extraRuns,
      total_runs_on_ball: runsOffBat + extraRuns,
      is_four: runsOffBat === 4,
      is_six: runsOffBat === 6,
      striker_id: patch.striker_id,
      bowler_id: patch.bowler_id,
      is_wicket: Boolean(patch.is_wicket),
      wicket_type: patch.is_wicket ? patch.wicket_type : null,
      dismissed_player_id: patch.is_wicket ? patch.dismissed_player_id : null,
      fielder_id: patch.is_wicket ? patch.fielder_id || null : null,
      is_edited: true,
      edited_note: patch.edited_note || 'Edited by scorer',
    })
    .eq('id', deliveryId);

  if (updErr) throw updErr;

  await supabase.from('scoring_audit_log').insert({
    match_id: matchId,
    delivery_id: deliveryId,
    action: 'edit_delivery',
    actor_email: actorEmail,
    details: patch,
  });

  const { error: rpcErr } = await supabase.rpc('recompute_live_match', { p_match_id: matchId });
  if (rpcErr) throw rpcErr;
}

export async function deleteDeliveryInSupabase({ matchId, deliveryId, actorEmail }) {
  const { error: delErr } = await supabase.from('ball_events').delete().eq('id', deliveryId);
  if (delErr) throw delErr;

  await supabase.from('scoring_audit_log').insert({
    match_id: matchId,
    delivery_id: deliveryId,
    action: 'delete_delivery',
    actor_email: actorEmail,
  });

  const { error: rpcErr } = await supabase.rpc('recompute_live_match', { p_match_id: matchId });
  if (rpcErr) throw rpcErr;
}

// Offline Queue Helpers
export function getOfflineQueue(matchId) {
  try {
    const raw = localStorage.getItem(`skm_offline_queue_${matchId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(matchId, queue) {
  try {
    localStorage.setItem(`skm_offline_queue_${matchId}`, JSON.stringify(queue));
  } catch {
    // ignore storage errors
  }
}

// Build complete batting, bowling, FOW, partnership, over-by-over scorecard from deliveries
export function buildInningsScorecard(innings, deliveries, playersMap, powerOverEnabled = true) {
  if (!innings) return null;
  const sorted = [...deliveries].sort((a, b) => (a.sequence_number || 0) - (b.sequence_number || 0));

  const battersMap = new Map();
  const ensureBatter = (pid) => {
    if (!pid) return null;
    if (!battersMap.has(pid)) {
      const p = playersMap.get(pid);
      battersMap.set(pid, {
        playerId: pid,
        name: p?.full_name || 'Unknown',
        avatarUrl: p?.avatar_url,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dismissed: false,
        dismissalText: 'not out',
      });
    }
    return battersMap.get(pid);
  };

  if (innings.striker_id) ensureBatter(innings.striker_id);
  if (innings.non_striker_id) ensureBatter(innings.non_striker_id);

  const bowlersMap = new Map();
  const ensureBowler = (pid) => {
    if (!pid) return null;
    if (!bowlersMap.has(pid)) {
      const p = playersMap.get(pid);
      bowlersMap.set(pid, {
        playerId: pid,
        name: p?.full_name || 'Unknown',
        avatarUrl: p?.avatar_url,
        balls: 0,
        runs: 0,
        wickets: 0,
        maidens: 0,
        wides: 0,
        noBalls: 0,
        overMap: new Map(),
      });
    }
    return bowlersMap.get(pid);
  };

  if (innings.current_bowler_id) ensureBowler(innings.current_bowler_id);

  const fow = [];
  const oversGrouped = new Map();
  let runningScore = 0;
  let runningWickets = 0;
  let legalCount = 0;
  let lastWicketScore = 0;
  let lastWicketBalls = 0;

  for (const d of sorted) {
    runningScore += d.total_runs_on_ball || 0;
    if (d.is_legal_delivery) legalCount += 1;

    // Batter
    const sb = ensureBatter(d.striker_id);
    if (d.non_striker_id) ensureBatter(d.non_striker_id);
    if (sb) {
      sb.runs += d.runs_off_bat || 0;
      if (d.delivery_type !== 'wide' && d.delivery_type !== 'penalty' && d.delivery_type !== 'no_pace') {
        sb.balls += 1;
      }
      if (d.is_four) sb.fours += 1;
      if (d.is_six) sb.sixes += 1;
    }

    // Bowler
    const bw = ensureBowler(d.bowler_id);
    if (bw) {
      if (d.is_legal_delivery) bw.balls += 1;
      const wicketPenalty = powerOverEnabled && d.over_number === 4 && d.is_wicket ? 5 : 0;
      const bowlerRuns =
        (d.runs_off_bat || 0) +
        (d.delivery_type === 'wide' || d.delivery_type === 'no_ball' ? d.extra_runs || 0 : 0) -
        wicketPenalty;
      bw.runs += bowlerRuns;
      if (d.delivery_type === 'wide') bw.wides += 1;
      if (d.delivery_type === 'no_ball') bw.noBalls += 1;

      if (!bw.overMap.has(d.over_number)) {
        bw.overMap.set(d.over_number, { legal: 0, runs: 0 });
      }
      const oStats = bw.overMap.get(d.over_number);
      if (d.is_legal_delivery) oStats.legal += 1;
      oStats.runs += bowlerRuns;
    }

    // Wicket
    if (d.is_wicket) {
      runningWickets += 1;
      const db = ensureBatter(d.dismissed_player_id);
      const bowlerName = playersMap.get(d.bowler_id)?.full_name || 'Bowler';
      const fielderName = playersMap.get(d.fielder_id)?.full_name || 'Fielder';
      if (db) {
        db.dismissed = true;
        if (d.wicket_type === 'bowled') db.dismissalText = `b ${bowlerName}`;
        else if (d.wicket_type === 'caught') db.dismissalText = `c ${fielderName} b ${bowlerName}`;
        else if (d.wicket_type === 'lbw') db.dismissalText = `lbw b ${bowlerName}`;
        else if (d.wicket_type === 'stumped') db.dismissalText = `st ${fielderName} b ${bowlerName}`;
        else if (d.wicket_type === 'hit_wicket') db.dismissalText = `hit wkt b ${bowlerName}`;
        else if (d.wicket_type === 'run_out') db.dismissalText = `run out (${fielderName})`;
        else if (d.wicket_type === 'retired_out') db.dismissalText = 'retired out';
        else if (d.wicket_type === 'direct_out') db.dismissalText = 'direct out';
        else db.dismissalText = d.wicket_type || 'out';
      }

      if (bw && BOWLER_CREDITED_WICKETS.has(d.wicket_type)) {
        bw.wickets += 1;
      }

      fow.push({
        wicketNumber: runningWickets,
        score: runningScore,
        overDisplay: ballsToOversDisplay(legalCount),
        playerName: db?.name || 'Batter',
        playerId: d.dismissed_player_id,
      });

      lastWicketScore = runningScore;
      lastWicketBalls = legalCount;
    }

    // Over-by-over summary
    if (!oversGrouped.has(d.over_number)) {
      oversGrouped.set(d.over_number, {
        overNumber: d.over_number,
        balls: [],
        runs: 0,
        wickets: 0,
        bowlerId: d.bowler_id,
        bowlerName: playersMap.get(d.bowler_id)?.full_name || `Over ${d.over_number}`,
      });
    }
    const ov = oversGrouped.get(d.over_number);
    ov.balls.push({ ...d, badge: formatBallBadge(d, powerOverEnabled) });
    ov.runs += d.total_runs_on_ball || 0;
    if (d.is_wicket) ov.wickets += 1;
  }

  // Finalize bowler maidens & rates
  const bowlers = [...bowlersMap.values()].map((bw) => {
    let maidens = 0;
    for (const ov of bw.overMap.values()) {
      if (ov.legal === 6 && ov.runs <= 0) maidens += 1;
    }
    return {
      ...bw,
      maidens,
      oversDisplay: ballsToOversDisplay(bw.balls),
      economy: bw.balls > 0 ? bw.runs / (bw.balls / 6) : null,
      isCurrent: bw.playerId === innings.current_bowler_id,
    };
  });

  const batters = [...battersMap.values()].map((bt) => ({
    ...bt,
    strikeRate: bt.balls > 0 ? (bt.runs / bt.balls) * 100 : null,
    isStriker: bt.playerId === innings.striker_id,
    isNonStriker: bt.playerId === innings.non_striker_id,
  }));

  const currentPartnership = {
    runs: runningScore - lastWicketScore,
    balls: legalCount - lastWicketBalls,
  };

  return {
    batters,
    bowlers,
    fow,
    overs: [...oversGrouped.values()].sort((a, b) => b.overNumber - a.overNumber),
    currentPartnership,
    totalRuns: runningScore,
    totalWickets: runningWickets,
    legalBalls: legalCount,
    oversDisplay: ballsToOversDisplay(legalCount),
    crr: legalCount > 0 ? runningScore / (legalCount / 6) : 0,
  };
}

