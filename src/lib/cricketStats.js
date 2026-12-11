// Unified cricket statistics & telemetry calculation engine
// Strictly preserves NULL semantics (missing values are not fabricated as zeroes)

export function ballsToOversDisplay(totalBalls) {
  if (!totalBalls || totalBalls <= 0) return '0.0';
  const completed = Math.floor(totalBalls / 6);
  const rem = totalBalls % 6;
  return `${completed}.${rem}`;
}

export function parseOversToBalls(oversRaw) {
  if (oversRaw === null || oversRaw === undefined || String(oversRaw).trim() === '') return null;
  const parts = String(oversRaw).trim().split('.');
  const completed = Number(parts[0]);
  const balls = parts[1] ? Number(parts[1]) : 0;
  if (Number.isNaN(completed) || Number.isNaN(balls)) return null;
  return completed * 6 + balls;
}

export function formatDecimal(val, digits = 2) {
  if (val === null || val === undefined || Number.isNaN(val) || !Number.isFinite(val)) return '—';
  return Number(val).toFixed(digits);
}

export function formatDateDisplay(match) {
  if (!match) return '—';
  if (match.match_date) {
    const dt = new Date(match.match_date + 'T00:00:00');
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  }
  if (match.raw_date) {
    return `${match.raw_date} (Flagged)`;
  }
  return 'Date Unknown';
}

export function getInitials(name) {
  if (!name) return '?';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function aggregatePlayerStats(
  statRows,
  playersMap,
  teamsMap,
  seasonsMap,
  categoriesMap,
  memberships = [],
  extraRegisteredPlayers = []
) {
  const byPlayer = new Map();

  const ensurePlayer = (playerId) => {
    if (!byPlayer.has(playerId)) {
      const p = playersMap.get(playerId) || { id: playerId, full_name: 'Unknown Player' };
      const cat = categoriesMap.get(p.category_id);
      byPlayer.set(playerId, {
        playerId,
        name: p.full_name,
        avatarUrl: p.avatar_url,
        categoryId: p.category_id,
        categoryName: cat?.name || 'Unknown',
        sourceOrigin: p.source_origin,
        matchIds: new Set(),
        seasonIds: new Set(),
        teamIds: new Set(),
        // Batting
        innings: 0,
        notOuts: 0,
        dismissals: 0,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        highestScore: null,
        highestScoreNotOut: false,
        fifties: 0,
        hundreds: 0,
        thirties: 0,
        ducks: 0,
        // Bowling
        bowlingInnings: 0,
        ballsBowled: 0,
        runsConceded: 0,
        wickets: 0,
        maidens: 0,
        extras: 0,
        bestWickets: -1,
        bestRunsConceded: 9999,
        // Fielding
        catches: 0,
        runOuts: 0,
        stumpings: 0,
        // Traceability
        flaggedCount: 0,
      });
    }
    return byPlayer.get(playerId);
  };

  for (const row of statRows) {
    const acc = ensurePlayer(row.player_id);
    if (row.match_id) acc.matchIds.add(row.match_id);
    if (row.season_id) acc.seasonIds.add(row.season_id);
    if (row.team_id) acc.teamIds.add(row.team_id);
    if (row.has_flag) acc.flaggedCount += 1;

    // Batting
    if (row.did_bat) {
      acc.innings += 1;
      if (row.dismissed === false) acc.notOuts += 1;
      if (row.dismissed === true) acc.dismissals += 1;

      const r = row.runs ?? 0;
      const bf = row.balls_faced ?? 0;
      acc.runs += r;
      acc.ballsFaced += bf;
      acc.fours += row.fours ?? 0;
      acc.sixes += row.sixes ?? 0;

      if (row.runs !== null) {
        if (acc.highestScore === null || r > acc.highestScore || (r === acc.highestScore && row.dismissed === false && !acc.highestScoreNotOut)) {
          acc.highestScore = r;
          acc.highestScoreNotOut = row.dismissed === false;
        }
        if (r >= 100) acc.hundreds += 1;
        else if (r >= 50) acc.fifties += 1;
        else if (r >= 30) acc.thirties += 1;
        if (r === 0 && row.dismissed === true) acc.ducks += 1;
      }
    }

    // Bowling
    if (row.did_bowl) {
      acc.bowlingInnings += 1;
      acc.ballsBowled += row.balls_bowled ?? 0;
      acc.runsConceded += row.runs_conceded ?? 0;
      const w = row.wickets ?? 0;
      const rc = row.runs_conceded ?? 0;
      acc.wickets += w;
      acc.maidens += row.maidens ?? 0;
      acc.extras += row.extras ?? 0;

      if (w > acc.bestWickets || (w === acc.bestWickets && rc < acc.bestRunsConceded)) {
        acc.bestWickets = w;
        acc.bestRunsConceded = rc;
      }
    }

    // Fielding
    acc.catches += row.catches ?? 0;
    acc.runOuts += row.run_outs ?? 0;
    acc.stumpings += row.stumpings ?? 0;
  }

  // Include season-squad / team membership players even before they have match stat rows
  for (const m of memberships) {
    if (!m.player_id) continue;
    const acc = ensurePlayer(m.player_id);
    if (m.team_id) acc.teamIds.add(m.team_id);
    if (m.season_id) acc.seasonIds.add(m.season_id);
  }

  // Include standalone registered players (e.g. newly added players not yet assigned or played)
  for (const p of extraRegisteredPlayers) {
    if (p?.id) ensurePlayer(p.id);
  }

  const results = [];
  for (const acc of byPlayer.values()) {
    const matches = acc.matchIds.size;
    const battingAvg = acc.dismissals > 0 ? acc.runs / acc.dismissals : null;
    const strikeRate = acc.ballsFaced > 0 ? (acc.runs / acc.ballsFaced) * 100 : null;
    const bowlingAvg = acc.wickets > 0 ? acc.runsConceded / acc.wickets : null;
    const economy = acc.ballsBowled > 0 ? acc.runsConceded / (acc.ballsBowled / 6) : null;
    const bowlingSR = acc.wickets > 0 && acc.ballsBowled > 0 ? acc.ballsBowled / acc.wickets : null;

    const teams = [...acc.teamIds].map((id) => teamsMap.get(id)).filter(Boolean);
    const seasons = [...acc.seasonIds].map((id) => seasonsMap.get(id)).filter(Boolean);

    results.push({
      ...acc,
      matches,
      teams,
      seasons,
      highestScoreDisplay:
        acc.highestScore === null ? '—' : `${acc.highestScore}${acc.highestScoreNotOut ? '*' : ''}`,
      battingAvg,
      strikeRate,
      oversDisplay: ballsToOversDisplay(acc.ballsBowled),
      oversNumeric: acc.ballsBowled / 6,
      bowlingAvg,
      economy,
      bowlingSR,
      bestBowlingDisplay: acc.bestWickets >= 0 ? `${acc.bestWickets}/${acc.bestRunsConceded}` : '—',
      totalFielding: acc.catches + acc.runOuts + acc.stumpings,
      boundaryRuns: acc.fours * 4 + acc.sixes * 6,
      totalBoundaries: acc.fours + acc.sixes,
    });
  }

  return results;
}

/**
 * Temporarily pin live players (or live match rows) to the top of a sorted list
 * while preserving every row's original rank (`originalRank = idx + 1`) in the `#` column.
 */
export function pinLiveRowsFirst(sortedRows, isLiveFn) {
  const withRank = sortedRows.map((row, idx) => ({
    ...row,
    originalRank: idx + 1,
    isLivePinned: Boolean(isLiveFn(row)),
  }));

  const liveRows = [];
  const otherRows = [];
  for (const row of withRank) {
    if (row.isLivePinned) liveRows.push(row);
    else otherRows.push(row);
  }
  return liveRows.length > 0 ? [...liveRows, ...otherRows] : withRank;
}

export function computeSummaryKPIs(
  statRows,
  matchesList,
  playersList,
  membershipsList = [],
  includeRegisteredPlayers = false
) {
  const activePlayerIds = new Set();
  const activeSeasonIds = new Set();
  const activeMatchIds = new Set();

  let totalRuns = 0;
  let totalWickets = 0;
  let totalFours = 0;
  let totalSixes = 0;
  let totalBallsBowled = 0;
  let totalCatches = 0;
  let totalRunOuts = 0;
  let totalStumpings = 0;
  let totalMaidens = 0;
  let totalExtras = 0;
  let highestIndividual = null;

  for (const r of statRows) {
    if (r.player_id) activePlayerIds.add(r.player_id);
    if (r.season_id) activeSeasonIds.add(r.season_id);
    if (r.match_id) activeMatchIds.add(r.match_id);

    if (r.runs !== null) {
      totalRuns += r.runs;
      if (
        !highestIndividual ||
        r.runs > highestIndividual.runs ||
        (r.runs === highestIndividual.runs && r.dismissed === false && highestIndividual.dismissed !== false)
      ) {
        highestIndividual = {
          runs: r.runs,
          dismissed: r.dismissed,
          playerId: r.player_id,
          matchId: r.match_id,
        };
      }
    }
    totalWickets += r.wickets ?? 0;
    totalFours += r.fours ?? 0;
    totalSixes += r.sixes ?? 0;
    totalBallsBowled += r.balls_bowled ?? 0;
    totalCatches += r.catches ?? 0;
    totalRunOuts += r.run_outs ?? 0;
    totalStumpings += r.stumpings ?? 0;
    totalMaidens += r.maidens ?? 0;
    totalExtras += r.extras ?? 0;
  }

  for (const m of membershipsList) {
    if (m.player_id) activePlayerIds.add(m.player_id);
    if (m.season_id) activeSeasonIds.add(m.season_id);
  }

  if (includeRegisteredPlayers) {
    for (const p of playersList) {
      if (p?.id) activePlayerIds.add(p.id);
    }
  }

  return {
    totalPlayers: activePlayerIds.size,
    totalMatches: activeMatchIds.size || matchesList.length,
    totalSeasons: activeSeasonIds.size,
    totalRuns,
    totalWickets,
    totalFours,
    totalSixes,
    totalBoundaries: totalFours + totalSixes,
    totalOversDisplay: ballsToOversDisplay(totalBallsBowled),
    totalBallsBowled,
    totalCatches,
    totalRunOuts,
    totalStumpings,
    totalMaidens,
    totalExtras,
    highestIndividual,
  };
}

export function formatMvpPoints(val) {
  const num = Math.round((Number(val) || 0) * 10) / 10;
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

export function getEconomyMvpPoints(runsConceded, ballsBowled) {
  if (!ballsBowled || ballsBowled <= 0) {
    return { points: 0, econ: null, label: null };
  }
  const overs = ballsBowled / 6;
  const econ = runsConceded / overs;
  if (econ < 6) return { points: 20, econ, label: `< 6 RPO (${econ.toFixed(2)})` };
  if (econ === 6) return { points: 15, econ, label: `6.00 RPO (1–6 tier)` };
  if (econ <= 8) return { points: 10, econ, label: `1–8 RPO (${econ.toFixed(2)})` };
  if (econ <= 10) return { points: 5, econ, label: `1–10 RPO (${econ.toFixed(2)})` };
  if (econ <= 15) return { points: -5, econ, label: `10–15 RPO (${econ.toFixed(2)})` };
  if (econ <= 20) return { points: -10, econ, label: `15–20 RPO (${econ.toFixed(2)})` };
  return { points: -15, econ, label: `20+ RPO (${econ.toFixed(2)})` };
}

/**
 * Compute per-match SKM MVP points and exact calculation breakdown.
 * Supports both snake_case DB rows (player_match_stats) and camelCase objects.
 */
export function calculateMatchMvp(row) {
  const runs = Number(row?.runs ?? 0);
  const wickets = Number(row?.wickets ?? 0);
  const maidens = Number(row?.maidens ?? 0);
  const ballsBowled = Number(row?.balls_bowled ?? row?.ballsBowled ?? 0);
  const runsConceded = Number(row?.runs_conceded ?? row?.runsConceded ?? 0);
  const catches = Number(row?.catches ?? 0);
  const stumpings = Number(row?.stumpings ?? 0);
  const runOuts = Number(row?.run_outs ?? row?.runOuts ?? 0);

  const runPts = Math.round((runs / 2.5) * 10) / 10;
  const milestonePts = runs >= 100 ? 50 : runs >= 50 ? 30 : 0;
  const wicketPts = wickets * 30;
  const maidenPts = maidens * 40;
  const catchPts = catches * 20;
  const stumpingPts = stumpings * 20;
  const runOutPts = runOuts * 30;
  const econInfo = getEconomyMvpPoints(runsConceded, ballsBowled);
  const econPts = econInfo.points;

  const breakdown = [];
  if (runs > 0) breakdown.push({ key: 'runs', label: `Runs (${runs} ÷ 2.5)`, pts: runPts });
  if (milestonePts > 0) {
    breakdown.push({
      key: 'milestone',
      label: runs >= 100 ? '100+ Score Bonus' : '50+ Score Bonus',
      pts: milestonePts,
    });
  }
  if (wickets > 0) breakdown.push({ key: 'wickets', label: `Wickets (${wickets} × 30)`, pts: wicketPts });
  if (maidens > 0) breakdown.push({ key: 'maidens', label: `Maidens (${maidens} × 40)`, pts: maidenPts });
  if (ballsBowled > 0) breakdown.push({ key: 'economy', label: `Economy ${econInfo.label}`, pts: econPts });
  if (catches > 0) breakdown.push({ key: 'catches', label: `Catches (${catches} × 20)`, pts: catchPts });
  if (stumpings > 0) breakdown.push({ key: 'stumpings', label: `Stumpings (${stumpings} × 20)`, pts: stumpingPts });
  if (runOuts > 0) breakdown.push({ key: 'runOuts', label: `Run-outs (${runOuts} × 30)`, pts: runOutPts });

  const total = Math.round(
    (runPts + milestonePts + wicketPts + maidenPts + econPts + catchPts + stumpingPts + runOutPts) * 10
  ) / 10;

  return {
    total,
    breakdown,
    components: {
      runPts,
      milestonePts,
      wicketPts,
      maidenPts,
      econPts,
      catchPts,
      stumpingPts,
      runOutPts,
    },
  };
}

/**
 * Aggregate per-match MVP objects across matches (used for Career & Season totals).
 */
export function summarizeMvpBreakdowns(matchMvpResults) {
  const sums = {
    runPts: 0,
    milestonePts: 0,
    wicketPts: 0,
    maidenPts: 0,
    econPts: 0,
    catchPts: 0,
    stumpingPts: 0,
    runOutPts: 0,
  };
  let total = 0;

  for (const res of matchMvpResults) {
    total += res.total;
    for (const k of Object.keys(sums)) {
      sums[k] += res.components[k] || 0;
    }
  }

  const round1 = (v) => Math.round(v * 10) / 10;
  const breakdown = [];
  if (sums.runPts !== 0) breakdown.push({ key: 'runs', label: 'Batting Runs (÷ 2.5)', pts: round1(sums.runPts) });
  if (sums.milestonePts !== 0) breakdown.push({ key: 'milestone', label: '50+ / 100+ Bonuses', pts: round1(sums.milestonePts) });
  if (sums.wicketPts !== 0) breakdown.push({ key: 'wickets', label: 'Wickets (× 30)', pts: round1(sums.wicketPts) });
  if (sums.maidenPts !== 0) breakdown.push({ key: 'maidens', label: 'Maidens (× 40)', pts: round1(sums.maidenPts) });
  if (sums.econPts !== 0) breakdown.push({ key: 'economy', label: 'Economy Bonuses / Penalties', pts: round1(sums.econPts) });
  if (sums.catchPts !== 0) breakdown.push({ key: 'catches', label: 'Catches (× 20)', pts: round1(sums.catchPts) });
  if (sums.stumpingPts !== 0) breakdown.push({ key: 'stumpings', label: 'Stumpings (× 20)', pts: round1(sums.stumpingPts) });
  if (sums.runOutPts !== 0) breakdown.push({ key: 'runOuts', label: 'Run-outs (× 30)', pts: round1(sums.runOutPts) });

  return {
    total: round1(total),
    breakdown,
  };
}


