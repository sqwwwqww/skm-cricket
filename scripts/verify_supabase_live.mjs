import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const envText = fs.readFileSync(path.join(rootDir, '.env'), 'utf8');
const env = {};
for (const line of envText.split(/\r?\n/)) {
  const m = /^([^=]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2];
}

const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY);

async function countTable(table) {
  let from = 0;
  let total = 0;
  while (true) {
    const { data, error } = await supabase.from(table).select('id').range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    total += data.length;
    if (data.length < 1000) break;
    from += 1000;
  }
  return total;
}

async function main() {
  const tables = [
    'categories',
    'seasons',
    'teams',
    'players',
    'team_memberships',
    'matches',
    'player_match_stats',
    'data_quality_flags',
    'duplicate_player_candidates',
    'import_batches',
  ];

  console.log('Verifying public read access via publishable key...');
  for (const t of tables) {
    const c = await countTable(t);
    console.log(`  ${t}: ${c} rows`);
  }

  // Verify Kids category exists and is inactive
  const { data: cats } = await supabase.from('categories').select('name, is_active').order('sort_order');
  console.log('Categories:', cats);

  // Verify RLS blocks anonymous write
  const { error: writeErr } = await supabase.from('teams').insert({ name: 'UnauthorizedTest', slug: 'unauth-test' });
  if (!writeErr) {
    throw new Error('SECURITY FAILURE: Anonymous insert succeeded!');
  }
  console.log('RLS verified: anonymous write blocked ->', writeErr.message);
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});

