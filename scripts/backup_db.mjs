import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const backupsDir = path.join(rootDir, 'backups');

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
  fs.mkdirSync(backupsDir, { recursive: true });
  const client = new pg.Client(getPgConfig());
  await client.connect();

  try {
    const snapshot = {
      created_at: new Date().toISOString(),
      tables: {},
      row_counts: {},
    };

    for (const table of TABLES_IN_ORDER) {
      const res = await client.query(`SELECT * FROM public.${table}`);
      snapshot.tables[table] = res.rows;
      snapshot.row_counts[table] = res.rows.length;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const datedFile = path.join(backupsDir, `skm-backup-${stamp}.json`);
    const latestFile = path.join(backupsDir, 'latest-backup.json');

    const payload = JSON.stringify(snapshot, null, 2);
    fs.writeFileSync(datedFile, payload, 'utf8');
    fs.writeFileSync(latestFile, payload, 'utf8');

    console.log(`Backup written successfully:\n  - ${datedFile}\n  - ${latestFile}`);
    console.table(
      Object.entries(snapshot.row_counts).map(([table, rows]) => ({ table, rows }))
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Backup failed:', err);
  process.exit(1);
});
