import React, { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  TrendingUp,
  Target,
  Shield,
  CalendarDays,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useCricketData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import {
  aggregatePlayerStats,
  ballsToOversDisplay,
  formatDateDisplay,
  formatDecimal,
} from '../lib/cricketStats';
import { ChartTooltip } from '../components/ui/ChartTooltip';
import {
  PlayerAvatar,
  LivePlayerDot,
  CategoryPill,
  TeamBadge,
  LoadingSkeleton,
  EmptyState,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';

export function PlayerProfilePage() {
  const { id } = useParams();
  const { loading, error, reload, stats, memberships, maps, seasons } = useCricketData();
  const { isDark, tokens = {} } = useTheme();
  const [seasonFilter, setSeasonFilter] = useState('all');

  const chart1 = tokens['--skm-chart-1'] || '#00B894';
  const chart2 = tokens['--skm-chart-2'] || (isDark ? '#38BDF8' : '#0EA5E9');
  const chart3 = tokens['--skm-chart-3'] || '#F59E0B';
  const gridStroke = tokens['--skm-chart-grid'] || (isDark ? '#1E293B' : '#E2E8F0');
  const tickColor = tokens['--skm-chart-axis'] || (isDark ? '#94A3B8' : '#64748B');

  const player = maps.playersMap.get(id);

  const playerStatsRows = useMemo(
    () => stats.filter((s) => s.player_id === id),
    [stats, id]
  );

  const playerMemberships = useMemo(
    () => memberships.filter((m) => m.player_id === id),
    [memberships, id]
  );

  const career = useMemo(() => {
    if (!player) return null;
    const agg = aggregatePlayerStats(
      playerStatsRows,
      maps.playersMap,
      maps.teamsMap,
      maps.seasonsMap,
      maps.categoriesMap,
      playerMemberships
    );
    return agg[0] || {
      playerId: player.id,
      name: player.full_name,
      avatarUrl: player.avatar_url,
      categoryName: maps.categoriesMap.get(player.category_id)?.name || 'Unknown',
      matches: 0,
      innings: 0,
      notOuts: 0,
      runs: 0,
      highestScoreDisplay: '—',
      battingAvg: null,
      strikeRate: null,
      fours: 0,
      sixes: 0,
      fifties: 0,
      hundreds: 0,
      thirties: 0,
      bowlingInnings: 0,
      wickets: 0,
      oversDisplay: '0.0',
      runsConceded: 0,
      bowlingAvg: null,
      economy: null,
      bestBowlingDisplay: '—',
      maidens: 0,
      catches: 0,
      runOuts: 0,
      stumpings: 0,
      totalFielding: 0,
      boundaryRuns: 0,
      extras: 0,
      teams: [],
      seasons: [],
    };
  }, [player, playerStatsRows, playerMemberships, maps]);

  const seasonBreakdown = useMemo(() => {
    const bySeason = new Map();
    for (const s of seasons) {
      const sRows = playerStatsRows.filter((r) => r.season_id === s.id);
      const sMem = playerMemberships.filter((m) => m.season_id === s.id);
      if (sRows.length === 0 && sMem.length === 0) continue;
      const agg = aggregatePlayerStats(
        sRows,
        maps.playersMap,
        maps.teamsMap,
        maps.seasonsMap,
        maps.categoriesMap,
        sMem
      )[0];
      const teamIdSet = new Set([
        ...sMem.map((m) => m.team_id).filter(Boolean),
        ...sRows.map((r) => r.team_id).filter(Boolean),
      ]);
      const teams = [...teamIdSet].map((tid) => maps.teamsMap.get(tid)).filter(Boolean);
      bySeason.set(s.id, {
        season: s,
        teams,
        matches: agg?.matches || 0,
        runs: agg?.runs || 0,
        highest: agg?.highestScoreDisplay || '—',
        avg: agg?.battingAvg,
        sr: agg?.strikeRate,
        wickets: agg?.wickets || 0,
        overs: agg?.oversDisplay || '0.0',
        econ: agg?.economy,
        catches: agg?.catches || 0,
      });
    }
    return [...bySeason.values()];
  }, [seasons, playerStatsRows, playerMemberships, maps]);

  const matchLog = useMemo(() => {
    return playerStatsRows.map((row, idx) => {
      const match = maps.matchesMap.get(row.match_id);
      const season = maps.seasonsMap.get(row.season_id);
      const team = maps.teamsMap.get(row.team_id);
      const cat = maps.categoriesMap.get(row.category_id);
      const econ = row.balls_bowled > 0 && row.runs_conceded !== null
        ? row.runs_conceded / (row.balls_bowled / 6)
        : null;
      return {
        ...row,
        idx: idx + 1,
        label: `M${idx + 1}`,
        matchTitle: match?.title || `${season?.display_name || ''} Match`.trim(),
        dateText: formatDateDisplay(match || { raw_date: row.raw_date }),
        seasonName: season?.display_name || row.raw_match_label || 'Season',
        teamObj: team || null,
        teamName: team?.name || null,
        categoryName: cat?.name || row.raw_category,
        oversText: row.balls_bowled ? ballsToOversDisplay(row.balls_bowled) : row.overs_bowled_raw || '—',
        econ,
      };
    });
  }, [playerStatsRows, maps]);

  const matchLogSeasons = useMemo(() => {
    const seen = new Map();
    for (const m of matchLog) {
      if (m.season_id && !seen.has(m.season_id)) {
        seen.set(m.season_id, m.seasonName);
      }
    }
    return [...seen.entries()].map(([seasonId, name]) => ({ id: seasonId, name }));
  }, [matchLog]);

  const filteredMatchLog = useMemo(() => {
    if (seasonFilter === 'all') return matchLog;
    return matchLog.filter((m) => m.season_id === seasonFilter);
  }, [matchLog, seasonFilter]);

  const achievements = useMemo(() => {
    if (!career) return [];
    const list = [];
    if (career.runs >= 500) list.push({ label: '500+ Career Runs Club' });
    else if (career.runs >= 250) list.push({ label: '250+ Career Runs' });
    if (career.hundreds > 0) list.push({ label: `${career.hundreds} Century` });
    if (career.fifties > 0) list.push({ label: `${career.fifties} Half-Centur${career.fifties > 1 ? 'ies' : 'y'}` });
    if (career.wickets >= 20) list.push({ label: '20+ Career Wickets' });
    else if (career.wickets >= 10) list.push({ label: '10+ Career Wickets' });
    if (career.bestWickets >= 3) list.push({ label: `Best Figures ${career.bestBowlingDisplay}` });
    if (career.catches >= 5) list.push({ label: `${career.catches} Career Catches` });
    if (career.sixes >= 10) list.push({ label: `${career.sixes} Maximums (6s)` });
    return list;
  }, [career]);

  if (loading) return <LoadingSkeleton variant="profile" rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  if (!player) {
    return (
      <div className="space-y-4">
        <Link to="/players" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink transition-colors duration-200">
          <ArrowLeft className="w-4 h-4" /> Back to Players
        </Link>
        <EmptyState title="Player not found" description="This player profile may have been merged or removed." />
      </div>
    );
  }

  const battingGraphData = matchLog.filter((m) => m.did_bat);
  const bowlingGraphData = matchLog.filter((m) => m.did_bowl);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <Link to="/players" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink transition-colors duration-200">
          <ArrowLeft className="w-4 h-4" /> Back to Players Directory
        </Link>
      </div>

      {/* Profile Hero Header */}
      <div className="analytics-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <PlayerAvatar name={career.name} avatarUrl={career.avatarUrl} size="xl" />
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight">
                {career.name}
              </h1>
              <LivePlayerDot playerId={career.playerId} />
              <CategoryPill category={career.categoryName} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              <span>{career.matches} Matches</span>
              <span>•</span>
              <span>{career.seasons.length} Season{career.seasons.length !== 1 ? 's' : ''}</span>
              {career.teams.length > 0 && (
                <>
                  <span>•</span>
                  <div className="flex flex-wrap gap-1.5">
                    {career.teams.map((t) => <TeamBadge key={t.id} team={t} size="xs" />)}
                  </div>
                </>
              )}
            </div>
            {achievements.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {achievements.map((a) => (
                  <span
                    key={a.label}
                    className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-xs font-medium bg-accent/15 text-accent-text border border-accent/30 transition-colors duration-200"
                  >
                    <Award className="w-3.5 h-3.5" /> {a.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:gap-4 shrink-0">
          <div className="px-4 py-3 rounded-xl bg-surface-muted border border-line text-center transition-colors duration-200">
            <div className="text-xs text-ink-muted font-medium">Career Runs</div>
            <div className="text-2xl font-display font-bold text-ink mt-0.5 tabular-nums">{career.runs}</div>
          </div>
          <div className="px-4 py-3 rounded-xl bg-surface-muted border border-line text-center transition-colors duration-200">
            <div className="text-xs text-ink-muted font-medium">Wickets</div>
            <div className="text-2xl font-display font-bold text-ink mt-0.5 tabular-nums">{career.wickets}</div>
          </div>
          <div className="px-4 py-3 rounded-xl bg-accent/15 border border-accent/30 text-center transition-colors duration-200">
            <div className="text-xs text-accent-text font-medium">High Score</div>
            <div className="text-2xl font-display font-bold text-ink mt-0.5 tabular-nums">{career.highestScoreDisplay}</div>
          </div>
        </div>
      </div>

      {/* Career Statistics Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="analytics-card p-5">
          <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-accent-text mb-3.5">
            <TrendingUp className="w-4 h-4 shrink-0" /> Career Batting
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2 gap-y-2.5 gap-x-4 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Innings</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.innings}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Not Outs</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.notOuts}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Runs</dt><dd className="font-bold text-ink tabular-nums shrink-0">{career.runs}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Highest</dt><dd className="font-semibold text-accent-text tabular-nums shrink-0">{career.highestScoreDisplay}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Average</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{formatDecimal(career.battingAvg)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Strike Rate</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{formatDecimal(career.strikeRate, 1)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Fours (4s)</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.fours}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Sixes (6s)</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.sixes}</dd></div>
          </dl>
        </div>

        <div className="analytics-card p-5">
          <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-accent-text mb-3.5">
            <Target className="w-4 h-4 shrink-0" /> Career Bowling
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2 gap-y-2.5 gap-x-4 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Bowling Inn</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.bowlingInnings}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Overs</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.oversDisplay}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Wickets</dt><dd className="font-bold text-ink tabular-nums shrink-0">{career.wickets}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Best Figures</dt><dd className="font-semibold text-accent-text tabular-nums shrink-0">{career.bestBowlingDisplay}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Bowling Avg</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{formatDecimal(career.bowlingAvg)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Economy</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{formatDecimal(career.economy)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Runs Conc.</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.runsConceded}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Maidens</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.maidens}</dd></div>
          </dl>
        </div>

        <div className="analytics-card p-5">
          <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-accent-text mb-3.5">
            <Shield className="w-4 h-4 shrink-0" /> Fielding &amp; Milestones
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2 gap-y-2.5 gap-x-4 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Catches</dt><dd className="font-bold text-ink tabular-nums shrink-0">{career.catches}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Run-outs</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.runOuts}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Stumpings</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.stumpings}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Total Dis.</dt><dd className="font-semibold text-accent-text tabular-nums shrink-0">{career.totalFielding}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">100s / 50s</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.hundreds} / {career.fifties}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">30s</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.thirties}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Boundary Runs</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.boundaryRuns}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-ink-muted truncate">Extras Bowled</dt><dd className="font-semibold tabular-nums text-ink shrink-0">{career.extras}</dd></div>
          </dl>
        </div>
      </div>

      {/* Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="analytics-card p-5">
          <h3 className="text-base font-display font-bold text-ink mb-1">Batting Performance Graph</h3>
          <p className="text-xs sm:text-sm text-ink-muted mb-4">Runs scored across chronological match appearances</p>
          {battingGraphData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-ink-muted">No batting innings recorded</div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={battingGraphData} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: tickColor }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    content={
                      <ChartTooltip
                        labelFormatter={(lbl, payload) => payload?.[0]?.payload?.matchTitle || lbl}
                        subtitleKey="dateText"
                      />
                    }
                  />
                  <Bar dataKey="runs" name="Runs" fill={chart1} radius={[5, 5, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="analytics-card p-5">
          <h3 className="text-base font-display font-bold text-ink mb-1">Bowling Performance Graph</h3>
          <p className="text-xs sm:text-sm text-ink-muted mb-4">Runs conceded (left) &amp; wickets taken (right) across spells</p>
          {bowlingGraphData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-ink-muted">No bowling spells recorded</div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={bowlingGraphData} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 12, fill: tickColor }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 12, fill: tickColor }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    content={
                      <ChartTooltip
                        labelFormatter={(lbl, payload) => payload?.[0]?.payload?.matchTitle || lbl}
                        subtitleKey="dateText"
                      />
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                  <Line yAxisId="left" type="monotone" dataKey="runs_conceded" name="Runs Conceded" stroke={chart3} strokeWidth={2} dot={{ r: 3 }} />
                  <Line yAxisId="right" type="monotone" dataKey="wickets" name="Wickets" stroke={chart2} strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Season-wise Performance */}
      <div className="analytics-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line">
          <h3 className="text-base font-display font-bold text-ink">Season-wise Performance</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
              <tr>
                <th className="py-3 px-4 text-left font-semibold">Season</th>
                <th className="py-3 px-3 text-left font-semibold">Team</th>
                <th className="py-3 px-3 text-right font-semibold">Matches</th>
                <th className="py-3 px-3 text-right font-semibold">Runs</th>
                <th className="py-3 px-3 text-right font-semibold">HS</th>
                <th className="py-3 px-3 text-right font-semibold">Avg</th>
                <th className="py-3 px-3 text-right font-semibold">SR</th>
                <th className="py-3 px-3 text-right font-semibold">Wickets</th>
                <th className="py-3 px-3 text-right font-semibold">Overs</th>
                <th className="py-3 px-3 text-right font-semibold">Econ</th>
                <th className="py-3 px-4 text-right font-semibold">Catches</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {seasonBreakdown.map((sb) => (
                <tr key={sb.season.id} className="hover:bg-surface-hover transition-colors duration-200">
                  <td className="py-3 px-4 font-semibold text-ink whitespace-nowrap">
                    {sb.season.display_name}
                    {sb.season.year ? (
                      <span className="text-ink-muted font-normal ml-1">({sb.season.year})</span>
                    ) : null}
                  </td>
                  <td className="py-3 px-3">
                    {sb.teams.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {sb.teams.map((t) => <TeamBadge key={t.id} team={t} size="xs" />)}
                      </div>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{sb.matches}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-bold text-ink">{sb.runs}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-accent-text font-medium">{sb.highest}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(sb.avg)}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(sb.sr, 1)}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink">{sb.wickets}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{sb.overs}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{formatDecimal(sb.econ)}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-ink-muted">{sb.catches}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Match-by-Match Log */}
      <div className="analytics-card overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-accent-text shrink-0" />
            <h3 className="text-base font-display font-bold text-ink">
              Match-by-Match Performance ({filteredMatchLog.length}
              {seasonFilter !== 'all' ? ` of ${matchLog.length}` : ''})
            </h3>
          </div>

          <div className="flex items-center flex-wrap gap-3">
            {matchLogSeasons.length > 1 && (
              <select
                value={seasonFilter}
                onChange={(e) => setSeasonFilter(e.target.value)}
                aria-label="Filter match log by season"
                className="bg-surface border border-line rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-accent/30"
              >
                <option value="all">All Seasons ({matchLog.length})</option>
                {matchLogSeasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <span className="text-xs text-ink-muted">Blank cells indicate N/A in source sheet</span>
          </div>
        </div>

        {/* Mobile Cards (< sm) */}
        <div className="sm:hidden divide-y divide-line">
          {filteredMatchLog.map((m) => {
            const fieldingTotal = (m.catches ?? 0) + (m.run_outs ?? 0) + (m.stumpings ?? 0);
            return (
              <div key={m.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      to={`/matches?match=${m.match_id}`}
                      className="font-semibold text-sm text-ink hover:text-accent-text transition-colors duration-200 block truncate"
                    >
                      {m.matchTitle}
                    </Link>
                    <div className="text-xs text-ink-muted mt-0.5 flex items-center flex-wrap gap-1.5">
                      <span>{m.dateText}</span>
                      {m.teamObj ? <TeamBadge team={m.teamObj} size="xs" /> : m.teamName ? <span>• {m.teamName}</span> : null}
                    </div>
                  </div>
                  {m.has_flag && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-500/30 shrink-0">
                      <AlertTriangle className="w-3 h-3" /> Flagged
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-surface-muted/70 border border-line/70 p-2.5 text-center text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-ink-muted">Batting</div>
                    <div className="font-bold text-ink tabular-nums mt-0.5">
                      {m.runs !== null ? `${m.runs}${m.dismissed === false ? '*' : ''}` : '—'}
                      {m.balls_faced !== null ? <span className="font-normal text-ink-muted"> ({m.balls_faced}b)</span> : null}
                    </div>
                    {(m.fours !== null || m.sixes !== null) && (
                      <div className="text-[10px] text-ink-muted tabular-nums">
                        {m.fours ?? 0}×4 · {m.sixes ?? 0}×6
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-ink-muted">Bowling</div>
                    <div className="font-bold text-ink tabular-nums mt-0.5">
                      {m.wickets !== null ? `${m.wickets}/${m.runs_conceded ?? 0}` : '—'}
                    </div>
                    <div className="text-[10px] text-ink-muted tabular-nums">
                      {m.oversText !== '—' ? `${m.oversText} ov` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-ink-muted">Fielding</div>
                    <div className="font-semibold text-ink tabular-nums mt-0.5">
                      {fieldingTotal > 0 ? `${m.catches ?? 0}c ${m.run_outs ?? 0}ro ${m.stumpings ?? 0}st` : '—'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop / Tablet Table (sm+) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
              <tr>
                <th className="py-3 px-4 text-left font-semibold">Match / Season</th>
                <th className="py-3 px-3 text-left font-semibold">Date</th>
                <th className="py-3 px-3 text-left font-semibold">Team</th>
                <th className="py-3 px-2.5 text-right font-semibold">Runs</th>
                <th className="py-3 px-2.5 text-right font-semibold">BF</th>
                <th className="py-3 px-2.5 text-right font-semibold">4s/6s</th>
                <th className="py-3 px-2.5 text-right font-semibold">Overs</th>
                <th className="py-3 px-2.5 text-right font-semibold">RC</th>
                <th className="py-3 px-2.5 text-right font-semibold">Wkts</th>
                <th className="py-3 px-4 text-right font-semibold">Fielding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredMatchLog.map((m) => (
                <tr key={m.id} className="hover:bg-surface-hover transition-colors duration-200">
                  <td className="py-3 px-4">
                    <Link to={`/matches?match=${m.match_id}`} className="font-medium text-ink hover:text-accent-text transition-colors duration-200">
                      {m.matchTitle}
                    </Link>
                    {m.has_flag && (
                      <span className="ml-2 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-500/30">
                        <AlertTriangle className="w-3 h-3" /> Flagged
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-ink-muted whitespace-nowrap">{m.dateText}</td>
                  <td className="py-3 px-3 text-ink-muted">
                    {m.teamObj ? <TeamBadge team={m.teamObj} size="xs" /> : '—'}
                  </td>
                  <td className="py-3 px-2.5 text-right tabular-nums font-semibold text-ink">
                    {m.runs !== null ? `${m.runs}${m.dismissed === false ? '*' : ''}` : '—'}
                  </td>
                  <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{m.balls_faced ?? '—'}</td>
                  <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">
                    {m.fours !== null || m.sixes !== null ? `${m.fours ?? 0}/${m.sixes ?? 0}` : '—'}
                  </td>
                  <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{m.oversText}</td>
                  <td className="py-3 px-2.5 text-right tabular-nums text-ink-muted">{m.runs_conceded ?? '—'}</td>
                  <td className="py-3 px-2.5 text-right tabular-nums font-semibold text-ink">{m.wickets ?? '—'}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-ink-muted">
                    {(m.catches ?? 0) + (m.run_outs ?? 0) + (m.stumpings ?? 0) > 0
                      ? `${m.catches ?? 0}c ${m.run_outs ?? 0}ro ${m.stumpings ?? 0}st`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
