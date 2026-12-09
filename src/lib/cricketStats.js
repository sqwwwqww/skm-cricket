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

