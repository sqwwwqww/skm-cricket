import React, { useMemo, useState } from 'react';
import { Award, Flame, Target, Shield, Zap, Gauge, Crown, ChevronDown, ChevronUp } from 'lucide-react';
import { useCricketData } from '../context/DataContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import { formatDecimal } from '../lib/cricketStats';
import { FilterBar } from '../components/ui/FilterBar';
import {
  PlayerLink,
  PlayerAvatar,
  TeamBadge,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

function LeaderCard({ title, subtitle, icon: Icon, accent, rows, valueKey, secondaryFn }) {
  const [expanded, setExpanded] = useState(false);
  const visibleLimit = expanded ? 15 : 8;
  const visibleRows = rows.slice(0, visibleLimit);
  const leader = visibleRows[0] || null;
  const runnersUp = visibleRows.slice(1);
  const canExpand = rows.length > 8;

  return (
    <div className="analytics-card overflow-hidden flex flex-col">
      <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${accent}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-display font-bold text-ink truncate">{title}</h3>
            <p className="text-xs text-ink-muted truncate">{subtitle}</p>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="p-6 text-center text-sm text-ink-muted flex-1 flex items-center justify-center">
          No qualifying records
        </div>
      ) : (
        <>
          {/* #1 Spotlight Header */}
          {leader && (
            <div className="px-4 py-4 bg-accent/10 border-b border-accent/25 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative shrink-0">
                  <PlayerAvatar name={leader.name} avatarUrl={leader.avatarUrl} size="md" />
                  <span
                    className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm ring-2 ring-surface"
                    title="#1 Leader"
                  >
                    <Crown className="w-3 h-3" />
                  </span>
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                      #1 Leader
                    </span>
                    {leader.teams?.[0] && <TeamBadge team={leader.teams[0]} size="xs" />}
                  </div>
                  <PlayerLink
                    playerId={leader.playerId}
                    name={leader.name}
                    avatarUrl={leader.avatarUrl}
                    showAvatar={false}
                  />
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-lg font-display font-extrabold text-accent-text tabular-nums leading-tight">
                  {typeof valueKey === 'function' ? valueKey(leader) : leader[valueKey]}
                </div>
                {secondaryFn && (
                  <div className="text-xs text-ink-muted tabular-nums mt-0.5">{secondaryFn(leader)}</div>
                )}
              </div>
            </div>
          )}

          {/* Ranks #2+ */}
          <div className="divide-y divide-line flex-1">
            {runnersUp.map((p, idx) => {
              const rank = idx + 2;
              return (
                <div
                  key={p.playerId}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-surface-hover transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                        rank === 2
                          ? 'bg-surface-muted text-ink border border-line-strong'
                          : rank === 3
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'text-ink-muted'
                      }`}
                    >
                      {rank}
                    </span>
                    <div className="min-w-0">
                      <PlayerLink
                        playerId={p.playerId}
                        name={p.name}
                        avatarUrl={p.avatarUrl}
                        subtitle={p.teams?.[0]?.name || p.categoryName}
                      />
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-display font-bold text-ink tabular-nums">
                      {typeof valueKey === 'function' ? valueKey(p) : p[valueKey]}
                    </div>
                    {secondaryFn && (
                      <div className="text-xs text-ink-muted tabular-nums">{secondaryFn(p)}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {canExpand && (
            <div className="px-4 py-2.5 border-t border-line bg-surface-muted/60">
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="w-full py-1.5 rounded-lg text-xs font-semibold text-accent-text hover:bg-surface-hover transition-colors inline-flex items-center justify-center gap-1.5"
              >
                {expanded ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    Show Top 8
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    Show Top 15 ({Math.min(15, rows.length)})
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function LeaderboardsPage() {
  const { loading, error, reload } = useCricketData();
  const { aggregatedPlayers } = useFilteredCricketData();

  const boards = useMemo(() => {
    const withImpact = aggregatedPlayers.map((p) => ({
      ...p,
      mvpPoints: p.runs + p.wickets * 20 + p.catches * 8 + p.runOuts * 10 + p.stumpings * 10,
    }));

    return {
      runs: [...withImpact].filter((p) => p.runs > 0).sort((a, b) => b.runs - a.runs).slice(0, 15),
      wickets: [...withImpact].filter((p) => p.wickets > 0).sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99)).slice(0, 15),
      mvp: [...withImpact].filter((p) => p.mvpPoints > 0).sort((a, b) => b.mvpPoints - a.mvpPoints).slice(0, 15),
      sixes: [...withImpact].filter((p) => p.sixes > 0).sort((a, b) => b.sixes - a.sixes || b.fours - a.fours).slice(0, 15),
      fielding: [...withImpact].filter((p) => p.totalFielding > 0).sort((a, b) => b.totalFielding - a.totalFielding).slice(0, 15),
      economy: [...withImpact].filter((p) => p.oversNumeric >= 3 && p.economy !== null).sort((a, b) => a.economy - b.economy).slice(0, 15),
    };
  }, [aggregatedPlayers]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
          Tournament Honours
        </div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
          Leaderboards &amp; MVP Standings
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Side-by-side category leaders across batting, bowling, fielding, and all-round MVP points.
        </p>
      </div>

      <FilterBar showPlayer={false} />

      {aggregatedPlayers.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          <LeaderCard
            title="Orange Cap — Most Runs"
            subtitle="Leading aggregate run scorers"
            icon={Flame}
            accent="bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400"
            rows={boards.runs}
            valueKey={(p) => `${p.runs} runs`}
            secondaryFn={(p) => `${p.innings} inn • SR ${formatDecimal(p.strikeRate, 1)}`}
          />
          <LeaderCard
            title="Purple Cap — Most Wickets"
            subtitle="Leading wicket takers"
            icon={Target}
            accent="bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400"
            rows={boards.wickets}
            valueKey={(p) => `${p.wickets} wkts`}
            secondaryFn={(p) => `${p.oversDisplay} ov • Econ ${formatDecimal(p.economy)}`}
          />
          <LeaderCard
            title="All-Round MVP Index"
            subtitle="1 pt/Run • 20/Wkt • 8/Catch • 10/Run-out or Stumping"
            icon={Award}
            accent="bg-accent/15 text-accent-text"
            rows={boards.mvp}
            valueKey={(p) => `${p.mvpPoints} pts`}
            secondaryFn={(p) => `${p.runs} runs • ${p.wickets} wkts • ${p.totalFielding} fielding`}
          />
          <LeaderCard
            title="Maximums (Sixes)"
            subtitle="Biggest boundary hitters"
            icon={Zap}
            accent="bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400"
            rows={boards.sixes}
            valueKey={(p) => `${p.sixes} sixes`}
            secondaryFn={(p) => `${p.fours} fours • ${p.runs} runs`}
          />
          <LeaderCard
            title="Most Economical (Min 3 Ov)"
            subtitle="Tightest bowling spells"
            icon={Gauge}
            accent="bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400"
            rows={boards.economy}
            valueKey={(p) => `${formatDecimal(p.economy)} econ`}
            secondaryFn={(p) => `${p.oversDisplay} overs • ${p.wickets} wkts`}
          />
          <LeaderCard
            title="Safe Hands — Fielding"
            subtitle="Catches + Run-outs + Stumpings"
            icon={Shield}
            accent="bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400"
            rows={boards.fielding}
            valueKey={(p) => `${p.totalFielding} dismissals`}
            secondaryFn={(p) => `${p.catches} catches • ${p.runOuts} RO • ${p.stumpings} St`}
          />
        </div>
      )}
    </div>
  );
}
