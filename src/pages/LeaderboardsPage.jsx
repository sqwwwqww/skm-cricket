import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Flame,
  Target,
  Shield,
  Zap,
  Gauge,
  Crown,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  X,
  ArrowLeft,
} from 'lucide-react';
import { useCricketData } from '../context/DataContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import {
  formatDecimal,
  formatDateDisplay,
  ballsToOversDisplay,
  calculateMatchMvp,
  summarizeMvpBreakdowns,
  formatMvpPoints,
} from '../lib/cricketStats';
import { compareSeasonsNewestFirst } from '../lib/seasonUtils';
import { FilterBar } from '../components/ui/FilterBar';
import { ModalPortal } from '../components/ui/ModalPortal';
import {
  PlayerLink,
  PlayerAvatar,
  TeamBadge,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

function MvpPointsBadge({ points, breakdown = [], size = 'sm' }) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState(null);
  const triggerRef = useRef(null);

  const isOpen = (hovered || pinned) && breakdown.length > 0;

  const updateCoords = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estimatedHeight = 60 + breakdown.length * 24;
    const openAbove = rect.bottom + estimatedHeight + 12 > window.innerHeight && rect.top > estimatedHeight;
    setCoords({
      top: openAbove ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openAbove,
    });
  };

  return (
    <div
      ref={triggerRef}
      className="relative inline-block"
      onMouseEnter={() => {
        updateCoords();
        setHovered(true);
      }}
      onMouseLeave={() => {
        setHovered(false);
        setPinned(false);
      }}
      onClick={(e) => {
        e.stopPropagation();
        updateCoords();
        setPinned((v) => !v);
      }}
    >
      <span
        className={`inline-flex items-center gap-1 rounded-lg font-display font-extrabold tabular-nums cursor-pointer border border-accent/30 bg-accent/15 text-accent-text ${
          size === 'lg' ? 'px-3 py-1 text-base' : 'px-2 py-0.5 text-xs sm:text-sm'
        }`}
      >
        {formatMvpPoints(points)} pts
      </span>

      {isOpen &&
        coords &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              right: `${coords.right}px`,
              transform: coords.openAbove ? 'translateY(-100%)' : 'none',
            }}
            className="w-64 rounded-xl bg-surface border border-line-strong shadow-2xl p-3 z-[9999] text-left pointer-events-none"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-accent-text pb-1.5 mb-1.5 border-b border-line flex items-center justify-between">
              <span>MVP Calculation</span>
              <span className="tabular-nums">{formatMvpPoints(points)} pts</span>
            </div>
            <div className="space-y-1 text-xs">
              {breakdown.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-2">
                  <span className="text-ink-muted truncate">{item.label}</span>
                  <span
                    className={`font-bold tabular-nums shrink-0 ${
                      item.pts < 0 ? 'text-rose-500' : 'text-ink'
                    }`}
                  >
                    {item.pts > 0 ? `+${formatMvpPoints(item.pts)}` : formatMvpPoints(item.pts)}
                  </span>
                </div>
              ))}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

function LeaderCard({
  title,
  subtitle,
  icon: Icon,
  accent,
  rows,
  valueKey,
  renderValue,
  secondaryFn,
  onRowDrillDown,
  headerControls,
}) {
  const [expanded, setExpanded] = useState(false);
  const visibleLimit = expanded ? 15 : 8;
  const visibleRows = rows.slice(0, visibleLimit);
  const leader = visibleRows[0] || null;
  const runnersUp = visibleRows.slice(1);
  const canExpand = rows.length > 8;

  return (
    <div className="analytics-card overflow-visible flex flex-col">
      <div className="px-5 py-4 border-b border-line flex flex-col gap-2.5 rounded-t-xl">
        <div className="flex items-center justify-between gap-2">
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
        {headerControls && (
          <div className="flex items-center justify-end gap-2 flex-wrap pt-0.5">
            {headerControls}
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="p-6 text-center text-sm text-ink-muted flex-1 flex items-center justify-center">
          No qualifying records
        </div>
      ) : (
        <>
          {/* #1 Spotlight Header */}
          {leader && (
            <div
              onClick={onRowDrillDown ? () => onRowDrillDown(leader) : undefined}
              className={`px-4 py-4 bg-accent/10 border-b border-accent/25 flex items-center justify-between gap-3 ${
                onRowDrillDown ? 'cursor-pointer hover:bg-accent/15 transition-colors' : ''
              }`}
            >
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
                  <div onClick={(e) => e.stopPropagation()}>
                    <PlayerLink
                      playerId={leader.playerId}
                      name={leader.name}
                      avatarUrl={leader.avatarUrl}
                      showAvatar={false}
                    />
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-lg font-display font-extrabold text-accent-text tabular-nums leading-tight">
                  {renderValue
                    ? renderValue(leader, true)
                    : typeof valueKey === 'function'
                    ? valueKey(leader)
                    : leader[valueKey]}
                </div>
                {secondaryFn && (
                  <div className="text-xs text-ink-muted tabular-nums mt-0.5">{secondaryFn(leader)}</div>
                )}
                {onRowDrillDown && (
                  <div className="text-[11px] font-semibold text-accent-text mt-1 inline-flex items-center gap-0.5">
                    Seasons <ChevronRight className="w-3 h-3" />
                  </div>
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
                  onClick={onRowDrillDown ? () => onRowDrillDown(p) : undefined}
                  className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-surface-hover transition-colors ${
                    onRowDrillDown ? 'cursor-pointer' : ''
                  }`}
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
                    <div className="min-w-0" onClick={(e) => e.stopPropagation()}>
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
                      {renderValue
                        ? renderValue(p, false)
                        : typeof valueKey === 'function'
                        ? valueKey(p)
                        : p[valueKey]}
                    </div>
                    {secondaryFn && (
                      <div className="text-xs text-ink-muted tabular-nums">{secondaryFn(p)}</div>
                    )}
                    {onRowDrillDown && (
                      <div className="text-[11px] font-semibold text-accent-text inline-flex items-center gap-0.5 mt-0.5">
                        Breakdown <ChevronRight className="w-3 h-3" />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {canExpand && (
            <div className="px-4 py-2.5 border-t border-line bg-surface-muted/60 rounded-b-xl">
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
  const { loading, error, reload, maps, categories } = useCricketData();
  const { aggregatedPlayers, filteredStats } = useFilteredCricketData();

  const [mvpCategoryFilter, setMvpCategoryFilter] = useState('all');
  const [mvpRoleFilter, setMvpRoleFilter] = useState('all'); // 'all' | 'batsman' | 'bowler'
  const [drillPlayerId, setDrillPlayerId] = useState(null);
  const [drillSeasonId, setDrillSeasonId] = useState(null);

  const mvpByPlayer = useMemo(() => {
    const map = new Map();
    const roleScopedMvp = (stat) => {
      const full = calculateMatchMvp(stat);
      if (mvpRoleFilter === 'batsman') {
        const batBreakdown = full.breakdown.filter(
          (b) => b.key === 'runs' || b.key === 'milestone'
        );
        const total = Math.round(
          ((full.components.runPts || 0) + (full.components.milestonePts || 0)) * 10
        ) / 10;
        return {
          total,
          breakdown: batBreakdown,
          components: {
            ...full.components,
            wicketPts: 0,
            maidenPts: 0,
            econPts: 0,
            catchPts: 0,
            stumpingPts: 0,
            runOutPts: 0,
          },
        };
      }
      if (mvpRoleFilter === 'bowler') {
        const bowlBreakdown = full.breakdown.filter(
          (b) => b.key === 'wickets' || b.key === 'maidens' || b.key === 'economy'
        );
        const total = Math.round(
          ((full.components.wicketPts || 0) +
            (full.components.maidenPts || 0) +
            (full.components.econPts || 0)) *
            10
        ) / 10;
        return {
          total,
          breakdown: bowlBreakdown,
          components: {
            ...full.components,
            runPts: 0,
            milestonePts: 0,
            catchPts: 0,
            stumpingPts: 0,
            runOutPts: 0,
          },
        };
      }
      return full;
    };

    for (const s of filteredStats) {
      if (!s.player_id) continue;
      if (mvpCategoryFilter !== 'all' && s.category_id !== mvpCategoryFilter) continue;
      if (mvpRoleFilter === 'batsman' && !s.did_bat && (s.runs ?? 0) === 0) continue;
      if (
        mvpRoleFilter === 'bowler' &&
        !s.did_bowl &&
        (s.balls_bowled ?? 0) === 0 &&
        (s.wickets ?? 0) === 0
      ) {
        continue;
      }

      const mvp = roleScopedMvp(s);
      if (!map.has(s.player_id)) {
        map.set(s.player_id, { matchEntries: [] });
      }
      map.get(s.player_id).matchEntries.push({ stat: s, mvp });
    }

    const result = new Map();
    for (const [pid, data] of map.entries()) {
      const career = summarizeMvpBreakdowns(data.matchEntries.map((e) => e.mvp));

      const seasonBuckets = new Map();
      for (const entry of data.matchEntries) {
        const sid = entry.stat.season_id || 'unknown';
        if (!seasonBuckets.has(sid)) {
          seasonBuckets.set(sid, []);
        }
        seasonBuckets.get(sid).push(entry);
      }

      const seasonsList = [...seasonBuckets.entries()]
        .map(([sid, entries]) => {
          const season = maps.seasonsMap.get(sid);
          const summary = summarizeMvpBreakdowns(entries.map((e) => e.mvp));
          const totals = entries.reduce(
            (acc, e) => {
              acc.runs += e.stat.runs ?? 0;
              acc.wickets += e.stat.wickets ?? 0;
              acc.maidens += e.stat.maidens ?? 0;
              acc.catches += e.stat.catches ?? 0;
              acc.stumpings += e.stat.stumpings ?? 0;
              acc.runOuts += e.stat.run_outs ?? 0;
              return acc;
            },
            { runs: 0, wickets: 0, maidens: 0, catches: 0, stumpings: 0, runOuts: 0 }
          );

          const matchesList = entries
            .map((e) => {
              const m = maps.matchesMap.get(e.stat.match_id);
              const tm = maps.teamsMap.get(e.stat.team_id);
              return {
                statId: e.stat.id,
                matchId: e.stat.match_id,
                matchTitle: m?.title || `Match ${m?.match_number || ''}`,
                matchDate: m ? formatDateDisplay(m) : '—',
                sortDate: m?.match_date || m?.raw_date || '',
                sortNum: m?.match_number || 0,
                team: tm,
                stat: e.stat,
                mvp: e.mvp,
              };
            })
            .sort((a, b) => b.sortDate.localeCompare(a.sortDate) || b.sortNum - a.sortNum);

          return {
            seasonId: sid,
            season,
            seasonName: season?.display_name || 'Season',
            matchCount: entries.length,
            totals,
            mvp: summary,
            matches: matchesList,
          };
        })
        .sort((a, b) => compareSeasonsNewestFirst(a.season || {}, b.season || {}));

      result.set(pid, {
        total: career.total,
        breakdown: career.breakdown,
        seasons: seasonsList,
      });
    }
    return result;
  }, [filteredStats, maps, mvpCategoryFilter, mvpRoleFilter]);

  const boards = useMemo(() => {
    const withImpact = aggregatedPlayers.map((p) => {
      const mvpInfo = mvpByPlayer.get(p.playerId);
      return {
        ...p,
        mvpPoints: mvpInfo?.total ?? 0,
        mvpBreakdown: mvpInfo?.breakdown ?? [],
      };
    });

    return {
      runs: [...withImpact].filter((p) => p.runs > 0).sort((a, b) => b.runs - a.runs).slice(0, 15),
      wickets: [...withImpact].filter((p) => p.wickets > 0).sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99)).slice(0, 15),
      mvp: [...withImpact]
        .filter((p) => mvpByPlayer.has(p.playerId) && p.mvpPoints !== 0)
        .sort((a, b) => b.mvpPoints - a.mvpPoints)
        .slice(0, 15),
      sixes: [...withImpact].filter((p) => p.sixes > 0).sort((a, b) => b.sixes - a.sixes || b.fours - a.fours).slice(0, 15),
      fielding: [...withImpact].filter((p) => p.totalFielding > 0).sort((a, b) => b.totalFielding - a.totalFielding).slice(0, 15),
      economy: [...withImpact].filter((p) => p.oversNumeric >= 3 && p.economy !== null).sort((a, b) => a.economy - b.economy).slice(0, 15),
    };
  }, [aggregatedPlayers, mvpByPlayer]);

  const drillPlayerObj = drillPlayerId ? maps.playersMap.get(drillPlayerId) : null;
  const drillPlayerMvp = drillPlayerId ? mvpByPlayer.get(drillPlayerId) : null;
  const drillSeasonObj =
    drillPlayerMvp && drillSeasonId
      ? drillPlayerMvp.seasons.find((s) => s.seasonId === drillSeasonId)
      : null;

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
            subtitle="2.5 Runs=1 • Wkt=30 • Mdn=40 • C/St=20 • RO=30 • Econ • Click player to drill down"
            icon={Award}
            accent="bg-accent/15 text-accent-text"
            headerControls={
              <>
                <select
                  aria-label="MVP Category Filter"
                  value={mvpCategoryFilter}
                  onChange={(e) => setMvpCategoryFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-line bg-surface-muted hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer"
                >
                  <option value="all">All Categories</option>
                  {(categories || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="MVP Role Filter"
                  value={mvpRoleFilter}
                  onChange={(e) => setMvpRoleFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-line bg-surface-muted hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer"
                >
                  <option value="all">All-Round (Total)</option>
                  <option value="batsman">Batsman</option>
                  <option value="bowler">Bowlers</option>
                </select>
              </>
            }
            rows={boards.mvp}
            renderValue={(p, isLeader) => (
              <MvpPointsBadge
                points={p.mvpPoints}
                breakdown={p.mvpBreakdown}
                size={isLeader ? 'lg' : 'sm'}
              />
            )}
            secondaryFn={(p) =>
              mvpRoleFilter === 'batsman'
                ? `${p.runs} runs • ${p.innings} inn • SR ${formatDecimal(p.strikeRate, 1)}`
                : mvpRoleFilter === 'bowler'
                ? `${p.wickets} wkts • ${p.oversDisplay} ov • Econ ${formatDecimal(p.economy)}`
                : `${p.runs} runs • ${p.wickets} wkts • ${p.totalFielding} fielding`
            }
            onRowDrillDown={(p) => {
              setDrillPlayerId(p.playerId);
              setDrillSeasonId(null);
            }}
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

      {/* 3-LEVEL MVP DRILL-DOWN MODAL (Player Total -> SKM Season-Wise -> Per-Match + Hover Math) */}
      {drillPlayerId && drillPlayerMvp && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
            onClick={() => {
              setDrillPlayerId(null);
              setDrillSeasonId(null);
            }}
          >
            <div
              className="analytics-card w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3 bg-surface-muted/50">
                <div className="flex items-center gap-3 min-w-0">
                  {drillSeasonObj ? (
                    <button
                      type="button"
                      onClick={() => setDrillSeasonId(null)}
                      className="p-2 rounded-xl bg-surface border border-line text-ink-muted hover:text-ink transition-colors shrink-0"
                      title="Back to Seasons"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  ) : null}
                  <PlayerAvatar
                    name={drillPlayerObj?.full_name || 'Player'}
                    avatarUrl={drillPlayerObj?.avatar_url}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-accent-text flex items-center gap-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setDrillSeasonId(null)}
                        className="hover:underline"
                      >
                        All Seasons
                      </button>
                      {drillSeasonObj && (
                        <>
                          <span>›</span>
                          <span>{drillSeasonObj.seasonName}</span>
                        </>
                      )}
                    </div>
                    <h2 className="text-lg font-display font-bold text-ink truncate">
                      {drillPlayerObj?.full_name || 'Player'} — MVP Breakdown
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <MvpPointsBadge
                    points={drillSeasonObj ? drillSeasonObj.mvp.total : drillPlayerMvp.total}
                    breakdown={drillSeasonObj ? drillSeasonObj.mvp.breakdown : drillPlayerMvp.breakdown}
                    size="lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setDrillPlayerId(null);
                      setDrillSeasonId(null);
                    }}
                    className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                <div className="text-xs text-ink-muted">
                  Hover or tap any <strong className="text-ink">pts</strong> pill to view exact point math.
                  {!drillSeasonObj && ' Click a season row to inspect match-by-match points.'}
                </div>

                {!drillSeasonObj ? (
                  <div className="divide-y divide-line border border-line rounded-xl overflow-visible bg-surface">
                    {drillPlayerMvp.seasons.map((s) => (
                      <div
                        key={s.seasonId}
                        onClick={() => setDrillSeasonId(s.seasonId)}
                        className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-surface-hover cursor-pointer transition-colors"
                      >
                        <div>
                          <div className="font-display font-bold text-ink flex items-center gap-2">
                            <span>{s.seasonName}</span>
                            <span className="text-xs font-medium text-ink-muted">
                              ({s.matchCount} match{s.matchCount !== 1 ? 'es' : ''})
                            </span>
                          </div>
                          <div className="text-xs text-ink-muted tabular-nums mt-0.5">
                            {s.totals.runs} runs • {s.totals.wickets} wkts • {s.totals.maidens} mdn •{' '}
                            {s.totals.catches + s.totals.stumpings + s.totals.runOuts} fielding
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <MvpPointsBadge points={s.mvp.total} breakdown={s.mvp.breakdown} />
                          <span className="text-xs font-semibold text-accent-text inline-flex items-center gap-0.5">
                            Matches <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-line border border-line rounded-xl overflow-visible bg-surface">
                    {drillSeasonObj.matches.map((m) => {
                      const st = m.stat;
                      const statParts = [];
                      if (st.did_bat || (st.runs ?? 0) > 0) {
                        statParts.push(
                          `Bat: ${st.runs ?? 0}${st.dismissed === false ? '*' : ''} (${st.balls_faced ?? 0}b)`
                        );
                      }
                      if (st.did_bowl || (st.balls_bowled ?? 0) > 0) {
                        statParts.push(
                          `Bowl: ${st.wickets ?? 0}/${st.runs_conceded ?? 0} (${ballsToOversDisplay(
                            st.balls_bowled ?? 0
                          )} ov${(st.maidens ?? 0) > 0 ? `, ${st.maidens}M` : ''})`
                        );
                      }
                      const fParts = [];
                      if ((st.catches ?? 0) > 0) fParts.push(`${st.catches}C`);
                      if ((st.stumpings ?? 0) > 0) fParts.push(`${st.stumpings}St`);
                      if ((st.run_outs ?? 0) > 0) fParts.push(`${st.run_outs}RO`);
                      if (fParts.length > 0) statParts.push(`Field: ${fParts.join(', ')}`);

                      return (
                        <div
                          key={m.statId}
                          className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-surface-hover transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-ink">{m.matchTitle}</div>
                            <div className="text-xs text-ink-muted flex items-center gap-2 flex-wrap mt-0.5">
                              <span>{m.matchDate}</span>
                              {m.team && <TeamBadge team={m.team} size="xs" />}
                            </div>
                            <div className="text-xs text-ink-muted tabular-nums mt-1">
                              {statParts.length > 0 ? statParts.join(' • ') : 'Played'}
                            </div>
                          </div>

                          <MvpPointsBadge points={m.mvp.total} breakdown={m.mvp.breakdown} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
