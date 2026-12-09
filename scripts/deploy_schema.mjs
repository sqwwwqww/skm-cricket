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
  const host = process.env.PGHOST || 'db.qukvmsqcldlkriipbocu.supabase.co';
  const port = Number(process.env.PGPORT || 5432);
  const user = process.env.PGUSER || 'postgres';
  const password = process.env.PGPASSWORD || '';
  const database = process.env.PGDATABASE || 'postgres';
  return {
    host,
    port,
    user,
    password,
    database,
    ssl: { rejectUnauthorized: false },
  };
}

async function main() {
  const schemaPath = path.join(rootDir, 'supabase', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  const client = new pg.Client(getPgConfig());
  await client.connect();
  console.log('Connected to Supabase PostgreSQL.');
  await client.query(sql);
  console.log('Schema and RLS policies applied successfully.');
  await client.end();
}

main().catch((err) => {
  console.error('Schema deployment failed:', err);
  process.exit(1);
});

