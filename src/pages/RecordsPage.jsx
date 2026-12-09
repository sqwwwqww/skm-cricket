import React, { useMemo } from 'react';
import { Medal, Trophy, Flame } from 'lucide-react';
import { useCricketData } from '../context/DataContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import { formatDecimal } from '../lib/cricketStats';
import { FilterBar } from '../components/ui/FilterBar';
import {
  PlayerLink,
  TeamBadge,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

function RecordCard({ rec, isCareer = false }) {
  return (
    <div className="analytics-card p-5 sm:p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-accent-text">
            {rec.title}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {rec.tieCount > 1 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface-muted border border-line text-ink-muted tabular-nums">
                Tied ({rec.tieCount})
              </span>
            )}
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                isCareer
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'bg-accent/15 text-accent-text'
              }`}
            >
              {isCareer ? <Trophy className="w-4 h-4" /> : <Medal className="w-4 h-4" />}
            </span>
          </div>
        </div>
        <div className="mt-2.5 text-2xl sm:text-3xl font-display font-extrabold text-ink tabular-nums">
          {rec.value}
        </div>
      </div>

      <div className="mt-4 pt-3.5 border-t border-line flex items-center justify-between gap-2 flex-wrap">
        {rec.player && (
          <PlayerLink
            playerId={rec.player.id}
            name={rec.player.full_name}
            avatarUrl={rec.player.avatar_url}
            subtitle={rec.context}
          />
        )}
        {rec.team && <TeamBadge team={rec.team} size="xs" />}
      </div>
    </div>
  );
}

export function RecordsPage() {
  const { loading, error, reload } = useCricketData();
  const { aggregatedPlayers, filteredStats, maps } = useFilteredCricketData();

  const { careerRecords, inningsRecords } = useMemo(() => {
    if (filteredStats.length === 0) return { careerRecords: [], inningsRecords: [] };
    const career = [];
    const innings = [];

    const playerAggById = new Map(aggregatedPlayers.map((p) => [p.playerId, p]));

    // --- Single-Innings & Match Records (4 cards -> clean 2x2 grid) ---
    const battingInns = filteredStats.filter((s) => s.runs !== null);
    const bestInn = [...battingInns].sort(
      (a, b) => b.runs - a.runs || (a.balls_faced ?? 999) - (b.balls_faced ?? 999)
    )[0];
    if (bestInn) {
      const p = maps.playersMap.get(bestInn.player_id);
      const s = maps.seasonsMap.get(bestInn.season_id);
      const tieCount = battingInns.filter((r) => r.runs === bestInn.runs).length;
      const team = maps.teamsMap.get(bestInn.team_id) || playerAggById.get(bestInn.player_id)?.teams?.[0];
      innings.push({
        title: 'Highest Individual Score',
        value: `${bestInn.runs}${bestInn.dismissed === false ? '*' : ''} (${bestInn.balls_faced ?? '?'} balls)`,
        player: p,
        team,
        tieCount,
        context: `${s?.display_name || ''} • ${bestInn.fours ?? 0} fours, ${bestInn.sixes ?? 0} sixes`,
      });
    }

    const bowlingSpells = filteredStats.filter((s) => (s.wickets ?? 0) > 0);
    const bestSpell = [...bowlingSpells].sort(
      (a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || (a.runs_conceded ?? 999) - (b.runs_conceded ?? 999)
    )[0];
    if (bestSpell) {
      const p = maps.playersMap.get(bestSpell.player_id);
      const s = maps.seasonsMap.get(bestSpell.season_id);
      const tieCount = bowlingSpells.filter(
        (r) => r.wickets === bestSpell.wickets && (r.runs_conceded ?? 0) === (bestSpell.runs_conceded ?? 0)
      ).length;
      const team = maps.teamsMap.get(bestSpell.team_id) || playerAggById.get(bestSpell.player_id)?.teams?.[0];
      innings.push({
        title: 'Best Bowling Figures (Innings)',
        value: `${bestSpell.wickets}/${bestSpell.runs_conceded ?? 0}`,
        player: p,
        team,
        tieCount,
        context: `${s?.display_name || ''} • ${bestSpell.overs_bowled_raw || '?'} overs`,
      });
    }

    const sixesInns = filteredStats.filter((s) => (s.sixes ?? 0) > 0);
    const mostSixesInn = [...sixesInns].sort(
      (a, b) => (b.sixes ?? 0) - (a.sixes ?? 0) || (b.runs ?? 0) - (a.runs ?? 0)
    )[0];
    if (mostSixesInn) {
      const tieCount = sixesInns.filter((r) => r.sixes === mostSixesInn.sixes).length;
      const team = maps.teamsMap.get(mostSixesInn.team_id) || playerAggById.get(mostSixesInn.player_id)?.teams?.[0];
      innings.push({
        title: 'Most Sixes in an Innings',
        value: `${mostSixesInn.sixes} sixes`,
        player: maps.playersMap.get(mostSixesInn.player_id),
        team,
        tieCount,
        context: `Scored ${mostSixesInn.runs ?? 0} in ${maps.seasonsMap.get(mostSixesInn.season_id)?.display_name || ''}`,
      });
    }

    const foursInns = filteredStats.filter((s) => (s.fours ?? 0) > 0);
    const mostFoursInn = [...foursInns].sort(
      (a, b) => (b.fours ?? 0) - (a.fours ?? 0) || (b.runs ?? 0) - (a.runs ?? 0)
    )[0];
    if (mostFoursInn) {
      const tieCount = foursInns.filter((r) => r.fours === mostFoursInn.fours).length;
      const team = maps.teamsMap.get(mostFoursInn.team_id) || playerAggById.get(mostFoursInn.player_id)?.teams?.[0];
      innings.push({
        title: 'Most Fours in an Innings',
        value: `${mostFoursInn.fours} fours`,
        player: maps.playersMap.get(mostFoursInn.player_id),
        team,
        tieCount,
        context: `Scored ${mostFoursInn.runs ?? 0} in ${maps.seasonsMap.get(mostFoursInn.season_id)?.display_name || ''}`,
      });
    }

    // --- Career Milestones (6 cards -> clean 3x2 / 2x3 grid) ---
    const topRuns = [...aggregatedPlayers].sort((a, b) => b.runs - a.runs)[0];
    if (topRuns && topRuns.runs > 0) {
      const tieCount = aggregatedPlayers.filter((p) => p.runs === topRuns.runs).length;
      career.push({
        title: 'Most Aggregate Runs',
        value: `${topRuns.runs.toLocaleString('en-IN')} runs`,
        player: maps.playersMap.get(topRuns.playerId),
        team: topRuns.teams?.[0],
        tieCount,
        context: `${topRuns.innings} innings • Avg ${formatDecimal(topRuns.battingAvg)} • SR ${formatDecimal(topRuns.strikeRate, 1)}`,
      });
    }

    const topWkts = [...aggregatedPlayers].sort((a, b) => b.wickets - a.wickets)[0];
    if (topWkts && topWkts.wickets > 0) {
      const tieCount = aggregatedPlayers.filter((p) => p.wickets === topWkts.wickets).length;
      career.push({
        title: 'Most Aggregate Wickets',
        value: `${topWkts.wickets} wickets`,
        player: maps.playersMap.get(topWkts.playerId),
        team: topWkts.teams?.[0],
        tieCount,
        context: `${topWkts.oversDisplay} overs • Econ ${formatDecimal(topWkts.economy)}`,
      });
    }

    const qualAvg = aggregatedPlayers.filter((p) => p.innings >= 5 && p.battingAvg !== null);
    const bestAvg = [...qualAvg].sort((a, b) => b.battingAvg - a.battingAvg)[0];
    if (bestAvg) {
      const tieCount = qualAvg.filter((p) => Math.abs(p.battingAvg - bestAvg.battingAvg) < 0.005).length;
      career.push({
        title: 'Highest Batting Average (Min 5 Inn)',
        value: formatDecimal(bestAvg.battingAvg),
        player: maps.playersMap.get(bestAvg.playerId),
        team: bestAvg.teams?.[0],
        tieCount,
        context: `${bestAvg.runs} runs in ${bestAvg.innings} innings (${bestAvg.notOuts} NO)`,
      });
    }

    const qualSR = aggregatedPlayers.filter((p) => p.innings >= 5 && p.strikeRate !== null);
    const bestSR = [...qualSR].sort((a, b) => b.strikeRate - a.strikeRate)[0];
    if (bestSR) {
      const tieCount = qualSR.filter((p) => Math.abs(p.strikeRate - bestSR.strikeRate) < 0.05).length;
      career.push({
        title: 'Highest Strike Rate (Min 5 Inn)',
        value: formatDecimal(bestSR.strikeRate, 1),
        player: maps.playersMap.get(bestSR.playerId),
        team: bestSR.teams?.[0],
        tieCount,
        context: `${bestSR.runs} runs off ${bestSR.ballsFaced} balls`,
      });
    }

    const qualEcon = aggregatedPlayers.filter((p) => p.oversNumeric >= 5 && p.economy !== null);
    const bestEcon = [...qualEcon].sort((a, b) => a.economy - b.economy)[0];
    if (bestEcon) {
      const tieCount = qualEcon.filter((p) => Math.abs(p.economy - bestEcon.economy) < 0.005).length;
      career.push({
        title: 'Best Economy Rate (Min 5 Overs)',
        value: formatDecimal(bestEcon.economy),
        player: maps.playersMap.get(bestEcon.playerId),
        team: bestEcon.teams?.[0],
        tieCount,
        context: `${bestEcon.runsConceded} runs in ${bestEcon.oversDisplay} overs`,
      });
    }

    const topCatches = [...aggregatedPlayers].sort((a, b) => b.catches - a.catches)[0];
    if (topCatches && topCatches.catches > 0) {
      const tieCount = aggregatedPlayers.filter((p) => p.catches === topCatches.catches).length;
      career.push({
        title: 'Most Catches',
        value: `${topCatches.catches} catches`,
        player: maps.playersMap.get(topCatches.playerId),
        team: topCatches.teams?.[0],
        tieCount,
        context: `Across ${topCatches.matches} matches`,
      });
    }

    return { careerRecords: career, inningsRecords: innings };
  }, [filteredStats, aggregatedPlayers, maps]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
          Hall of Fame
        </div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
          Society Cricket Records
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          All-time and filter-scoped milestone records dynamically calculated from verified Supabase match statistics.
        </p>
      </div>

      <FilterBar showPlayer={false} showMatch={false} />

      {careerRecords.length === 0 && inningsRecords.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="space-y-8">
          {careerRecords.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                <h2 className="text-base sm:text-lg font-display font-bold text-ink">
                  Career Milestones
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {careerRecords.map((rec) => (
                  <RecordCard key={rec.title} rec={rec} isCareer />
                ))}
              </div>
            </section>
          )}

          {inningsRecords.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-accent-text" />
                <h2 className="text-base sm:text-lg font-display font-bold text-ink">
                  Single-Innings &amp; Match Records
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {inningsRecords.map((rec) => (
                  <RecordCard key={rec.title} rec={rec} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
