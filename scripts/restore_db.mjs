import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const TABLES_IN_ORDER = [
  'categories',
  'seasons',
  'teams',
  'players',
  'team_memberships',
  'matches',
  'match_players',
  'match_innings',
  'ball_events',
  'import_batches',
  'player_match_stats',
  'data_quality_flags',
  'duplicate_player_candidates',
  'season_standings',
  'scoring_audit_log',
  'ai_event_suggestions',
  'user_roles',
];

function getPgConfig() {
  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } };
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

async function main() {
  const fileArg = process.argv.find((a) => a.startsWith('--file='));
  const backupPath = fileArg
    ? path.resolve(rootDir, fileArg.slice('--file='.length))
    : path.join(rootDir, 'backups', 'latest-backup.json');

  if (!fs.existsSync(backupPath)) {
    throw new Error(`Backup file not found: ${backupPath}`);
  }

  const snapshot = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  const client = new pg.Client(getPgConfig());
  await client.connect();

  try {
    await client.query('BEGIN');
    const restoredCounts = {};

    for (const table of TABLES_IN_ORDER) {
      const rows = snapshot.tables?.[table] || [];
      let inserted = 0;
      for (const row of rows) {
        const cols = Object.keys(row);
        if (cols.length === 0) continue;
        const colSql = cols.map((c) => `"${c}"`).join(', ');
        const paramSql = cols.map((_, idx) => `$${idx + 1}`).join(', ');
        const vals = cols.map((c) => row[c]);
        const res = await client.query(
          `INSERT INTO public.${table} (${colSql}) VALUES (${paramSql}) ON CONFLICT DO NOTHING`,
          vals
        );
        inserted += res.rowCount || 0;
      }
      restoredCounts[table] = { backup_rows: rows.length, inserted_missing: inserted };
    }

    await client.query('COMMIT');
    console.log(`Non-destructive restore completed from ${backupPath}:`);
    console.table(restoredCounts);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Restore failed:', err);
  process.exit(1);
});
