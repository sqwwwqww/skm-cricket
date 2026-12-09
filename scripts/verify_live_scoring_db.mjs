import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const envText = fs.readFileSync(path.join(rootDir, '.env'), 'utf8');
const env = {};
for (const line of envText.split(/\r?\n/)) {
  const m = /^([^=]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2];
}

async function main() {
  // 1. Verify RLS & public read via anon key
  const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY);
  const { count: histCount, error: hErr } = await supabase
    .from('player_match_stats')
    .select('id', { count: 'exact', head: true })
    .eq('stat_source', 'historical_import');
  if (hErr) throw hErr;
  console.log('Historical player_match_stats count (untouched):', histCount);

  const { data: roles, error: rErr } = await supabase.from('user_roles').select('email, role');
  if (rErr) throw rErr;
  console.log('Configured user_roles:', roles);

  const { error: anonInsertErr } = await supabase
    .from('user_roles')
    .insert({ email: 'attacker@example.com', role: 'admin' });
  if (!anonInsertErr) throw new Error('SECURITY FAILURE: anon user_roles insert succeeded');
  console.log('RLS verified on user_roles:', anonInsertErr.message);

  // 2. Test transactional recompute_live_match RPC inside a rolled-back transaction
  const client = new pg.Client({
    host: process.env.PGHOST || 'db.qukvmsqcldlkriipbocu.supabase.co',
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || '',
    database: process.env.PGDATABASE || 'postgres',
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  await client.query('BEGIN');
  try {
    const sRes = await client.query('SELECT id FROM public.seasons LIMIT 1');
    const cRes = await client.query('SELECT id FROM public.categories WHERE is_active = true LIMIT 1');
    const tRes = await client.query('SELECT id FROM public.teams LIMIT 2');
    const pRes = await client.query('SELECT id FROM public.players LIMIT 3');

    const mRes = await client.query(
      `INSERT INTO public.matches (season_id, category_id, title, status, match_type, team_a_id, team_b_id)
       VALUES ($1, $2, 'RPC Test Match', 'live', 'live_scored', $3, $4) RETURNING id`,
      [sRes.rows[0].id, cRes.rows[0].id, tRes.rows[0].id, tRes.rows[1].id]
    );
    const matchId = mRes.rows[0].id;

    const innRes = await client.query(
      `INSERT INTO public.match_innings (match_id, innings_number, batting_team_id, bowling_team_id, striker_id, non_striker_id, current_bowler_id, status)
       VALUES ($1, 1, $2, $3, $4, $5, $6, 'in_progress') RETURNING id`,
      [matchId, tRes.rows[0].id, tRes.rows[1].id, pRes.rows[0].id, pRes.rows[1].id, pRes.rows[2].id]
    );
    const innId = innRes.rows[0].id;

    await client.query(
      `INSERT INTO public.ball_events (
         match_id, innings_id, sequence_number, idempotency_key, over_number, ball_number,
         striker_id, non_striker_id, bowler_id, delivery_type, is_legal_delivery,
         runs_off_bat, extra_runs, total_runs_on_ball, is_four, is_six, is_wicket
       ) VALUES ($1, $2, 1, 'test-key-1', 1, 1, $3, $4, $5, 'legal', true, 4, 0, 4, true, false, false)`,
      [matchId, innId, pRes.rows[0].id, pRes.rows[1].id, pRes.rows[2].id]
    );

    await client.query('SELECT public.recompute_live_match($1)', [matchId]);
    const stRes = await client.query(
      `SELECT player_id, did_bat, runs, fours, did_bowl, balls_bowled, runs_conceded
       FROM public.player_match_stats WHERE match_id = $1 AND stat_source = 'live_scored'`,
      [matchId]
    );
    console.log('RPC recompute_live_match verified (rolled back cleanly):', stRes.rows);
    await client.query('ROLLBACK');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});

