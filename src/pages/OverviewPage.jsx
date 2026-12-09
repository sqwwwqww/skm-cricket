import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  CalendarDays,
  TrendingUp,
  Target,
  Trophy,
  Zap,
  Shield,
  ArrowUpRight,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
  ComposedChart,
  Line,
  Legend,
} from 'recharts';
import { useCricketData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { useFilteredCricketData } from '../hooks/useFilteredCricketData';
import { formatDecimal } from '../lib/cricketStats';
import { FilterBar } from '../components/ui/FilterBar';
import { ChartTooltip } from '../components/ui/ChartTooltip';
import {
  CountUp,
  PlayerLink,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

export function OverviewPage() {
  const { loading, error, reload, seasons, categories, openFlagsCount } = useCricketData();
  const { isDark, tokens = {} } = useTheme();
  const {
    filteredStats,
    aggregatedPlayers,
    kpis,
    maps,
  } = useFilteredCricketData();

  const chart1 = tokens['--skm-chart-1'] || '#00B894';
  const chart2 = tokens['--skm-chart-2'] || (isDark ? '#38BDF8' : '#3B82F6');
  const chart3 = tokens['--skm-chart-3'] || '#F59E0B';
  const chart4 = tokens['--skm-chart-4'] || '#A78BFA';
  const gridStroke = tokens['--skm-chart-grid'] || (isDark ? '#1E293B' : '#E2E8F0');
  const tickColor = tokens['--skm-chart-axis'] || (isDark ? '#94A3B8' : '#64748B');

  const highestPlayer = kpis.highestIndividual
    ? maps.playersMap.get(kpis.highestIndividual.playerId)
    : null;

  const battingLeaders = useMemo(() => {
    return [...aggregatedPlayers]
      .filter((p) => p.innings > 0)
      .sort((a, b) => b.runs - a.runs || (b.strikeRate || 0) - (a.strikeRate || 0))
      .slice(0, 7);
  }, [aggregatedPlayers]);

  const bowlingLeaders = useMemo(() => {
    return [...aggregatedPlayers]
      .filter((p) => p.bowlingInnings > 0)
      .sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99))
      .slice(0, 7);
  }, [aggregatedPlayers]);

  const fieldingLeaders = useMemo(() => {
    return [...aggregatedPlayers]
      .filter((p) => p.totalFielding > 0)
      .sort((a, b) => b.totalFielding - a.totalFielding || b.catches - a.catches)
      .slice(0, 7);
  }, [aggregatedPlayers]);

  const seasonChartData = useMemo(() => {
    const map = new Map();
    for (const s of seasons) {
      map.set(s.id, {
        season: s.display_name,
        year: s.year || 0,
        runs: 0,
        wickets: 0,
        fours: 0,
        sixes: 0,
      });
    }
    for (const r of filteredStats) {
      const entry = map.get(r.season_id);
      if (entry) {
        entry.runs += r.runs ?? 0;
        entry.wickets += r.wickets ?? 0;
        entry.fours += r.fours ?? 0;
        entry.sixes += r.sixes ?? 0;
      }
    }
    return [...map.values()].filter((d) => d.runs > 0 || d.wickets > 0);
  }, [seasons, filteredStats]);

  const topRunScorersChart = useMemo(() => {
    return [...aggregatedPlayers]
      .filter((p) => p.runs > 0)
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 8)
      .map((p) => ({
        name: p.name.length > 14 ? p.name.slice(0, 13) + '…' : p.name,
        fullName: p.name,
        runs: p.runs,
        strikeRate: p.strikeRate ? Number(p.strikeRate.toFixed(1)) : 0,
        fours: p.fours,
        sixes: p.sixes,
        tooltipSubtitle: `SR ${p.strikeRate ? p.strikeRate.toFixed(1) : '—'} • ${p.fours}×4 • ${p.sixes}×6`,
      }));
  }, [aggregatedPlayers]);

  const topWicketTakersChart = useMemo(() => {
    return [...aggregatedPlayers]
      .filter((p) => p.wickets > 0)
      .sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99))
      .slice(0, 8)
      .map((p) => ({
        name: p.name.length > 14 ? p.name.slice(0, 13) + '…' : p.name,
        fullName: p.name,
        wickets: p.wickets,
        economy: p.economy ? Number(p.economy.toFixed(2)) : 0,
        overs: p.oversDisplay,
        tooltipSubtitle: `Econ ${p.economy ? p.economy.toFixed(2) : '—'} • ${p.oversDisplay} ov`,
      }));
  }, [aggregatedPlayers]);

  const complementaryStats = useMemo(() => {
    let dismissals = 0;
    let runsConceded = 0;
    for (const r of filteredStats) {
      if (r.did_bat && r.dismissed === true) dismissals += 1;
      if (r.did_bowl) runsConceded += r.runs_conceded ?? 0;
    }
    const battingAvg = dismissals > 0 ? kpis.totalRuns / dismissals : null;
    const bowlingEconomy = kpis.totalBallsBowled > 0 ? runsConceded / (kpis.totalBallsBowled / 6) : null;
    const boundaryRuns = kpis.totalFours * 4 + kpis.totalSixes * 6;
    const boundaryPct = kpis.totalRuns > 0 ? (boundaryRuns / kpis.totalRuns) * 100 : null;
    return {
      dismissals,
      battingAvg,
      bowlingEconomy,
      boundaryRuns,
      boundaryPct,
    };
  }, [filteredStats, kpis]);

  const categoryComparisonData = useMemo(() => {
    const map = new Map();
    for (const c of categories) {
      map.set(c.id, {
        category: c.name,
        isActive: c.is_active,
        runs: 0,
        wickets: 0,
        boundaries: 0,
        players: new Set(),
      });
    }
    for (const r of filteredStats) {
      const entry = map.get(r.category_id);
      if (entry) {
        entry.runs += r.runs ?? 0;
        entry.wickets += r.wickets ?? 0;
        entry.boundaries += (r.fours ?? 0) + (r.sixes ?? 0);
        entry.players.add(r.player_id);
      }
    }
    return [...map.values()].map((d) => ({
      category: d.isActive ? d.category : `${d.category} (Soon)`,
      runs: d.runs,
      wickets: d.wickets,
      boundaries: d.boundaries,
      players: d.players.size,
    }));
  }, [categories, filteredStats]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  const kpiCards = [
    { label: 'Total Players', value: kpis.totalPlayers, icon: Users, color: chart1 },
    { label: 'Total Matches', value: kpis.totalMatches, icon: CalendarDays, color: chart2 },
    { label: 'Total Runs', value: kpis.totalRuns, icon: TrendingUp, color: chart1 },
    { label: 'Total Wickets', value: kpis.totalWickets, icon: Target, color: chart3 },
    { label: 'Total Seasons', value: kpis.totalSeasons, icon: Trophy, color: chart4 },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
            Society Cricket Telemetry
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
            Tournament Analytics Overview
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Live historical records sourced directly from Supabase PostgreSQL across Male &amp; Female divisions.
          </p>
        </div>

        {openFlagsCount > 0 && (
          <Link
            to="/settings"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface border border-line text-xs sm:text-sm font-medium text-ink hover:bg-surface-hover hover:border-line-strong transition-colors duration-200 self-start sm:self-auto shadow-sm"
          >
            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${chart3}20`, color: chart3 }}
            >
              <Info className="w-3.5 h-3.5" />
            </span>
            <span>{openFlagsCount} historical flags for review</span>
          </Link>
        )}
      </div>

      {/* Filters */}
      <FilterBar />

      {/* Top 5 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpiCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="analytics-card animate-fade-up p-5 flex flex-col justify-between"
              style={{ animationDelay: `${idx * 45}ms` }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-ink-muted">{card.label}</span>
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-200"
                  style={{ backgroundColor: `${card.color}20`, color: card.color }}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight">
                <CountUp value={card.value} />
              </div>
            </div>
          );
        })}
      </div>

      {filteredStats.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {/* Performance Overview Strip (Complementary insights — zero KPI duplication) */}
          <section className="analytics-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base sm:text-lg font-display font-bold text-ink">
                  Performance Overview
                </h2>
                <p className="text-sm text-ink-muted">
                  Efficiency, scoring rate, and peak match highlights for the active filters
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent/15 text-accent-text text-xs font-medium border border-accent/30 transition-colors duration-200">
                <Zap className="w-3.5 h-3.5" /> Verified Aggregates
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3.5 rounded-xl bg-surface-muted border border-line transition-colors duration-200">
                <div className="text-xs font-medium text-ink-muted">Batting Avg</div>
                <div className="text-xl font-display font-bold text-ink mt-1 tabular-nums">
                  {formatDecimal(complementaryStats.battingAvg)}
                </div>
                <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                  {complementaryStats.dismissals} dismissals
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-muted border border-line transition-colors duration-200">
                <div className="text-xs font-medium text-ink-muted">Bowling Economy</div>
                <div className="text-xl font-display font-bold text-ink mt-1 tabular-nums">
                  {formatDecimal(complementaryStats.bowlingEconomy)}
                </div>
                <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                  {kpis.totalOversDisplay} overs
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-muted border border-line transition-colors duration-200">
                <div className="text-xs font-medium text-ink-muted">Boundaries</div>
                <div className="text-xl font-display font-bold text-ink mt-1 tabular-nums">
                  {kpis.totalBoundaries.toLocaleString('en-IN')}
                </div>
                <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                  {kpis.totalFours} 4s • {kpis.totalSixes} 6s
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-muted border border-line transition-colors duration-200">
                <div className="text-xs font-medium text-ink-muted">Boundary %</div>
                <div className="text-xl font-display font-bold text-ink mt-1 tabular-nums">
                  {complementaryStats.boundaryPct !== null
                    ? `${formatDecimal(complementaryStats.boundaryPct, 1)}%`
                    : '—'}
                </div>
                <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                  {complementaryStats.boundaryRuns.toLocaleString('en-IN')} boundary runs
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-muted border border-line transition-colors duration-200">
                <div className="text-xs font-medium text-ink-muted">Total Catches</div>
                <div className="text-xl font-display font-bold text-ink mt-1 tabular-nums">
                  {kpis.totalCatches.toLocaleString('en-IN')}
                </div>
                <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                  {kpis.totalRunOuts} RO • {kpis.totalStumpings} St
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-accent/15 border border-accent/30 transition-colors duration-200">
                <div className="text-xs font-medium text-accent-text">Highest Score</div>
                {kpis.highestIndividual ? (
                  <div className="mt-1">
                    <div className="text-xl font-display font-bold text-ink tabular-nums">
                      {kpis.highestIndividual.runs}
                      {kpis.highestIndividual.dismissed === false ? '*' : ''}
                    </div>
                    {highestPlayer && (
                      <Link
                        to={`/players/${highestPlayer.id}`}
                        className="text-xs font-medium text-accent-text hover:underline truncate block"
                      >
                        {highestPlayer.full_name}
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="text-xl font-bold text-ink-muted mt-1">—</div>
                )}
              </div>
            </div>
          </section>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="analytics-card p-5 sm:p-6">
              <div className="mb-4">
                <h3 className="text-base font-display font-bold text-ink">Runs Scored by Season</h3>
                <p className="text-xs sm:text-sm text-ink-muted">Total runs across tournaments</p>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  {seasonChartData.length <= 1 ? (
                    <BarChart data={seasonChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="season" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                      <Tooltip content={<ChartTooltip />} />
                      <Bar dataKey="runs" name="Total Runs" fill={chart1} radius={[6, 6, 0, 0]} maxBarSize={56} />
                    </BarChart>
                  ) : (
                    <AreaChart data={seasonChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="runsFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={chart1} stopOpacity={0.32} />
                          <stop offset="95%" stopColor={chart1} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="season" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                      <Tooltip content={<ChartTooltip />} />
                      <Area type="monotone" dataKey="runs" name="Total Runs" stroke={chart1} strokeWidth={2.5} fill="url(#runsFill)" />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            <div className="analytics-card p-5 sm:p-6">
              <div className="mb-4">
                <h3 className="text-base font-display font-bold text-ink">Wickets by Season</h3>
                <p className="text-xs sm:text-sm text-ink-muted">Total wickets taken per historical season</p>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={seasonChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="season" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="wickets" name="Wickets" fill={chart2} radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Charts Row 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="analytics-card p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-display font-bold text-ink">Top Run Scorers</h3>
                  <p className="text-xs sm:text-sm text-ink-muted">Highest aggregate run getters</p>
                </div>
                <Link to="/batting" className="text-sm font-medium text-accent-text hover:underline inline-flex items-center gap-0.5">
                  Full Batting <ArrowUpRight className="w-4 h-4" />
                </Link>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topRunScorersChart} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="name" type="category" width={115} tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                    <Tooltip
                      content={
                        <ChartTooltip
                          labelFormatter={(lbl, pl) => pl?.[0]?.payload?.fullName || lbl}
                          subtitleKey="tooltipSubtitle"
                        />
                      }
                    />
                    <Bar dataKey="runs" name="Runs" fill={chart1} radius={[0, 6, 6, 0]} barSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="analytics-card p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-display font-bold text-ink">Top Wicket Takers</h3>
                  <p className="text-xs sm:text-sm text-ink-muted">Leading wicket takers by wickets &amp; economy</p>
                </div>
                <Link to="/bowling" className="text-sm font-medium text-accent-text hover:underline inline-flex items-center gap-0.5">
                  Full Bowling <ArrowUpRight className="w-4 h-4" />
                </Link>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topWicketTakersChart} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="name" type="category" width={115} tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                    <Tooltip
                      content={
                        <ChartTooltip
                          labelFormatter={(lbl, pl) => pl?.[0]?.payload?.fullName || lbl}
                          subtitleKey="tooltipSubtitle"
                        />
                      }
                    />
                    <Bar dataKey="wickets" name="Wickets" fill={chart2} radius={[0, 6, 6, 0]} barSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Charts Row 3 */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="analytics-card p-5 sm:p-6 lg:col-span-2">
              <div className="mb-4">
                <h3 className="text-base font-display font-bold text-ink">
                  Batting Performance Comparison
                </h3>
                <p className="text-xs sm:text-sm text-ink-muted">
                  Runs vs Strike Rate across the top 8 run scorers
                </p>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={topRunScorersChart} margin={{ top: 8, right: 12, left: -8, bottom: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="name"
                      interval={0}
                      angle={-25}
                      textAnchor="end"
                      height={54}
                      tick={{ fontSize: 11, fill: tickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis yAxisId="left" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} />
                    <Tooltip
                      content={
                        <ChartTooltip
                          labelFormatter={(lbl, pl) => pl?.[0]?.payload?.fullName || lbl}
                          subtitleKey="tooltipSubtitle"
                        />
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: tickColor }} />
                    <Bar yAxisId="left" dataKey="runs" name="Runs" fill={chart1} radius={[5, 5, 0, 0]} maxBarSize={34} />
                    <Line yAxisId="right" type="monotone" dataKey="strikeRate" name="Strike Rate" stroke={chart3} strokeWidth={2.5} dot={{ r: 3.5 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="analytics-card p-5 sm:p-6">
              <div className="mb-4">
                <h3 className="text-base font-display font-bold text-ink">
                  Division Comparison
                </h3>
                <p className="text-xs sm:text-sm text-ink-muted">
                  Male, Female &amp; Kids
                </p>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryComparisonData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="category" interval={0} tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} />
                    <YAxis
                      width={44}
                      tick={{ fontSize: 11, fill: tickColor }}
                      tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v)}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '12px', color: tickColor }} />
                    <Bar dataKey="runs" name="Runs" fill={chart2} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="boundaries" name="Boundaries" fill={chart1} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Leaderboards */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div className="analytics-card overflow-hidden">
              <div className="px-5 py-4 border-b border-line flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-accent-text" />
                  <h3 className="text-base font-display font-bold text-ink">Batting Leaderboard</h3>
                </div>
                <Link to="/batting" className="text-sm font-medium text-accent-text hover:underline">
                  View All
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                    <tr>
                      <th className="py-3 px-4 text-left font-semibold">Player</th>
                      <th className="py-3 px-2.5 text-right font-semibold">Mat</th>
                      <th className="py-3 px-2.5 text-right font-semibold">Runs</th>
                      <th className="py-3 px-2.5 text-right font-semibold">HS</th>
                      <th className="py-3 px-2.5 text-right font-semibold">Avg</th>
                      <th className="py-3 px-2.5 text-right font-semibold">SR</th>
                      <th className="py-3 px-2.5 text-right font-semibold">4s</th>
                      <th className="py-3 px-4 text-right font-semibold">6s</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {battingLeaders.map((p) => (
                      <tr key={p.playerId} className="hover:bg-surface-hover transition-colors duration-200">
                        <td className="py-3 px-4">
                          <PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} subtitle={p.categoryName} />
                        </td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{p.matches}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums font-bold text-ink">{p.runs}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-accent-text font-medium">{p.highestScoreDisplay}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{formatDecimal(p.battingAvg)}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{formatDecimal(p.strikeRate, 1)}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{p.fours}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-ink-muted">{p.sixes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="analytics-card overflow-hidden">
              <div className="px-5 py-4 border-b border-line flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className="w-5 h-5 text-accent-text" />
                  <h3 className="text-base font-display font-bold text-ink">Bowling Leaderboard</h3>
                </div>
                <Link to="/bowling" className="text-sm font-medium text-accent-text hover:underline">
                  View All
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                    <tr className="align-top">
                      <th className="py-3 px-4 text-left font-semibold">Player</th>
                      <th className="py-3 px-2.5 text-right font-semibold" title="Matches Played">Mat</th>
                      <th className="py-3 px-2.5 text-right font-semibold" title="Total Wickets">Wkts</th>
                      <th className="py-3 px-2.5 text-right font-semibold" title="Overs Bowled">Overs</th>
                      <th className="py-3 px-2.5 text-right font-semibold" title="Runs Conceded">Runs</th>
                      <th className="py-3 px-2.5 text-right font-semibold" title="Bowling Average">Avg</th>
                      <th className="py-3 px-2.5 text-right font-semibold" title="Economy Rate">Econ</th>
                      <th
                        className="py-2.5 px-4 text-right font-semibold"
                        title="Best Bowling in an Innings (Wickets / Runs Conceded)"
                      >
                        <div className="inline-flex flex-col items-end">
                          <span>BBI</span>
                          <span className="text-[10px] font-normal text-ink-muted normal-case">
                            (Wkts/Runs)
                          </span>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {bowlingLeaders.map((p) => (
                      <tr key={p.playerId} className="hover:bg-surface-hover transition-colors duration-200">
                        <td className="py-3 px-4">
                          <PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} subtitle={p.categoryName} />
                        </td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{p.matches}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums font-bold text-ink">{p.wickets}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{p.oversDisplay}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{p.runsConceded}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{formatDecimal(p.bowlingAvg)}</td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{formatDecimal(p.economy)}</td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium text-accent-text">{p.bestBowlingDisplay}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-2.5 border-t border-line bg-surface-muted/60 text-xs text-ink-muted flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0 text-accent-text" />
                <span><strong>BBI:</strong> Best Bowling in an Innings (Wickets / Runs Conceded)</span>
              </div>
            </div>
          </div>

          {/* Fielding Leaderboard */}
          <div className="analytics-card overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-accent-text" />
                <h3 className="text-base font-display font-bold text-ink">Fielding Leaderboard</h3>
              </div>
              <Link to="/fielding" className="text-sm font-medium text-accent-text hover:underline">
                View All
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                  <tr>
                    <th className="py-3 px-4 text-left font-semibold">Player</th>
                    <th className="py-3 px-3 text-right font-semibold">Matches</th>
                    <th className="py-3 px-3 text-right font-semibold">Catches</th>
                    <th className="py-3 px-3 text-right font-semibold">Run-outs</th>
                    <th className="py-3 px-3 text-right font-semibold">Stumpings</th>
                    <th className="py-3 px-4 text-right font-semibold">Total Dismissals</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {fieldingLeaders.map((p) => (
                    <tr key={p.playerId} className="hover:bg-surface-hover transition-colors duration-200">
                      <td className="py-3 px-4">
                        <PlayerLink playerId={p.playerId} name={p.name} avatarUrl={p.avatarUrl} subtitle={p.categoryName} />
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{p.matches}</td>
                      <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink">{p.catches}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{p.runOuts}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{p.stumpings}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-bold text-accent-text">{p.totalFielding}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
