import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ShieldCheck,
  Lock,
  Upload,
  AlertTriangle,
  Layers,
  Edit3,
  History,
  CheckCircle2,
  XCircle,
  LogOut,
  GitMerge,
  Plus,
  Save,
  Info,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useCricketData } from '../context/DataContext';
import { parseOversToBalls } from '../lib/cricketStats';
import {
  CategoryPill,
  LoadingSkeleton,
  ErrorBanner,
} from '../components/ui/AnimatedPrimitives';
import { ModalPortal } from '../components/ui/ModalPortal';

const PAGE_SIZE = 25;

const ADMIN_TABS = [
  { id: 'validation', label: 'Validation Report', icon: AlertTriangle },
  { id: 'duplicates', label: 'Duplicate Review', icon: GitMerge },
  { id: 'import', label: 'Import Excel / CSV', icon: Upload },
  { id: 'stats-editor', label: 'Edit Match Stats', icon: Edit3 },
  { id: 'manage', label: 'Categories, Seasons & Teams', icon: Layers },
  { id: 'history', label: 'Import History', icon: History },
];

function cleanSpaces(str) {
  return String(str || '').trim().replace(/\s+/g, ' ');
}

function parseDateForPreview(rawDate) {
  const s = cleanSpaces(rawDate);
  if (!s) return { valid: false, status: 'invalid', iso: null, reason: 'Empty date' };
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (!m) return { valid: false, status: 'invalid', iso: null, reason: `Unrecognized date "${s}"` };
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) {
    return { valid: false, status: 'invalid', iso: null, reason: `Invalid calendar date "${s}"` };
  }
  const iso = `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { valid: true, status: 'valid', iso, reason: null };
}

export function SettingsAdminPage() {
  const {
    loading,
    error,
    reload,
    session,
    categories,
    seasons,
    teams,
    players,
    stats,
    flags,
    duplicates,
    importBatches,
    userRoles,
    maps,
    openFlagsCount,
    pendingDuplicatesCount,
  } = useCricketData();

  const [tab, setTab] = useState('validation');
  const [flagTypeFilter, setFlagTypeFilter] = useState('all');
  const [valPage, setValPage] = useState(0);
  const [dupFilter, setDupFilter] = useState('pending'); // 'pending' | 'history'
  const [showFlaggedOnly, setShowFlaggedOnly] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMsg, setAuthMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const [importFileName, setImportFileName] = useState('');
  const [importPreview, setImportPreview] = useState(null);

  const [statSearch, setStatSearch] = useState('');
  const [statPage, setStatPage] = useState(0);
  const [editingStatId, setEditingStatId] = useState(null);
  const [mobileEditStat, setMobileEditStat] = useState(null);
  const [editDraft, setEditDraft] = useState({});
  const [dateFixes, setDateFixes] = useState({});

  const [newSeasonName, setNewSeasonName] = useState('');
  const [newSeasonYear, setNewSeasonYear] = useState('2026');
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamCode, setNewTeamCode] = useState('');
  const [newRoleEmail, setNewRoleEmail] = useState('');
  const [newRoleType, setNewRoleType] = useState('scorer');

  const showToast = (text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4000);
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthMsg(null);
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password: authPassword,
      });
      if (err) throw err;
      setAuthModalOpen(false);
      setAuthPassword('');
      showToast('Signed in as Administrator.');
    } catch (err) {
      setAuthMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    showToast('Signed out.');
  };

  const requireAdmin = () => {
    if (!session) {
      showToast('Please sign in with an Admin account first (RLS enforces authenticated writes).', 'error');
      return false;
    }
    return true;
  };

  const handleResolveFlag = async (flag, newStatus) => {
    if (!requireAdmin()) return;
    setBusy(true);
    try {
      const fixDate = dateFixes[flag.id];
      if (flag.flag_type === 'invalid_date' && fixDate && newStatus === 'resolved') {
        const { error: mErr } = await supabase
          .from('matches')
          .update({ match_date: fixDate, date_status: 'valid' })
          .eq('id', flag.match_id);
        if (mErr) throw mErr;
      }

      const { error: fErr } = await supabase
        .from('data_quality_flags')
        .update({
          status: newStatus,
          resolved_note: fixDate ? `Corrected date to ${fixDate}` : `Marked ${newStatus} by admin`,
          resolved_at: new Date().toISOString(),
        })
        .eq('id', flag.id);
      if (fErr) throw fErr;

      if (flag.stat_id) {
        await supabase
          .from('player_match_stats')
          .update({ has_flag: false, is_verified: true })
          .eq('id', flag.stat_id);
      }

      showToast(`Flag marked as ${newStatus}.`);
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkIgnoreVisible = async (targetType) => {
    if (!requireAdmin()) return;
    const targets = flags.filter((f) => f.status === 'open' && (targetType === 'all' || f.flag_type === targetType));
    if (targets.length === 0) return;
    setBusy(true);
    try {
      const ids = targets.map((f) => f.id);
      const chunkSize = 200;
      for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize);
        const { error: err } = await supabase
          .from('data_quality_flags')
          .update({
            status: 'ignored',
            resolved_note: `Bulk ignored (${targetType}) by admin`,
            resolved_at: new Date().toISOString(),
          })
          .in('id', chunk);
        if (err) throw err;
      }
      showToast(`Ignored ${targets.length} open flags.`);
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMergePlayers = async (dup, keepPlayerId, mergePlayerId) => {
    if (!requireAdmin()) return;
    setBusy(true);
    try {
      const { error: sErr } = await supabase
        .from('player_match_stats')
        .update({ player_id: keepPlayerId })
        .eq('player_id', mergePlayerId);
      if (sErr) throw sErr;

      await supabase
        .from('data_quality_flags')
        .update({ player_id: keepPlayerId })
        .eq('player_id', mergePlayerId);

      const { data: oldMem } = await supabase
        .from('team_memberships')
        .select('*')
        .eq('player_id', mergePlayerId);

      for (const m of oldMem || []) {
        await supabase.from('team_memberships').upsert(
          {
            season_id: m.season_id,
            category_id: m.category_id,
            team_id: m.team_id,
            player_id: keepPlayerId,
            role: m.role,
            source_sheet: m.source_sheet,
          },
          { onConflict: 'season_id,category_id,team_id,player_id' }
        );
      }
      await supabase.from('team_memberships').delete().eq('player_id', mergePlayerId);

      const { error: pErr } = await supabase
        .from('players')
        .update({ is_merged: true, merged_into_player_id: keepPlayerId })
        .eq('id', mergePlayerId);
      if (pErr) throw pErr;

      await supabase
        .from('duplicate_player_candidates')
        .update({ status: 'merged', resolved_at: new Date().toISOString() })
        .eq('id', dup.id);

      showToast('Player identities merged cleanly.');
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDismissDuplicate = async (dupId) => {
    if (!requireAdmin()) return;
    setBusy(true);
    try {
      const { error: err } = await supabase
        .from('duplicate_player_candidates')
        .update({ status: 'dismissed', resolved_at: new Date().toISOString() })
        .eq('id', dupId);
      if (err) throw err;
      showToast('Duplicate candidate dismissed.');
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCategory = async (cat) => {
    if (!requireAdmin()) return;
    setBusy(true);
    try {
      const { error: err } = await supabase
        .from('categories')
        .update({ is_active: !cat.is_active })
        .eq('id', cat.id);
      if (err) throw err;
      showToast(`${cat.name} category ${!cat.is_active ? 'activated' : 'deactivated'}.`);
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSeason = async (e) => {
    e.preventDefault();
    if (!requireAdmin() || !newSeasonName.trim()) return;
    setBusy(true);
    try {
      const slug = cleanSpaces(newSeasonName).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const { error: err } = await supabase.from('seasons').insert({
        name: cleanSpaces(newSeasonName),
        display_name: cleanSpaces(newSeasonName),
        slug,
        year: Number(newSeasonYear) || null,
        status: 'upcoming',
        is_all_time_eligible: true,
      });
      if (err) throw err;
      setNewSeasonName('');
      showToast('Season created.');
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTeam = async (e) => {
    e.preventDefault();
    if (!requireAdmin() || !newTeamName.trim()) return;
    setBusy(true);
    try {
      const slug = cleanSpaces(newTeamName).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const { error: err } = await supabase.from('teams').insert({
        name: cleanSpaces(newTeamName),
        slug,
        short_code: cleanSpaces(newTeamCode || newTeamName.slice(0, 3)).toUpperCase(),
      });
      if (err) throw err;
      setNewTeamName('');
      setNewTeamCode('');
      showToast('Team created.');
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames.includes('Raw Data') ? 'Raw Data' : workbook.SheetNames[0];
    const sheet = workbook.Sheets[firstSheetName];
    const jsonRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    const existingNames = new Set(players.map((p) => p.normalized_name));
    const newNames = new Set();
    const invalidDates = [];
    const previewRows = jsonRows.map((row, i) => {
      const rawDate = String(row.Date || row.date || '');
      const dateCheck = parseDateForPreview(rawDate);
      const playerName = cleanSpaces(row.Player || row.player || '');
      const norm = playerName.toLowerCase();
      if (norm && !existingNames.has(norm)) newNames.add(playerName);
      if (!dateCheck.valid) invalidDates.push({ row: i + 2, rawDate, reason: dateCheck.reason });
      return {
        rowNum: i + 2,
        rawDate,
        dateCheck,
        matchLabel: cleanSpaces(row.Match || row.match || ''),
        category: cleanSpaces(row.Category || row.category || ''),
        playerName,
        runs: row.Runs === '' ? null : Number(row.Runs),
        ballsFaced: row['Balls faced'] === '' ? null : Number(row['Balls faced']),
        fours: row.Fours === '' ? null : Number(row.Fours),
        sixes: row.Sixes === '' ? null : Number(row.Sixes),
        dismissed: cleanSpaces(row.Dismissed),
        overs: cleanSpaces(row['Overs bowled']),
        runsConceded: row['Runs conceded'] === '' ? null : Number(row['Runs conceded']),
        wickets: row.Wickets === '' ? null : Number(row.Wickets),
        catches: row.Catches === '' ? null : Number(row.Catches),
        runOuts: row['Run-outs'] === '' ? null : Number(row['Run-outs']),
        stumpings: row.Stumpings === '' ? null : Number(row.Stumpings),
        maidens: row.Maidens === '' ? null : Number(row.Maidens),
        extras: row.Extras === '' ? null : Number(row.Extras),
        rawPayload: row,
      };
    });

    setImportPreview({
      sheetName: firstSheetName,
      rows: previewRows,
      newPlayers: [...newNames],
      invalidDates,
    });
  };

  const handleCommitImport = async () => {
    if (!requireAdmin() || !importPreview) return;
    setBusy(true);
    try {
      const { data: batch, error: bErr } = await supabase
        .from('import_batches')
        .insert({
          file_name: importFileName,
          imported_by: session.user.email,
          total_rows: importPreview.rows.length,
          valid_rows: importPreview.rows.length - importPreview.invalidDates.length,
          flagged_rows: importPreview.invalidDates.length,
          status: 'completed',
          validation_summary: { sheet: importPreview.sheetName },
        })
        .select()
        .single();
      if (bErr) throw bErr;

      const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
      const seasonByName = new Map(seasons.map((s) => [s.name.toLowerCase(), s]));
      const playerByNorm = new Map(players.map((p) => [p.normalized_name, p]));

      for (const name of importPreview.newPlayers) {
        const norm = name.toLowerCase();
        if (!playerByNorm.has(norm)) {
          const { data: created } = await supabase
            .from('players')
            .insert({ full_name: name, normalized_name: norm, source_origin: 'historical_import' })
            .select()
            .single();
          if (created) playerByNorm.set(norm, created);
        }
      }

      const groups = new Map();
      for (const r of importPreview.rows) {
        const key = `${r.matchLabel}|${r.category}|${r.rawDate}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
      }

      for (const [, gRows] of groups.entries()) {
        const sample = gRows[0];
        let cat = catByName.get(sample.category.toLowerCase());
        if (!cat && sample.category) {
          const { data: cNew } = await supabase
            .from('categories')
            .insert({ name: sample.category, slug: sample.category.toLowerCase(), is_active: true })
            .select()
            .single();
          cat = cNew;
          if (cat) catByName.set(sample.category.toLowerCase(), cat);
        }

        let season = seasonByName.get(sample.matchLabel.toLowerCase());
        if (!season && sample.matchLabel) {
          const { data: sNew } = await supabase
            .from('seasons')
            .insert({
              name: sample.matchLabel,
              display_name: sample.matchLabel,
              slug: sample.matchLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
              year: sample.dateCheck.iso ? Number(sample.dateCheck.iso.slice(0, 4)) : null,
            })
            .select()
            .single();
          season = sNew;
          if (season) seasonByName.set(sample.matchLabel.toLowerCase(), season);
        }

        const { data: matchRow } = await supabase
          .from('matches')
          .insert({
            season_id: season.id,
            category_id: cat.id,
            title: `${season.display_name} ${cat.name} (${sample.rawDate || 'Imported'})`,
            raw_date: sample.rawDate,
            match_date: sample.dateCheck.iso,
            date_status: sample.dateCheck.status,
            match_type: 'historical_import',
          })
          .select()
          .single();

        const statPayload = gRows.map((r) => {
          const pl = playerByNorm.get(r.playerName.toLowerCase());
          const ballsBowled = parseOversToBalls(r.overs);
          return {
            import_batch_id: batch.id,
            match_id: matchRow.id,
            season_id: season.id,
            category_id: cat.id,
            player_id: pl.id,
            source_row_number: r.rowNum,
            raw_date: r.rawDate,
            raw_match_label: r.matchLabel,
            raw_category: r.category,
            raw_player_name: r.playerName,
            raw_payload: r.rawPayload,
            did_bat: r.runs !== null || r.ballsFaced !== null || r.dismissed !== '',
            runs: r.runs,
            balls_faced: r.ballsFaced,
            fours: r.fours,
            sixes: r.sixes,
            dismissed: r.dismissed === '' ? null : r.dismissed.toLowerCase() === 'yes',
            dismissed_raw: r.dismissed || null,
            did_bowl: (ballsBowled !== null && ballsBowled > 0) || r.runsConceded !== null || r.wickets !== null,
            overs_bowled_raw: r.overs || null,
            balls_bowled: ballsBowled,
            runs_conceded: r.runsConceded,
            wickets: r.wickets,
            catches: r.catches,
            run_outs: r.runOuts,
            stumpings: r.stumpings,
            maidens: r.maidens,
            extras: r.extras,
            has_flag: !r.dateCheck.valid,
            flag_reasons: r.dateCheck.valid ? [] : ['invalid_date'],
            is_verified: r.dateCheck.valid,
          };
        });

        await supabase.from('player_match_stats').insert(statPayload);
      }

      setImportPreview(null);
      setImportFileName('');
      showToast(`Imported ${importPreview.rows.length} rows into Supabase.`);
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStat = async (statId) => {
    if (!requireAdmin()) return;
    setBusy(true);
    try {
      const toNum = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
      const { error: err } = await supabase
        .from('player_match_stats')
        .update({
          runs: toNum(editDraft.runs),
          balls_faced: toNum(editDraft.balls_faced),
          fours: toNum(editDraft.fours),
          sixes: toNum(editDraft.sixes),
          overs_bowled_raw: editDraft.overs_bowled_raw || null,
          balls_bowled: parseOversToBalls(editDraft.overs_bowled_raw),
          runs_conceded: toNum(editDraft.runs_conceded),
          wickets: toNum(editDraft.wickets),
          catches: toNum(editDraft.catches),
          run_outs: toNum(editDraft.run_outs),
          stumpings: toNum(editDraft.stumpings),
          team_id: editDraft.team_id || null,
          is_verified: true,
        })
        .eq('id', statId);
      if (err) throw err;
      setEditingStatId(null);
      setMobileEditStat(null);
      showToast('Match stat record updated.');
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const filteredFlags = useMemo(() => {
    return flags.filter((f) => flagTypeFilter === 'all' || f.flag_type === flagTypeFilter);
  }, [flags, flagTypeFilter]);

  const valTotalPages = Math.max(1, Math.ceil(filteredFlags.length / PAGE_SIZE));
  const safeValPage = Math.min(valPage, valTotalPages - 1);
  const pagedFlags = useMemo(
    () => filteredFlags.slice(safeValPage * PAGE_SIZE, (safeValPage + 1) * PAGE_SIZE),
    [filteredFlags, safeValPage]
  );

  const flagTypeCounts = useMemo(() => {
    const counts = { all: flags.filter((f) => f.status === 'open').length };
    for (const f of flags) {
      if (f.status === 'open') {
        counts[f.flag_type] = (counts[f.flag_type] || 0) + 1;
      }
    }
    return counts;
  }, [flags]);

  const { pendingDuplicates, historyDuplicates } = useMemo(() => {
    const pending = [];
    const history = [];
    for (const d of duplicates) {
      if (d.status === 'pending') pending.push(d);
      else history.push(d);
    }
    return { pendingDuplicates: pending, historyDuplicates: history };
  }, [duplicates]);

  const displayedDuplicates = dupFilter === 'pending' ? pendingDuplicates : historyDuplicates;

  const filteredStatRows = useMemo(() => {
    const q = statSearch.trim().toLowerCase();
    return stats.filter((s) => {
      const pName = maps.playersMap.get(s.player_id)?.full_name || s.raw_player_name || '';
      const mTitle = maps.matchesMap.get(s.match_id)?.title || '';
      if (!q) return true;
      return pName.toLowerCase().includes(q) || mTitle.toLowerCase().includes(q) || (s.raw_date || '').includes(q);
    });
  }, [stats, statSearch, maps]);

  const statTotalPages = Math.max(1, Math.ceil(filteredStatRows.length / PAGE_SIZE));
  const safeStatPage = Math.min(statPage, statTotalPages - 1);
  const pagedStatRows = useMemo(
    () => filteredStatRows.slice(safeStatPage * PAGE_SIZE, (safeStatPage + 1) * PAGE_SIZE),
    [filteredStatRows, safeStatPage]
  );

  const previewRowsToDisplay = useMemo(() => {
    if (!importPreview) return [];
    const base = showFlaggedOnly
      ? importPreview.rows.filter((r) => !r.dateCheck.valid)
      : importPreview.rows;
    return base.slice(0, showFlaggedOnly ? 100 : 25);
  }, [importPreview, showFlaggedOnly]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  return (
    <div className="space-y-6 animate-fade-up">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 animate-fade-up ${
            toast.type === 'error' ? 'bg-rose-900 text-white' : 'bg-brand text-white border border-line'
          }`}
        >
          {toast.type === 'error' ? <XCircle className="w-4 h-4 text-rose-300" /> : <CheckCircle2 className="w-4 h-4 text-accent" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header + Auth Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-accent-text">
            Administration &amp; Data Governance
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink tracking-tight mt-0.5">
            Settings &amp; Admin Control Panel
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Protected by Supabase Auth &amp; Row Level Security. Public visitors have read-only access; authenticated admins can edit &amp; import.
          </p>
        </div>

        {session ? (
          <div className="analytics-card px-4 py-3 flex items-center gap-3 bg-accent/10 border-accent/30">
            <ShieldCheck className="w-5 h-5 text-accent-text shrink-0" />
            <div className="text-sm">
              <div className="font-semibold text-ink">Admin Authenticated</div>
              <div className="text-xs text-accent-text">{session.user.email}</div>
            </div>
            <button
              onClick={handleSignOut}
              className="ml-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:bg-surface-hover transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setAuthMsg(null);
              setAuthModalOpen(true);
            }}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold shadow-sm transition-colors self-start lg:self-auto"
          >
            <Lock className="w-4 h-4" />
            <span>Admin Sign In</span>
          </button>
        )}
      </div>

      {/* Persistent Read-Only Banner when signed out */}
      {!session && (
        <div className="analytics-card p-4 bg-amber-50/70 dark:bg-amber-500/10 border-amber-200/80 dark:border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-900 dark:text-amber-200">
          <div className="flex items-start sm:items-center gap-2.5">
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>Read-Only Mode:</strong> You can inspect validation flags, duplicate candidates, and historical records. Sign in as an Admin to edit, merge, or import data.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAuthMsg(null);
              setAuthModalOpen(true);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-surface border border-amber-300 dark:border-amber-500/40 text-xs font-semibold text-ink hover:bg-surface-hover transition-colors shrink-0 self-start sm:self-auto"
          >
            Sign In
          </button>
        </div>
      )}

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {ADMIN_TABS.map((t) => {
          const Icon = t.icon;
          const badge =
            t.id === 'validation' ? openFlagsCount : t.id === 'duplicates' ? pendingDuplicatesCount : null;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition-all ${
                tab === t.id
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
              {badge !== null && badge > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500 text-white">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Validation Report */}
      {tab === 'validation' && (
        <div className="space-y-4">
          <div className="analytics-card p-4 bg-amber-50/70 dark:bg-amber-500/10 border-amber-200/80 dark:border-amber-500/30 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200">
            <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong>Historical Traceability Guarantee:</strong> Invalid dates (such as <code className="font-mono">2022-26-22</code> across 900 rows in SPL-8 and SKM-1) and ambiguous records (like Rita Mehta appearing in Male SPL-7) were preserved from your Excel sheet without silent modification. Use the filters below to inspect or bulk-ignore flags.
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: `All Open (${flagTypeCounts.all || 0})` },
                { id: 'invalid_date', label: `Invalid Dates (${flagTypeCounts.invalid_date || 0})` },
                { id: 'short_name', label: `Short Names (${flagTypeCounts.short_name || 0})` },
                { id: 'non_standard_date', label: `Date Format (${flagTypeCounts.non_standard_date || 0})` },
                { id: 'category_mismatch', label: `Category (${flagTypeCounts.category_mismatch || 0})` },
                { id: 'ambiguous_match_label', label: `Match Label (${flagTypeCounts.ambiguous_match_label || 0})` },
              ].map((ft) => (
                <button
                  key={ft.id}
                  onClick={() => {
                    setFlagTypeFilter(ft.id);
                    setValPage(0);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                    flagTypeFilter === ft.id
                      ? 'bg-accent text-accent-contrast'
                      : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover'
                  }`}
                >
                  {ft.label}
                </button>
              ))}
            </div>

            {session && openFlagsCount > 0 && (
              <button
                disabled={busy}
                onClick={() => handleBulkIgnoreVisible(flagTypeFilter)}
                className="px-3.5 py-1.5 rounded-lg bg-surface-muted hover:bg-surface-hover border border-line text-ink text-xs sm:text-sm font-medium transition-colors"
              >
                Bulk Ignore {flagTypeFilter === 'all' ? 'All Open' : flagTypeFilter}
              </button>
            )}
          </div>

          <div className="analytics-card overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-display font-bold text-ink">
                Data Quality Flags ({filteredFlags.length} matching, {openFlagsCount} open)
              </h3>
              <span className="text-xs text-ink-muted tabular-nums">
                Page {safeValPage + 1} of {valTotalPages}
              </span>
            </div>

            {/* Mobile Validation Cards (< md) */}
            <div className="md:hidden divide-y divide-line">
              {pagedFlags.length === 0 ? (
                <div className="p-6 text-center text-sm text-ink-muted">No flags match this filter.</div>
              ) : (
                pagedFlags.map((f) => (
                  <div key={f.id} className="p-4 space-y-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-semibold uppercase ${
                          f.severity === 'error'
                            ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
                            : f.severity === 'warning'
                            ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                            : 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30'
                        }`}
                      >
                        {f.flag_type}
                      </span>
                      <span className={`text-xs font-semibold ${f.status === 'open' ? 'text-amber-600 dark:text-amber-400' : 'text-accent-text'}`}>
                        {f.status}
                      </span>
                    </div>
                    <div>
                      <div className="font-semibold text-ink">{maps.playersMap.get(f.player_id)?.full_name || '—'}</div>
                      <div className="text-xs text-ink-muted truncate">{maps.matchesMap.get(f.match_id)?.title}</div>
                    </div>
                    <div className="text-xs text-ink-muted">
                      Raw: <code className="font-mono text-ink">{f.raw_value}</code> • {f.description}
                    </div>
                    {f.status === 'open' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {f.flag_type === 'invalid_date' && (
                          <input
                            type="date"
                            value={dateFixes[f.id] || ''}
                            onChange={(e) => setDateFixes((d) => ({ ...d, [f.id]: e.target.value }))}
                            className="h-9 px-2.5 border border-line bg-surface rounded-lg text-xs text-ink"
                          />
                        )}
                        <button
                          disabled={busy}
                          onClick={() => handleResolveFlag(f, 'resolved')}
                          className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-medium transition-colors"
                        >
                          Resolve
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => handleResolveFlag(f, 'ignored')}
                          className="px-3 py-1.5 rounded-lg bg-surface-muted hover:bg-surface-hover border border-line text-ink text-xs font-medium transition-colors"
                        >
                          Ignore
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Desktop Validation Table (md+) */}
            <div className="hidden md:block overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-ink-muted border-b border-line sticky top-0 text-xs">
                  <tr>
                    <th className="py-3 px-4 text-left">Type</th>
                    <th className="py-3 px-3 text-left">Player / Match</th>
                    <th className="py-3 px-3 text-left">Raw Value</th>
                    <th className="py-3 px-3 text-left">Description</th>
                    <th className="py-3 px-3 text-left">Status</th>
                    <th className="py-3 px-4 text-right">Admin Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {pagedFlags.map((f) => (
                    <tr key={f.id} className="hover:bg-surface-hover transition-colors">
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-semibold uppercase ${
                            f.severity === 'error'
                              ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
                              : f.severity === 'warning'
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                              : 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30'
                          }`}
                        >
                          {f.flag_type}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-ink">
                          {maps.playersMap.get(f.player_id)?.full_name || '—'}
                        </div>
                        <div className="text-xs text-ink-muted truncate max-w-[220px]">
                          {maps.matchesMap.get(f.match_id)?.title}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-ink">{f.raw_value}</td>
                      <td className="py-3 px-3 text-ink-muted max-w-xs">{f.description}</td>
                      <td className="py-3 px-3">
                        <span className={`text-xs font-semibold ${f.status === 'open' ? 'text-amber-600 dark:text-amber-400' : 'text-accent-text'}`}>
                          {f.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {f.status === 'open' && (
                          <div className="inline-flex items-center gap-2">
                            {f.flag_type === 'invalid_date' && (
                              <input
                                type="date"
                                value={dateFixes[f.id] || ''}
                                onChange={(e) => setDateFixes((d) => ({ ...d, [f.id]: e.target.value }))}
                                className="px-2 py-1 border border-line bg-surface rounded-lg text-xs"
                              />
                            )}
                            <button
                              disabled={busy}
                              onClick={() => handleResolveFlag(f, 'resolved')}
                              className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-medium transition-colors"
                            >
                              Resolve
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => handleResolveFlag(f, 'ignored')}
                              className="px-3 py-1.5 rounded-lg bg-surface-muted hover:bg-surface-hover border border-line text-ink text-xs font-medium transition-colors"
                            >
                              Ignore
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {valTotalPages > 1 && (
              <div className="px-5 py-3 border-t border-line bg-surface-muted/60 flex items-center justify-between text-xs">
                <span className="text-ink-muted tabular-nums">
                  Showing {safeValPage * PAGE_SIZE + 1}–{Math.min((safeValPage + 1) * PAGE_SIZE, filteredFlags.length)} of {filteredFlags.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeValPage === 0}
                    onClick={() => setValPage((p) => Math.max(0, p - 1))}
                    className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-ink disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeValPage >= valTotalPages - 1}
                    onClick={() => setValPage((p) => Math.min(valTotalPages - 1, p + 1))}
                    className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-ink disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Duplicate Player Review */}
      {tab === 'duplicates' && (
        <div className="space-y-4">
          <div className="analytics-card p-4 bg-sky-50/70 dark:bg-sky-500/10 border-sky-200/70 dark:border-sky-500/30 text-sm text-sky-900 dark:text-sky-200">
            Detected spelling &amp; abbreviated name variants across Raw Data and Roster sheets. Choose which canonical profile to keep before merging records.
          </div>

          {/* Pending vs History Filter */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDupFilter('pending')}
              className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                dupFilter === 'pending'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover'
              }`}
            >
              Pending ({pendingDuplicates.length})
            </button>
            <button
              type="button"
              onClick={() => setDupFilter('history')}
              className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                dupFilter === 'history'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'bg-surface border border-line text-ink-muted hover:text-ink hover:bg-surface-hover'
              }`}
            >
              History ({historyDuplicates.length})
            </button>
          </div>

          {displayedDuplicates.length === 0 ? (
            <div className="analytics-card p-8 text-center text-sm text-ink-muted">
              {dupFilter === 'pending'
                ? 'No pending duplicate player candidates.'
                : 'No resolved duplicate history records yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {displayedDuplicates.map((d) => {
              const pA = maps.playersMap.get(d.player_a_id);
              const pB = maps.playersMap.get(d.player_b_id);
              return (
                <div key={d.id} className="analytics-card p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Similarity: {Math.round(Number(d.similarity_score || 0) * 100)}%
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded text-xs font-semibold uppercase ${
                        d.status === 'pending'
                          ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                          : 'bg-accent/15 text-accent-text border border-accent/30'
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                  <p className="text-sm text-ink-muted">{d.reason}</p>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="p-3 rounded-xl bg-surface-muted border border-line">
                      <div className="font-bold text-ink">{pA?.full_name || 'Merged'}</div>
                      <div className="text-xs text-ink-muted">{pA?.source_origin}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-muted border border-line">
                      <div className="font-bold text-ink">{pB?.full_name || 'Merged'}</div>
                      <div className="text-xs text-ink-muted">{pB?.source_origin}</div>
                    </div>
                  </div>

                  {d.status === 'pending' && pA && pB && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        disabled={busy}
                        onClick={() => handleMergePlayers(d, pA.id, pB.id)}
                        className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-medium transition-colors"
                      >
                        Keep "{pA.full_name}"
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => handleMergePlayers(d, pB.id, pA.id)}
                        className="px-3 py-1.5 rounded-lg bg-brand hover:bg-brand/90 text-white text-xs font-medium transition-colors"
                      >
                        Keep "{pB.full_name}"
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => handleDismissDuplicate(d.id)}
                        className="ml-auto px-3 py-1.5 rounded-lg bg-surface-muted hover:bg-surface-hover border border-line text-ink text-xs font-medium transition-colors"
                      >
                        Not Same Person
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Excel / CSV Import Wizard */}
      {tab === 'import' && (
        <div className="space-y-5">
          <div className="analytics-card p-6">
            <h3 className="text-base font-display font-bold text-ink">
              Import Tournament Excel (.xlsx) or CSV File
            </h3>
            <p className="text-sm text-ink-muted mt-1">
              Upload a workbook to inspect an automated preview, validation report, and new player check before committing to Supabase.
            </p>
            <label className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              <span>Choose .xlsx or .csv file</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          {importPreview && (
            <div className="analytics-card p-5 space-y-4 animate-fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-display font-bold text-base text-ink">
                    Preview: {importFileName} (Sheet: {importPreview.sheetName})
                  </h4>
                  <p className="text-sm text-ink-muted">
                    {importPreview.rows.length} rows • {importPreview.newPlayers.length} new players • {importPreview.invalidDates.length} invalid dates flagged
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-muted border border-line text-xs font-semibold text-ink cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showFlaggedOnly}
                      onChange={(e) => setShowFlaggedOnly(e.target.checked)}
                      className="rounded border-line accent-current text-accent-text"
                    />
                    <span>Show Flagged Only ({importPreview.invalidDates.length})</span>
                  </label>
                  <button
                    disabled={busy}
                    onClick={handleCommitImport}
                    className="px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold transition-colors"
                  >
                    Confirm &amp; Migrate to Supabase
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-80 border border-line rounded-xl">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-ink-muted sticky top-0 text-xs border-b border-line">
                    <tr>
                      <th className="py-2.5 px-3 text-left">Row</th>
                      <th className="py-2.5 px-3 text-left">Date</th>
                      <th className="py-2.5 px-3 text-left">Match</th>
                      <th className="py-2.5 px-3 text-left">Category</th>
                      <th className="py-2.5 px-3 text-left">Player</th>
                      <th className="py-2.5 px-3 text-right">Runs</th>
                      <th className="py-2.5 px-3 text-right">Wkts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {previewRowsToDisplay.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-sm text-ink-muted">
                          {showFlaggedOnly ? 'No flagged rows in this import!' : 'No rows found.'}
                        </td>
                      </tr>
                    ) : (
                      previewRowsToDisplay.map((r) => (
                        <tr key={r.rowNum} className="hover:bg-surface-hover transition-colors">
                          <td className="py-2 px-3 font-mono text-ink-muted">{r.rowNum}</td>
                          <td className={`py-2 px-3 ${!r.dateCheck.valid ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-ink'}`}>{r.rawDate}</td>
                          <td className="py-2 px-3 text-ink">{r.matchLabel}</td>
                          <td className="py-2 px-3 text-ink">{r.category}</td>
                          <td className="py-2 px-3 font-medium text-ink">{r.playerName}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-ink">{r.runs ?? '—'}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-ink">{r.wickets ?? '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Historical Match Stats Editor */}
      {tab === 'stats-editor' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={statSearch}
              onChange={(e) => {
                setStatSearch(e.target.value);
                setStatPage(0);
              }}
              placeholder="Search player, match, or raw date to edit..."
              className="h-10 w-full max-w-md px-3.5 bg-surface border border-line rounded-xl text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            />
            <span className="text-xs text-ink-muted tabular-nums">
              {filteredStatRows.length} matching records • Page {safeStatPage + 1} of {statTotalPages}
            </span>
          </div>

          <div className="analytics-card overflow-hidden">
            {/* Mobile Edit Cards (< md) */}
            <div className="md:hidden divide-y divide-line">
              {pagedStatRows.length === 0 ? (
                <div className="p-6 text-center text-sm text-ink-muted">No match stats match your search.</div>
              ) : (
                pagedStatRows.map((s) => {
                  const pName = maps.playersMap.get(s.player_id)?.full_name || s.raw_player_name;
                  const mTitle = maps.matchesMap.get(s.match_id)?.title || '';
                  return (
                    <div key={s.id} className="p-4 space-y-2.5 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-ink truncate">{pName}</div>
                          <div className="text-xs text-ink-muted truncate">{mTitle} ({s.raw_date})</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditDraft(s);
                            setMobileEditStat(s);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-surface-muted hover:bg-surface-hover border border-line text-ink text-xs font-semibold shrink-0"
                        >
                          Edit
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-xs bg-surface-muted p-2.5 rounded-xl border border-line tabular-nums">
                        <div>
                          <div className="text-ink-muted">Runs</div>
                          <div className="font-bold text-ink">{s.runs ?? '—'} ({s.balls_faced ?? '—'})</div>
                        </div>
                        <div>
                          <div className="text-ink-muted">4s / 6s</div>
                          <div className="font-semibold text-ink">{s.fours ?? 0} / {s.sixes ?? 0}</div>
                        </div>
                        <div>
                          <div className="text-ink-muted">Bowl</div>
                          <div className="font-semibold text-ink">{s.overs_bowled_raw ?? '—'} • {s.wickets ?? 0}/{s.runs_conceded ?? 0}</div>
                        </div>
                        <div>
                          <div className="text-ink-muted">Catches</div>
                          <div className="font-semibold text-ink">{s.catches ?? '—'}</div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Stats Editor Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-ink-muted border-b border-line text-xs">
                  <tr>
                    <th className="py-3 px-3 text-left">Player</th>
                    <th className="py-3 px-3 text-left">Match / Date</th>
                    <th className="py-3 px-2 text-right">Runs</th>
                    <th className="py-3 px-2 text-right">BF</th>
                    <th className="py-3 px-2 text-right">4s</th>
                    <th className="py-3 px-2 text-right">6s</th>
                    <th className="py-3 px-2 text-right">Overs</th>
                    <th className="py-3 px-2 text-right">RC</th>
                    <th className="py-3 px-2 text-right">Wkts</th>
                    <th className="py-3 px-2 text-right">Catches</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {pagedStatRows.map((s) => {
                    const isEd = editingStatId === s.id;
                    const pName = maps.playersMap.get(s.player_id)?.full_name || s.raw_player_name;
                    const mTitle = maps.matchesMap.get(s.match_id)?.title || '';
                    return (
                      <tr key={s.id} className="hover:bg-surface-hover transition-colors">
                        <td className="py-2.5 px-3 font-medium text-ink">{pName}</td>
                        <td className="py-2.5 px-3 text-ink-muted max-w-[220px] truncate">{mTitle} ({s.raw_date})</td>
                        {isEd ? (
                          <>
                            <td className="py-2 px-1 text-right"><input type="number" className="w-14 px-1.5 py-1 border border-line bg-surface rounded text-right" value={editDraft.runs ?? ''} onChange={(e) => setEditDraft({ ...editDraft, runs: e.target.value })} /></td>
                            <td className="py-2 px-1 text-right"><input type="number" className="w-14 px-1.5 py-1 border border-line bg-surface rounded text-right" value={editDraft.balls_faced ?? ''} onChange={(e) => setEditDraft({ ...editDraft, balls_faced: e.target.value })} /></td>
                            <td className="py-2 px-1 text-right"><input type="number" className="w-12 px-1.5 py-1 border border-line bg-surface rounded text-right" value={editDraft.fours ?? ''} onChange={(e) => setEditDraft({ ...editDraft, fours: e.target.value })} /></td>
                            <td className="py-2 px-1 text-right"><input type="number" className="w-12 px-1.5 py-1 border border-line bg-surface rounded text-right" value={editDraft.sixes ?? ''} onChange={(e) => setEditDraft({ ...editDraft, sixes: e.target.value })} /></td>
                            <td className="py-2 px-1 text-right"><input type="text" className="w-14 px-1.5 py-1 border border-line bg-surface rounded text-right" value={editDraft.overs_bowled_raw ?? ''} onChange={(e) => setEditDraft({ ...editDraft, overs_bowled_raw: e.target.value })} /></td>
                            <td className="py-2 px-1 text-right"><input type="number" className="w-14 px-1.5 py-1 border border-line bg-surface rounded text-right" value={editDraft.runs_conceded ?? ''} onChange={(e) => setEditDraft({ ...editDraft, runs_conceded: e.target.value })} /></td>
                            <td className="py-2 px-1 text-right"><input type="number" className="w-12 px-1.5 py-1 border border-line bg-surface rounded text-right" value={editDraft.wickets ?? ''} onChange={(e) => setEditDraft({ ...editDraft, wickets: e.target.value })} /></td>
                            <td className="py-2 px-1 text-right"><input type="number" className="w-12 px-1.5 py-1 border border-line bg-surface rounded text-right" value={editDraft.catches ?? ''} onChange={(e) => setEditDraft({ ...editDraft, catches: e.target.value })} /></td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <button onClick={() => handleSaveStat(s.id)} className="px-2.5 py-1 rounded bg-accent hover:bg-accent-hover text-accent-contrast text-xs mr-1 transition-colors"><Save className="w-3.5 h-3.5 inline" /></button>
                              <button onClick={() => setEditingStatId(null)} className="px-2.5 py-1 rounded bg-surface-muted border border-line text-ink text-xs">Cancel</button>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-2.5 px-2 text-right tabular-nums text-ink">{s.runs ?? '—'}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">{s.balls_faced ?? '—'}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">{s.fours ?? '—'}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">{s.sixes ?? '—'}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">{s.overs_bowled_raw ?? '—'}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">{s.runs_conceded ?? '—'}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-ink">{s.wickets ?? '—'}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-ink-muted">{s.catches ?? '—'}</td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                onClick={() => {
                                  setEditingStatId(s.id);
                                  setEditDraft(s);
                                }}
                                className="px-3 py-1 rounded-lg bg-surface-muted hover:bg-surface-hover border border-line text-ink text-xs font-medium transition-colors"
                              >
                                Edit
                              </button>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {statTotalPages > 1 && (
              <div className="px-5 py-3 border-t border-line bg-surface-muted/60 flex items-center justify-between text-xs">
                <span className="text-ink-muted tabular-nums">
                  Showing {safeStatPage * PAGE_SIZE + 1}–{Math.min((safeStatPage + 1) * PAGE_SIZE, filteredStatRows.length)} of {filteredStatRows.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeStatPage === 0}
                    onClick={() => setStatPage((p) => Math.max(0, p - 1))}
                    className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-ink disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeStatPage >= statTotalPages - 1}
                    onClick={() => setStatPage((p) => Math.min(statTotalPages - 1, p + 1))}
                    className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-ink disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Manage Categories, Seasons, Teams & Roles */}
      {tab === 'manage' && (
        <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="analytics-card p-5 space-y-3">
            <h3 className="text-base font-display font-bold text-ink">Cricket Categories</h3>
            <p className="text-sm text-ink-muted">Activate Kids division once Kids tournament data is ready.</p>
            <div className="space-y-2.5">
              {categories.map((c) => (
                <div key={c.id} className="p-3.5 rounded-xl bg-surface-muted border border-line flex items-center justify-between gap-2">
                  <div>
                    <CategoryPill category={c.name} />
                    <div className="text-xs text-ink-muted mt-1">{c.description}</div>
                  </div>
                  <button
                    disabled={busy}
                    onClick={() => handleToggleCategory(c)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                      c.is_active ? 'bg-accent hover:bg-accent-hover text-accent-contrast' : 'bg-surface border border-line text-ink-muted'
                    }`}
                  >
                    {c.is_active ? 'Active' : 'Inactive'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="analytics-card p-5 space-y-3">
            <h3 className="text-base font-display font-bold text-ink">Seasons ({seasons.length})</h3>
            <form onSubmit={handleAddSeason} className="flex gap-2">
              <input
                type="text"
                value={newSeasonName}
                onChange={(e) => setNewSeasonName(e.target.value)}
                placeholder="Season name (e.g. SKM-3)"
                className="flex-1 h-9 px-3 bg-surface-muted border border-line rounded-lg text-sm text-ink"
              />
              <input
                type="number"
                value={newSeasonYear}
                onChange={(e) => setNewSeasonYear(e.target.value)}
                className="w-20 h-9 px-2.5 bg-surface-muted border border-line rounded-lg text-sm text-ink"
              />
              <button type="submit" disabled={busy} className="h-9 px-3 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-medium transition-colors">
                <Plus className="w-4 h-4" />
              </button>
            </form>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {seasons.map((s) => (
                <div key={s.id} className="px-3.5 py-2.5 rounded-lg bg-surface-muted border border-line flex justify-between text-sm">
                  <span className="font-medium text-ink">{s.display_name}</span>
                  <span className="text-ink-muted">{s.year}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="analytics-card p-5 space-y-3">
            <h3 className="text-base font-display font-bold text-ink">Teams ({teams.length})</h3>
            <form onSubmit={handleAddTeam} className="flex gap-2">
              <input
                type="text"
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="Team name"
                className="flex-1 h-9 px-3 bg-surface-muted border border-line rounded-lg text-sm text-ink"
              />
              <input
                type="text"
                value={newTeamCode}
                onChange={(e) => setNewTeamCode(e.target.value)}
                placeholder="Code"
                className="w-16 h-9 px-2.5 bg-surface-muted border border-line rounded-lg text-sm text-ink"
              />
              <button type="submit" disabled={busy} className="h-9 px-3 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-medium transition-colors">
                <Plus className="w-4 h-4" />
              </button>
            </form>
            <div className="space-y-1.5">
              {teams.map((t) => (
                <div key={t.id} className="px-3.5 py-2.5 rounded-lg bg-surface-muted border border-line flex justify-between text-sm">
                  <span className="font-medium text-ink">{t.name}</span>
                  <span className="font-mono text-ink-muted">{t.short_code}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Scorer & Admin Role Management */}
        <div className="analytics-card p-5 space-y-3">
          <h3 className="text-base font-display font-bold text-ink">
            Admin &amp; Scorer Permissions ({userRoles.length})
          </h3>
          <p className="text-sm text-ink-muted">
            Assign Scorer or Admin permissions by email. Public viewers have read-only access to live scores and statistics.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!requireAdmin() || !newRoleEmail.trim()) return;
              setBusy(true);
              try {
                const { error: rErr } = await supabase
                  .from('user_roles')
                  .upsert({ email: newRoleEmail.trim().toLowerCase(), role: newRoleType }, { onConflict: 'email' });
                if (rErr) throw rErr;
                setNewRoleEmail('');
                showToast('Role assigned.');
                await reload();
              } catch (err) {
                showToast(err.message, 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              type="email"
              required
              value={newRoleEmail}
              onChange={(e) => setNewRoleEmail(e.target.value)}
              placeholder="scorer@example.com"
              className="flex-1 min-w-[200px] h-9 px-3 bg-surface-muted border border-line rounded-lg text-sm text-ink"
            />
            <select
              value={newRoleType}
              onChange={(e) => setNewRoleType(e.target.value)}
              className="h-9 px-3 bg-surface-muted border border-line rounded-lg text-sm text-ink"
            >
              <option value="scorer">Scorer</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" disabled={busy} className="h-9 px-4 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold transition-colors">
              Assign Role
            </button>
          </form>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {userRoles.map((ur) => (
              <div key={ur.id} className="px-3.5 py-2.5 rounded-lg bg-surface-muted border border-line flex items-center justify-between text-sm">
                <span className="truncate text-ink">{ur.email}</span>
                <span className="px-2 py-0.5 rounded bg-accent/15 text-accent-text text-xs font-bold uppercase">
                  {ur.role}
                </span>
              </div>
            ))}
          </div>
        </div>
        </div>
      )}

      {/* TAB 6: Import History & Dashboard Spec Notes */}
      {tab === 'history' && (
        <div className="space-y-5">
          <div className="analytics-card overflow-hidden">
            <div className="px-5 py-4 border-b border-line">
              <h3 className="text-base font-display font-bold text-ink">Import Batch Audit Log</h3>
            </div>
            <div className="divide-y divide-line">
              {importBatches.map((b) => (
                <div key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <div className="font-bold text-ink">{b.file_name}</div>
                    <div className="text-xs text-ink-muted mt-0.5">
                      Imported by {b.imported_by} • {new Date(b.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 tabular-nums text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-surface-muted border border-line font-medium text-ink">{b.total_rows} total</span>
                    <span className="px-2.5 py-1 rounded-lg bg-accent/15 text-accent-text font-medium">{b.valid_rows} valid</span>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium">{b.flagged_rows} flagged</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="analytics-card p-5 space-y-2 text-sm text-ink-muted">
            <h4 className="font-display font-bold text-base text-ink">
              Google Apps Script Dashboard Notes &amp; Calculation Reference
            </h4>
            <p>
              Standard cricket calculations implemented from the workbook schema: Batting Average (<code className="font-mono">Runs / Dismissals</code>), Strike Rate (<code className="font-mono">(Runs / Balls Faced) * 100</code>), Cricket Overs Notation (<code className="font-mono">1.4 = 10 balls</code>), Economy Rate (<code className="font-mono">Runs Conceded / (Balls Bowled / 6)</code>), Bowling Average (<code className="font-mono">Runs Conceded / Wickets</code>), and Best Bowling Figures.
            </p>
          </div>
        </div>
      )}

      {/* ADMIN SIGN-IN MODAL */}
      {authModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="analytics-card w-full max-w-sm p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-accent-text" />
                  <h2 className="text-lg font-display font-bold text-ink">Admin Sign In</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-ink-muted">
                Sign in with an authorized Admin or Scorer account to edit stats, manage squads, and score matches live.
              </p>
              <form onSubmit={handleAuth} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="admin@example.com"
                    className="w-full h-10 px-3 bg-surface border border-line rounded-xl text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full h-10 px-3 bg-surface border border-line rounded-xl text-sm text-ink"
                  />
                </div>
                {authMsg && <div className="text-xs text-rose-600 dark:text-rose-400">{authMsg}</div>}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink text-sm font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold disabled:opacity-50 transition-colors"
                  >
                    {busy ? 'Signing in...' : 'Sign In'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* MOBILE EDIT MATCH STAT MODAL */}
      {mobileEditStat && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in">
            <div className="analytics-card w-full sm:max-w-md p-6 space-y-4 shadow-2xl rounded-b-none sm:rounded-xl max-h-[88vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-lg font-display font-bold text-ink truncate">
                    {maps.playersMap.get(mobileEditStat.player_id)?.full_name || mobileEditStat.raw_player_name}
                  </h2>
                  <p className="text-xs text-ink-muted truncate">
                    {maps.matchesMap.get(mobileEditStat.match_id)?.title} ({mobileEditStat.raw_date})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileEditStat(null)}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Runs</label>
                  <input type="number" className="w-full h-10 px-3 border border-line bg-surface rounded-xl text-ink" value={editDraft.runs ?? ''} onChange={(e) => setEditDraft({ ...editDraft, runs: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Balls Faced</label>
                  <input type="number" className="w-full h-10 px-3 border border-line bg-surface rounded-xl text-ink" value={editDraft.balls_faced ?? ''} onChange={(e) => setEditDraft({ ...editDraft, balls_faced: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Fours</label>
                  <input type="number" className="w-full h-10 px-3 border border-line bg-surface rounded-xl text-ink" value={editDraft.fours ?? ''} onChange={(e) => setEditDraft({ ...editDraft, fours: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Sixes</label>
                  <input type="number" className="w-full h-10 px-3 border border-line bg-surface rounded-xl text-ink" value={editDraft.sixes ?? ''} onChange={(e) => setEditDraft({ ...editDraft, sixes: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Overs</label>
                  <input type="text" className="w-full h-10 px-3 border border-line bg-surface rounded-xl text-ink" value={editDraft.overs_bowled_raw ?? ''} onChange={(e) => setEditDraft({ ...editDraft, overs_bowled_raw: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Runs Conceded</label>
                  <input type="number" className="w-full h-10 px-3 border border-line bg-surface rounded-xl text-ink" value={editDraft.runs_conceded ?? ''} onChange={(e) => setEditDraft({ ...editDraft, runs_conceded: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Wickets</label>
                  <input type="number" className="w-full h-10 px-3 border border-line bg-surface rounded-xl text-ink" value={editDraft.wickets ?? ''} onChange={(e) => setEditDraft({ ...editDraft, wickets: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Catches</label>
                  <input type="number" className="w-full h-10 px-3 border border-line bg-surface rounded-xl text-ink" value={editDraft.catches ?? ''} onChange={(e) => setEditDraft({ ...editDraft, catches: e.target.value })} />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMobileEditStat(null)}
                  className="px-4 py-2 rounded-xl bg-surface-muted border border-line text-ink text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveStat(mobileEditStat.id)}
                  className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" /> Save
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
