import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function getPgConfig() {
  if (process.env.DATABASE_URL) {
    return {
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    };
  }
  return {
    host: process.env.PGHOST || 'db.qukvmsqcldlkriipbocu.supabase.co',
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || '',
    database: process.env.PGDATABASE || 'postgres',
    ssl: { rejectUnauthorized: false },
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

function cleanSpaces(str) {
  return (str || '').trim().replace(/\s+/g, ' ');
}

function toSlug(str) {
  return cleanSpaces(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function parseIntOrNull(val) {
  const s = cleanSpaces(val);
  if (s === '') return null;
  const n = Number(s);
  return Number.isInteger(n) ? n : null;
}

function parseOversToBalls(val) {
  const s = cleanSpaces(val);
  if (s === '') return null;
  const parts = s.split('.');
  const completedOvers = Number(parts[0]);
  const extraBalls = parts[1] ? Number(parts[1]) : 0;
  if (Number.isNaN(completedOvers) || Number.isNaN(extraBalls)) return null;
  return completedOvers * 6 + extraBalls;
}

function parseDateInfo(rawDate) {
  const s = cleanSpaces(rawDate);
  if (!s) return { parsedDate: null, status: 'invalid', reason: 'Missing date value' };
  const exact = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const loose = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (!loose) {
    return { parsedDate: null, status: 'invalid', reason: `Unrecognized date format "${s}"` };
  }
  const y = Number(loose[1]);
  const m = Number(loose[2]);
  const d = Number(loose[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return { parsedDate: null, status: 'invalid', reason: `Invalid calendar date "${s}" (month=${m}, day=${d})` };
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    return { parsedDate: null, status: 'invalid', reason: `Invalid calendar date "${s}"` };
  }
  const iso = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (!exact) {
    return { parsedDate: iso, status: 'non_standard_format', reason: `Non-zero-padded date "${s}"` };
  }
  return { parsedDate: iso, status: 'valid', reason: null };
}

function chooseDisplayName(variants) {
  // Prefer Title Case / mostly capitalized version over lowercase surname
  return [...variants].sort((a, b) => {
    const score = (str) =>
      str.split(' ').filter((w) => w[0] && w[0] === w[0].toUpperCase()).length * 10 -
      (str === str.toUpperCase() ? 1 : 0);
    return score(b) - score(a);
  })[0];
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

function similarity(a, b) {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a, b) / maxLen;
}

async function main() {
  const rawCsv = fs.readFileSync(path.join(rootDir, 'data', 'raw_data.csv'), 'utf8');
  const rostersCsv = fs.readFileSync(path.join(rootDir, 'data', 'rosters_raw.csv'), 'utf8');

  const rawTable = parseCsv(rawCsv);
  const headers = rawTable[0].map((h) => cleanSpaces(h));
  const rawRows = rawTable.slice(1).filter((r) => r.some((c) => cleanSpaces(c) !== ''));

  const grid = parseCsv(rostersCsv);

  function extractRosterBlock(rowStart, rowEnd, colTeams) {
    const res = {};
    for (const [colStr, teamName] of Object.entries(colTeams)) {
      const col = Number(colStr);
      const list = [];
      for (let r = rowStart; r <= rowEnd; r++) {
        if (r < grid.length && col < grid[r].length) {
          const v = cleanSpaces(grid[r][col]);
          if (v && !['Royals', 'Firebirds', 'Gladiators', 'Strikers'].includes(v)) {
            list.push(v);
          }
        }
      }
      res[teamName] = list;
    }
    return res;
  }

  const rosterData = [
    { season: 'SKM -2', sheet: 'SKM -2', category: 'Female', teams: extractRosterBlock(2, 10, { 0: 'Gladiators', 1: 'Firebirds', 3: 'Royals' }) },
    { season: 'SKM -2', sheet: 'SKM -2', category: 'Male', teams: extractRosterBlock(2, 12, { 6: 'Royals', 8: 'Gladiators', 10: 'Strikers', 12: 'Firebirds' }) },
    { season: 'SKM -1', sheet: 'SKM-1', category: 'Female', teams: extractRosterBlock(15, 24, { 0: 'Firebirds', 1: 'Strikers' }) },
    { season: 'SKM -1', sheet: 'SKM-1', category: 'Male', teams: extractRosterBlock(15, 26, { 7: 'Royals', 8: 'Gladiators', 10: 'Strikers', 11: 'Firebirds' }) },
    { season: 'SPL-8', sheet: 'SPL-8', category: 'Female', teams: extractRosterBlock(29, 37, { 0: 'Royals', 1: 'Firebirds', 2: 'Gladiators', 3: 'Strikers' }) },
    { season: 'SPL-8', sheet: 'SPL-8', category: 'Male', teams: extractRosterBlock(28, 40, { 6: 'Royals', 7: 'Firebirds', 9: 'Strikers', 10: 'Gladiators' }) },
  ];

  // Spelling lookup ONLY for matching a raw stat row to its roster team when rosters use slightly different spelling;
  // we still keep both players distinct in `players` and flag them in `duplicate_player_candidates` for admin review!
  const rosterSpellingLookup = {
    'anu bagadiya': 'anu bagadia',
    'aesha rami': 'aaesha rami',
    'ashit bhavsar': 'ashit',
    'minaxi dhariya': 'minaxi dharia',
    'rakesh dhariya': 'rakesh dharia',
    'subhash dve': 'subhash dave',
    'sujal hatkar': 'sujal hatakar',
    'suyash jaysingh hatakar': 'suyash jaysingh hatkar',
    'yashvi': 'yashvi shah',
    'yug rajen shah': 'yug shah',
  };

  const client = new pg.Client(getPgConfig());
  await client.connect();
  console.log('Connected to Supabase PostgreSQL for historical migration.');

  await client.query('BEGIN');
  try {
    // Clear existing seeded data cleanly so script is idempotent
    await client.query(`
      TRUNCATE TABLE
        public.ball_events,
        public.match_innings,
        public.data_quality_flags,
        public.duplicate_player_candidates,
        public.player_match_stats,
        public.team_memberships,
        public.season_standings,
        public.matches,
        public.import_batches,
        public.players,
        public.teams,
        public.seasons,
        public.categories
      RESTART IDENTITY CASCADE;
    `);

    // 1. Insert Categories
    const categoriesMeta = [
      { name: 'Male', slug: 'male', description: 'Men & Boys society cricket division', is_active: true, sort_order: 1 },
      { name: 'Female', slug: 'female', description: 'Women & Girls society cricket division', is_active: true, sort_order: 2 },
      { name: 'Kids', slug: 'kids', description: 'Junior / Kids division (ready for activation when Kids tournament data is imported)', is_active: false, sort_order: 3 },
    ];
    const categoryIdByName = {};
    for (const c of categoriesMeta) {
      const r = await client.query(
        `INSERT INTO public.categories (name, slug, description, is_active, sort_order)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [c.name, c.slug, c.description, c.is_active, c.sort_order]
      );
      categoryIdByName[c.name] = r.rows[0].id;
    }

    // 2. Insert Seasons
    const seasonsMeta = [
      { name: 'Tournament', display_name: 'Society Tournament (Dec 2020)', slug: 'tournament-2020', year: 2020, start_date: '2020-12-06', end_date: '2020-12-06', status: 'historical', notes: 'Single-day historical tournament records from Raw Data.' },
      { name: 'SPL-7', display_name: 'SPL-7', slug: 'spl-7', year: 2020, start_date: '2020-01-23', end_date: '2020-01-24', status: 'historical', notes: 'Society Premier League Season 7.' },
      { name: 'SPL-8', display_name: 'SPL-8', slug: 'spl-8', year: 2022, start_date: null, end_date: null, status: 'historical', notes: 'Society Premier League Season 8. Raw dates contain "2022-26-22" flagged for admin correction.' },
      { name: 'SKM -1', display_name: 'SKM-1', slug: 'skm-1', year: 2022, start_date: null, end_date: null, status: 'historical', notes: 'SKM Season 1. Raw dates contain "2022-26-22" flagged for admin correction.' },
      { name: 'SKM -2', display_name: 'SKM-2', slug: 'skm-2', year: 2026, start_date: '2026-01-26', end_date: '2026-01-26', status: 'historical', notes: 'SKM Season 2.' },
    ];
    const seasonIdByName = {};
    for (const s of seasonsMeta) {
      const r = await client.query(
        `INSERT INTO public.seasons (name, display_name, slug, year, start_date, end_date, status, is_all_time_eligible, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8) RETURNING id`,
        [s.name, s.display_name, s.slug, s.year, s.start_date, s.end_date, s.status, s.notes]
      );
      seasonIdByName[s.name] = r.rows[0].id;
    }

    // 3. Insert Teams
    const teamsMeta = [
      { name: 'Royals', slug: 'royals', short_code: 'ROY', primary_color: '#1D4ED8', secondary_color: '#1E3A8A' },
      { name: 'Firebirds', slug: 'firebirds', short_code: 'FIR', primary_color: '#DC2626', secondary_color: '#7F1D1D' },
      { name: 'Gladiators', slug: 'gladiators', short_code: 'GLA', primary_color: '#0F766E', secondary_color: '#134E4A' },
      { name: 'Strikers', slug: 'strikers', short_code: 'STR', primary_color: '#D97706', secondary_color: '#78350F' },
    ];
    const teamIdByName = {};
    for (const t of teamsMeta) {
      const r = await client.query(
        `INSERT INTO public.teams (name, slug, short_code, primary_color, secondary_color)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [t.name, t.slug, t.short_code, t.primary_color, t.secondary_color]
      );
      teamIdByName[t.name] = r.rows[0].id;
    }

    // 4. Collect Players from Raw Data & Rosters (merge only exact whitespace/case variants)
    const playerVariants = new Map(); // normLower -> { variants: Set, categories: Map<cat, count>, fromRaw: bool, fromRoster: bool }
    function registerName(rawName, category, fromRaw) {
      const cleaned = cleanSpaces(rawName);
      if (!cleaned) return null;
      const norm = cleaned.toLowerCase();
      if (!playerVariants.has(norm)) {
        playerVariants.set(norm, { variants: new Set(), categories: new Map(), fromRaw: false, fromRoster: false });
      }
      const entry = playerVariants.get(norm);
      entry.variants.add(cleaned);
      entry.categories.set(category, (entry.categories.get(category) || 0) + 1);
      if (fromRaw) entry.fromRaw = true;
      else entry.fromRoster = true;
      return norm;
    }

    const parsedRaw = rawRows.map((cols, idx) => {
      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = cols[i] ?? '';
      });
      const sourceRowNumber = idx + 2;
      const normPlayer = registerName(obj['Player'], cleanSpaces(obj['Category']), true);
      return { sourceRowNumber, obj, normPlayer };
    });

    for (const block of rosterData) {
      for (const plist of Object.values(block.teams)) {
        for (const p of plist) {
          registerName(p, block.category, false);
        }
      }
    }

    const playerIdByNorm = {};
    const playerMetaById = {};
    for (const [norm, info] of playerVariants.entries()) {
      const displayName = chooseDisplayName(info.variants);
      // Primary category = highest count category
      const primaryCat = [...info.categories.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Male';
      const sourceOrigin = info.fromRaw ? 'historical_import' : 'roster_only';
      const r = await client.query(
        `INSERT INTO public.players (full_name, normalized_name, category_id, source_origin)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [displayName, norm, categoryIdByName[primaryCat], sourceOrigin]
      );
      playerIdByNorm[norm] = r.rows[0].id;
      playerMetaById[r.rows[0].id] = { id: r.rows[0].id, fullName: displayName, norm, primaryCat, fromRaw: info.fromRaw };
    }

    // 5. Insert Team Memberships from Rosters & build lookup
    const teamLookup = new Map(); // `${season}|${cat}|${norm}` -> teamName
    for (const block of rosterData) {
      const seasonId = seasonIdByName[block.season];
      const catId = categoryIdByName[block.category];
      for (const [teamName, plist] of Object.entries(block.teams)) {
        const teamId = teamIdByName[teamName];
        for (const p of plist) {
          const norm = cleanSpaces(p).toLowerCase();
          const playerId = playerIdByNorm[norm];
          await client.query(
            `INSERT INTO public.team_memberships (season_id, category_id, team_id, player_id, role, source_sheet)
             VALUES ($1, $2, $3, $4, 'player', $5)
             ON CONFLICT (season_id, category_id, team_id, player_id) DO NOTHING`,
            [seasonId, catId, teamId, playerId, block.sheet]
          );
          teamLookup.set(`${block.season}|${block.category}|${norm}`, teamName);
          if (rosterSpellingLookup[norm]) {
            teamLookup.set(`${block.season}|${block.category}|${rosterSpellingLookup[norm]}`, teamName);
          }
        }
      }
    }

    // Helper: detect anomalies & resolve effective season context for grouping while preserving raw labels
    for (let i = 0; i < parsedRaw.length; i++) {
      const row = parsedRaw[i];
      const rawMatch = cleanSpaces(row.obj['Match']);
      const rawCat = cleanSpaces(row.obj['Category']);
      // Notice line ~724: `2022-26-22,SPL-7,Female,Hema Shah,...` sitting inside SPL-8 Female block
      let groupingSeason = rawMatch;
      let ambiguousMatchLabel = false;
      if (rawMatch === 'SPL-7' && cleanSpaces(row.obj['Date']) === '2022-26-22') {
        groupingSeason = 'SPL-8';
        ambiguousMatchLabel = true;
      }
      row.groupingSeason = groupingSeason;
      row.rawMatch = rawMatch;
      row.rawCat = rawCat;
      row.ambiguousMatchLabel = ambiguousMatchLabel;

      const t = teamLookup.get(`${groupingSeason}|${rawCat}|${row.normPlayer}`) || null;
      row.inferredTeam = t;
    }

    // Fill 1-off missing roster players in SKM -1 Male (Rishi Chhadva -> Royals, Shreyansh Joshi -> Gladiators)
    // ONLY if flanked by the same team block, OR keep null if ambiguous — let's check neighbors cleanly:
    for (let i = 0; i < parsedRaw.length; i++) {
      const row = parsedRaw[i];
      if (!row.inferredTeam && ['SKM -2', 'SKM -1', 'SPL-8'].includes(row.groupingSeason)) {
        const prev = i > 0 && parsedRaw[i - 1].groupingSeason === row.groupingSeason && parsedRaw[i - 1].rawCat === row.rawCat ? parsedRaw[i - 1].inferredTeam : null;
        const next = i + 1 < parsedRaw.length && parsedRaw[i + 1].groupingSeason === row.groupingSeason && parsedRaw[i + 1].rawCat === row.rawCat ? parsedRaw[i + 1].inferredTeam : null;
        if (prev && prev === next) {
          row.inferredTeam = prev;
        }
      }
    }

    // Group rows into Matches!
    // For seasons with team rosters (SKM -2, SKM -1, SPL-8):
    //   Each innings is a contiguous sequence of one team's players (up to roster size, splitting if a player repeats).
    //   Two consecutive opposing innings form 1 match!
    // For seasons without rosters (Tournament, SPL-7):
    //   Split into innings whenever a player repeats or batting->bowling resets, and pair every 2 innings or per-block into matches!
    const matchGroups = []; // { seasonName, categoryName, rawDate, teamA, teamB, rows: [] }
    let i = 0;
    while (i < parsedRaw.length) {
      const start = parsedRaw[i];
      const sName = start.groupingSeason;
      const cName = start.rawCat;
      const hasRoster = ['SKM -2', 'SKM -1', 'SPL-8'].includes(sName);

      // Collect contiguous block of same (groupingSeason, rawCat)
      const block = [];
      while (i < parsedRaw.length && parsedRaw[i].groupingSeason === sName && parsedRaw[i].rawCat === cName) {
        block.push(parsedRaw[i]);
        i++;
      }

      if (hasRoster) {
        // Split block into innings chunks (same team, no duplicate player inside same innings)
        const innings = [];
        let cur = null;
        for (const r of block) {
          const t = r.inferredTeam || 'Unknown';
          if (!cur || cur.team !== t || cur.players.has(r.normPlayer)) {
            cur = { team: t, players: new Set([r.normPlayer]), rows: [r] };
            innings.push(cur);
          } else {
            cur.players.add(r.normPlayer);
            cur.rows.push(r);
          }
        }
        // Pair innings [0,1], [2,3], ...
        let matchNum = 1;
        for (let k = 0; k < innings.length; k += 2) {
          const inn1 = innings[k];
          const inn2 = innings[k + 1] || null;
          const combinedRows = inn2 ? [...inn1.rows, ...inn2.rows] : [...inn1.rows];
          const teamA = inn1.team !== 'Unknown' ? inn1.team : null;
          const teamB = inn2 && inn2.team !== 'Unknown' ? inn2.team : null;
          matchGroups.push({
            seasonName: sName,
            categoryName: cName,
            matchNumber: matchNum++,
            teamA,
            teamB,
            rows: combinedRows,
          });
        }
      } else {
        // For SPL-7 and Tournament: split by Date, then split into matches whenever players repeat across innings
        // Group by date first
        const byDate = [];
        let dCur = null;
        for (const r of block) {
          const dKey = cleanSpaces(r.obj['Date']);
          if (!dCur || dCur.date !== dKey) {
            dCur = { date: dKey, rows: [r] };
            byDate.push(dCur);
          } else {
            dCur.rows.push(r);
          }
        }
        let matchNum = 1;
        for (const dBlock of byDate) {
          // Within a date, detect innings transitions: in SPL-7/Tournament each team has ~10-12 players per innings,
          // and a new innings starts when a player reappears OR after a bowling-only tail finishes and a new batting card starts.
          const innings = [];
          let curInn = { rows: [], seen: new Set(), sawBowlerOnly: false };
          for (const r of dBlock.rows) {
            const hasBat = cleanSpaces(r.obj['Runs']) !== '' || cleanSpaces(r.obj['Balls faced']) !== '' || cleanSpaces(r.obj['Dismissed']) !== '';
            const hasBowl = cleanSpaces(r.obj['Overs bowled']) !== '';
            const isRepeat = curInn.seen.has(r.normPlayer);
            const battingRestartedAfterBowlers = hasBat && !hasBowl && curInn.sawBowlerOnly && curInn.rows.length >= 6;
            if (isRepeat || battingRestartedAfterBowlers) {
              innings.push(curInn.rows);
              curInn = { rows: [r], seen: new Set([r.normPlayer]), sawBowlerOnly: !hasBat && hasBowl };
            } else {
              curInn.rows.push(r);
              curInn.seen.add(r.normPlayer);
              if (!hasBat && hasBowl) curInn.sawBowlerOnly = true;
            }
          }
          if (curInn.rows.length > 0) innings.push(curInn.rows);

          for (let k = 0; k < innings.length; k += 2) {
            const combined = innings[k + 1] ? [...innings[k], ...innings[k + 1]] : [...innings[k]];
            matchGroups.push({
              seasonName: sName,
              categoryName: cName,
              matchNumber: matchNum++,
              teamA: null,
              teamB: null,
              rows: combined,
            });
          }
        }
      }
    }

    // 6. Create Import Batch
    const batchRes = await client.query(
      `INSERT INTO public.import_batches (file_name, imported_by, total_rows, status, validation_summary)
       VALUES ($1, $2, $3, 'completed', $4) RETURNING id`,
      [
        'Society Cricket Match Data.xlsx',
        'initial-migration',
        parsedRaw.length,
        JSON.stringify({ source: 'Historical Excel Workbook (Raw Data + SKM -2 + SKM-1 + SPL-8)' }),
      ]
    );
    const importBatchId = batchRes.rows[0].id;

    let validRowsCount = 0;
    let flaggedRowsCount = 0;

    // 7. Insert Matches & Player Match Stats & Data Quality Flags
    for (const mg of matchGroups) {
      const seasonId = seasonIdByName[mg.seasonName];
      const categoryId = categoryIdByName[mg.categoryName];
      // Majority raw_date in match
      const dateCounts = {};
      for (const r of mg.rows) {
        const d = cleanSpaces(r.obj['Date']);
        dateCounts[d] = (dateCounts[d] || 0) + 1;
      }
      const primaryRawDate = Object.entries(dateCounts).sort((a, b) => b[1] - a[1])[0][0];
      const dateInfo = parseDateInfo(primaryRawDate);

      const displaySeason = mg.seasonName.replace(' -', '-');
      const title = mg.teamA && mg.teamB
        ? `${displaySeason} ${mg.categoryName} Match ${mg.matchNumber}: ${mg.teamA} vs ${mg.teamB}`
        : `${displaySeason} ${mg.categoryName} Match ${mg.matchNumber}`;

      const matchRes = await client.query(
        `INSERT INTO public.matches (
           season_id, category_id, match_number, title, raw_date, match_date, date_status,
           team_a_id, team_b_id, match_type, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'historical_import', 'completed') RETURNING id`,
        [
          seasonId,
          categoryId,
          mg.matchNumber,
          title,
          primaryRawDate,
          dateInfo.parsedDate,
          dateInfo.status,
          mg.teamA ? teamIdByName[mg.teamA] : null,
          mg.teamB ? teamIdByName[mg.teamB] : null,
        ]
      );
      const matchId = matchRes.rows[0].id;
      const pendingStats = [];
      const pendingFlags = [];

      for (const r of mg.rows) {
        const o = r.obj;
        const playerId = playerIdByNorm[r.normPlayer];
        const rowRawDate = cleanSpaces(o['Date']);
        const rowDateInfo = parseDateInfo(rowRawDate);

        const runs = parseIntOrNull(o['Runs']);
        const ballsFaced = parseIntOrNull(o['Balls faced']);
        const fours = parseIntOrNull(o['Fours']);
        const sixes = parseIntOrNull(o['Sixes']);
        const dismissedRaw = cleanSpaces(o['Dismissed']);
        const dismissed = dismissedRaw === '' ? null : dismissedRaw.toLowerCase() === 'yes' ? true : dismissedRaw.toLowerCase() === 'no' ? false : null;
        const didBat = runs !== null || ballsFaced !== null || fours !== null || sixes !== null || dismissed !== null;

        const oversRaw = cleanSpaces(o['Overs bowled']) || null;
        const ballsBowled = parseOversToBalls(oversRaw);
        const runsConceded = parseIntOrNull(o['Runs conceded']);
        const wickets = parseIntOrNull(o['Wickets']);
        const maidens = parseIntOrNull(o['Maidens']);
        const extras = parseIntOrNull(o['Extras']);
        const didBowl = (ballsBowled !== null && ballsBowled > 0) || runsConceded !== null || wickets !== null;

        const catches = parseIntOrNull(o['Catches']);
        const runOuts = parseIntOrNull(o['Run-outs']);
        const stumpings = parseIntOrNull(o['Stumpings']);

        // Determine flags without altering data
        const flags = [];
        if (rowDateInfo.status === 'invalid') {
          flags.push({ type: 'invalid_date', severity: 'error', raw: rowRawDate, desc: rowDateInfo.reason });
        } else if (rowDateInfo.status === 'non_standard_format') {
          flags.push({ type: 'non_standard_date', severity: 'info', raw: rowRawDate, desc: rowDateInfo.reason });
        }
        if (r.ambiguousMatchLabel) {
          flags.push({ type: 'ambiguous_match_label', severity: 'warning', raw: r.rawMatch, desc: `Row labeled "${r.rawMatch}" appears inside ${mg.seasonName} block with date "${rowRawDate}".` });
        }
        if (r.normPlayer === 'rita mehta' && r.rawCat === 'Male') {
          flags.push({ type: 'category_mismatch', severity: 'warning', raw: r.rawCat, desc: 'Player "Rita Mehta" appears in Male category here, while all other appearances are in Female category.' });
        }
        if (r.normPlayer === 'db') {
          flags.push({ type: 'short_name', severity: 'info', raw: o['Player'], desc: 'Abbreviated player name "DB" — review whether it maps to a full player profile.' });
        }
        if (dismissedRaw && dismissed === null) {
          flags.push({ type: 'missing_context', severity: 'warning', raw: dismissedRaw, desc: `Unexpected Dismissed value "${dismissedRaw}".` });
        }

        const hasFlag = flags.length > 0;
        if (hasFlag) flaggedRowsCount++;
        else validRowsCount++;

        pendingStats.push({
          vals: [
            importBatchId,
            matchId,
            seasonId,
            categoryId,
            r.inferredTeam ? teamIdByName[r.inferredTeam] : null,
            playerId,
            r.sourceRowNumber,
            rowRawDate,
            r.rawMatch,
            r.rawCat,
            o['Player'],
            JSON.stringify(o),
            didBat,
            runs,
            ballsFaced,
            fours,
            sixes,
            dismissed,
            dismissedRaw || null,
            didBowl,
            oversRaw,
            ballsBowled,
            runsConceded,
            wickets,
            maidens,
            extras,
            catches,
            runOuts,
            stumpings,
            hasFlag,
            flags.map((f) => f.type),
            !hasFlag,
          ],
          flags,
          playerId,
        });
      }

      if (pendingStats.length > 0) {
        const colsPerRow = 32;
        const flatParams = [];
        const placeholders = pendingStats.map((item, idx) => {
          const base = idx * colsPerRow;
          flatParams.push(...item.vals);
          const ph = Array.from({ length: colsPerRow }, (_, c) => `$${base + c + 1}`).join(', ');
          return `(${ph})`;
        });
        const statBatchRes = await client.query(
          `INSERT INTO public.player_match_stats (
             import_batch_id, match_id, season_id, category_id, team_id, player_id,
             source_row_number, raw_date, raw_match_label, raw_category, raw_player_name, raw_payload,
             did_bat, runs, balls_faced, fours, sixes, dismissed, dismissed_raw,
             did_bowl, overs_bowled_raw, balls_bowled, runs_conceded, wickets, maidens, extras,
             catches, run_outs, stumpings,
             has_flag, flag_reasons, is_verified
           ) VALUES ${placeholders.join(', ')} RETURNING id`,
          flatParams
        );

        statBatchRes.rows.forEach((rowIdObj, idx) => {
          const item = pendingStats[idx];
          for (const fl of item.flags) {
            pendingFlags.push([importBatchId, rowIdObj.id, matchId, item.playerId, fl.type, fl.severity, fl.raw, fl.desc]);
          }
        });

        if (pendingFlags.length > 0) {
          const fParams = [];
          const fPlaceholders = pendingFlags.map((fv, idx) => {
            const base = idx * 8;
            fParams.push(...fv);
            return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, 'open')`;
          });
          await client.query(
            `INSERT INTO public.data_quality_flags (
               import_batch_id, stat_id, match_id, player_id, flag_type, severity, raw_value, description, status
             ) VALUES ${fPlaceholders.join(', ')}`,
            fParams
          );
        }
      }
    }

    // 8. Detect Potential Duplicate Player Names (for Admin Review before merging)
    const explicitDuplicatePairs = [
      ['aaesha rami', 'aesha rami', 'Spelling variation between Raw Data and SPL-8 roster'],
      ['anu bagadia', 'anu bagadiya', 'Spelling variation between Raw Data and SKM-1 roster'],
      ['ashit', 'ashit bhavsar', 'First-name only in Raw Data vs full name in SPL-8 roster'],
      ['minaxi dharia', 'minaxi dhariya', 'Surname spelling variation (Dharia vs Dhariya)'],
      ['rakesh dharia', 'rakesh dhariya', 'Surname spelling variation (Dharia vs Dhariya)'],
      ['subhash dave', 'subhash dve', 'Typo in SKM-1 roster (Dve vs Dave)'],
      ['sujal hatakar', 'sujal hatkar', 'Surname spelling variation (Hatakar vs Hatkar)'],
      ['suyash jaysingh hatkar', 'suyash jaysingh hatakar', 'Surname spelling variation (Hatkar vs Hatakar)'],
      ['yashvi shah', 'yashvi', 'First-name only in SKM-2 roster vs full name in Raw Data'],
      ['yug shah', 'yug rajen shah', 'Middle name included in SPL-8 roster'],
    ];

    let dupCount = 0;
    const insertedDupPairs = new Set();
    for (const [n1, n2, reason] of explicitDuplicatePairs) {
      const id1 = playerIdByNorm[n1];
      const id2 = playerIdByNorm[n2];
      if (id1 && id2 && id1 !== id2) {
        const [a, b] = id1 < id2 ? [id1, id2] : [id2, id1];
        const key = `${a}|${b}`;
        if (!insertedDupPairs.has(key)) {
          insertedDupPairs.add(key);
          const sim = similarity(n1, n2).toFixed(2);
          await client.query(
            `INSERT INTO public.duplicate_player_candidates (player_a_id, player_b_id, similarity_score, reason, status)
             VALUES ($1, $2, $3, $4, 'pending')
             ON CONFLICT (player_a_id, player_b_id) DO NOTHING`,
            [a, b, sim, reason]
          );
          dupCount++;
        }
      }
    }

    // Also add high-similarity fuzzy pairs within same category (threshold >= 0.85)
    const allPlayers = Object.values(playerMetaById);
    for (let aIdx = 0; aIdx < allPlayers.length; aIdx++) {
      for (let bIdx = aIdx + 1; bIdx < allPlayers.length; bIdx++) {
        const pA = allPlayers[aIdx];
        const pB = allPlayers[bIdx];
        if (pA.primaryCat !== pB.primaryCat) continue;
        const sim = similarity(pA.norm, pB.norm);
        if (sim >= 0.86) {
          const [idA, idB] = pA.id < pB.id ? [pA.id, pB.id] : [pB.id, pA.id];
          const key = `${idA}|${idB}`;
          if (!insertedDupPairs.has(key)) {
            insertedDupPairs.add(key);
            await client.query(
              `INSERT INTO public.duplicate_player_candidates (player_a_id, player_b_id, similarity_score, reason, status)
               VALUES ($1, $2, $3, $4, 'pending')
               ON CONFLICT (player_a_id, player_b_id) DO NOTHING`,
              [idA, idB, sim.toFixed(2), 'High fuzzy name similarity within same category']
            );
            dupCount++;
          }
        }
      }
    }

    // Update import batch counts
    await client.query(
      `UPDATE public.import_batches
       SET valid_rows = $1,
           flagged_rows = $2,
           duplicate_candidates_count = $3,
           validation_summary = $4
       WHERE id = $5`,
      [
        validRowsCount,
        flaggedRowsCount,
        dupCount,
        JSON.stringify({
          seasons: Object.keys(seasonIdByName).length,
          matches: matchGroups.length,
          players: Object.keys(playerIdByNorm).length,
          validRows: validRowsCount,
          flaggedRows: flaggedRowsCount,
          duplicateCandidates: dupCount,
          notes: [
            'Invalid date "2022-26-22" preserved in raw_date with match_date=NULL and flagged for admin review.',
            'Kids category created as inactive until Kids tournament records are available.',
            'Missing cells preserved as NULL (not coerced to 0).',
          ],
        }),
        importBatchId,
      ]
    );

    await client.query('COMMIT');
    console.log('Historical import completed successfully:');
    console.log(`  Players created: ${Object.keys(playerIdByNorm).length}`);
    console.log(`  Matches grouped: ${matchGroups.length}`);
    console.log(`  Stat rows inserted: ${parsedRaw.length} (valid: ${validRowsCount}, flagged: ${flaggedRowsCount})`);
    console.log(`  Duplicate candidates queued: ${dupCount}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
