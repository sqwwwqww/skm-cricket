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

async function main() {
  const sqlPath = path.join(rootDir, 'supabase', 'live_scoring_migration.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const client = new pg.Client(getPgConfig());
  await client.connect();
  console.log('Connected to Supabase PostgreSQL.');
  await client.query(sql);
  console.log('Live scoring migration applied successfully.');
  await client.end();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});

