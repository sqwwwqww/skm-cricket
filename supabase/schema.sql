-- Society Cricket Statistics Platform - Supabase PostgreSQL Schema
-- Preserves historical records with full traceability, supports Male/Female/Kids,
-- seasonal team memberships, data quality flags, duplicate review, and future live scoring.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Categories (Male, Female, Kids)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Seasons / Tournaments
CREATE TABLE IF NOT EXISTS public.seasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  display_name text NOT NULL,
  slug text NOT NULL UNIQUE,
  year integer,
  start_date date,
  end_date date,
  status text NOT NULL DEFAULT 'historical' CHECK (status IN ('historical', 'upcoming', 'live', 'completed')),
  is_all_time_eligible boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Teams
CREATE TABLE IF NOT EXISTS public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  short_code text,
  primary_color text DEFAULT '#0F766E',
  secondary_color text DEFAULT '#0F172A',
  logo_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Players
CREATE TABLE IF NOT EXISTS public.players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  normalized_name text NOT NULL,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  avatar_url text,
  batting_style text,
  bowling_style text,
  is_merged boolean NOT NULL DEFAULT false,
  merged_into_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  source_origin text NOT NULL DEFAULT 'historical_import' CHECK (source_origin IN ('historical_import', 'roster_only', 'manual', 'live_scoring')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_players_normalized_name ON public.players(normalized_name);
CREATE INDEX IF NOT EXISTS idx_players_category_id ON public.players(category_id);

-- 5. Season-Specific Team Memberships
CREATE TABLE IF NOT EXISTS public.team_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'player' CHECK (role IN ('captain', 'vice_captain', 'wicket_keeper', 'player')),
  source_sheet text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(season_id, category_id, team_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_team_memberships_season_cat ON public.team_memberships(season_id, category_id);
CREATE INDEX IF NOT EXISTS idx_team_memberships_player ON public.team_memberships(player_id);

-- 6. Matches (Historical + Future Live Scoring ready)
CREATE TABLE IF NOT EXISTS public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  match_number integer,
  title text NOT NULL,
  raw_date text,
  match_date date,
  date_status text NOT NULL DEFAULT 'valid' CHECK (date_status IN ('valid', 'invalid', 'non_standard_format', 'ambiguous')),
  team_a_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  team_b_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  winner_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  result_summary text,
  match_type text NOT NULL DEFAULT 'historical_import' CHECK (match_type IN ('historical_import', 'live_scored')),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('scheduled', 'live', 'completed')),
  overs_per_innings integer,
  venue text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_matches_season_cat ON public.matches(season_id, category_id);
CREATE INDEX IF NOT EXISTS idx_matches_date ON public.matches(match_date);

-- 7. Import Batches (Audit trail for Excel/CSV imports)
CREATE TABLE IF NOT EXISTS public.import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name text NOT NULL,
  imported_by text,
  total_rows integer NOT NULL DEFAULT 0,
  valid_rows integer NOT NULL DEFAULT 0,
  flagged_rows integer NOT NULL DEFAULT 0,
  duplicate_candidates_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('preview', 'completed', 'reverted')),
  validation_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Player Match Statistics (Historical source rows + Live match innings summaries)
CREATE TABLE IF NOT EXISTS public.player_match_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,

  -- Original source traceability
  source_row_number integer,
  raw_date text,
  raw_match_label text,
  raw_category text,
  raw_player_name text,
  raw_payload jsonb,

  -- Batting (NULL = blank/missing in source; do NOT assume 0 blindly)
  did_bat boolean NOT NULL DEFAULT false,
  runs integer,
  balls_faced integer,
  fours integer,
  sixes integer,
  dismissed boolean,
  dismissed_raw text,

  -- Bowling (NULL = blank/missing in source)
  did_bowl boolean NOT NULL DEFAULT false,
  overs_bowled_raw text,
  balls_bowled integer,
  runs_conceded integer,
  wickets integer,
  maidens integer,
  extras integer,

  -- Fielding
  catches integer,
  run_outs integer,
  stumpings integer,

  -- Data quality & verification
  has_flag boolean NOT NULL DEFAULT false,
  flag_reasons text[] NOT NULL DEFAULT '{}',
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pms_player ON public.player_match_stats(player_id);
CREATE INDEX IF NOT EXISTS idx_pms_match ON public.player_match_stats(match_id);
CREATE INDEX IF NOT EXISTS idx_pms_season_cat ON public.player_match_stats(season_id, category_id);
CREATE INDEX IF NOT EXISTS idx_pms_team ON public.player_match_stats(team_id);

-- 9. Data Quality Flags
CREATE TABLE IF NOT EXISTS public.data_quality_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE CASCADE,
  stat_id uuid REFERENCES public.player_match_stats(id) ON DELETE CASCADE,
  match_id uuid REFERENCES public.matches(id) ON DELETE CASCADE,
  player_id uuid REFERENCES public.players(id) ON DELETE CASCADE,
  flag_type text NOT NULL CHECK (flag_type IN ('invalid_date', 'non_standard_date', 'category_mismatch', 'ambiguous_match_label', 'missing_context', 'short_name')),
  severity text NOT NULL DEFAULT 'warning' CHECK (severity IN ('error', 'warning', 'info')),
  raw_value text,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  resolved_note text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dqf_status ON public.data_quality_flags(status);

-- 10. Duplicate Player Candidates (Admin review queue before merging identities)
CREATE TABLE IF NOT EXISTS public.duplicate_player_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_a_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  player_b_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  similarity_score numeric(4,2),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'merged', 'dismissed')),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(player_a_id, player_b_id)
);

-- 11. Season Standings (Optional verified standings — never fabricated)
CREATE TABLE IF NOT EXISTS public.season_standings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  position integer,
  matches_played integer,
  wins integer,
  losses integer,
  ties integer,
  points integer,
  nrr numeric(6,3),
  is_champion boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(season_id, category_id, team_id)
);

-- 12. Future Live-Scoring Module Tables (Ready for Phase 2 without schema redesign)
CREATE TABLE IF NOT EXISTS public.match_innings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_number integer NOT NULL,
  batting_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  bowling_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  total_runs integer NOT NULL DEFAULT 0,
  total_wickets integer NOT NULL DEFAULT 0,
  balls_bowled integer NOT NULL DEFAULT 0,
  extras_total integer NOT NULL DEFAULT 0,
  is_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(match_id, innings_number)
);

CREATE TABLE IF NOT EXISTS public.ball_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_id uuid NOT NULL REFERENCES public.match_innings(id) ON DELETE CASCADE,
  over_number integer NOT NULL,
  ball_number integer NOT NULL,
  striker_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  non_striker_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  bowler_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  runs_off_bat integer NOT NULL DEFAULT 0,
  extra_runs integer NOT NULL DEFAULT 0,
  extra_type text CHECK (extra_type IN ('wide', 'no_ball', 'bye', 'leg_bye', 'penalty')),
  is_wicket boolean NOT NULL DEFAULT false,
  wicket_type text,
  dismissed_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  fielder_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_players_updated_at ON public.players;
CREATE TRIGGER trg_players_updated_at
  BEFORE UPDATE ON public.players
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_pms_updated_at ON public.player_match_stats;
CREATE TRIGGER trg_pms_updated_at
  BEFORE UPDATE ON public.player_match_stats
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable Row Level Security (RLS) on all tables
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_match_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_quality_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duplicate_player_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_standings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_innings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ball_events ENABLE ROW LEVEL SECURITY;

-- Public Read-Only Policies for published statistics
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'categories', 'seasons', 'teams', 'players', 'team_memberships',
    'matches', 'import_batches', 'player_match_stats', 'data_quality_flags',
    'duplicate_player_candidates', 'season_standings', 'match_innings', 'ball_events'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Public read %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Public read %I" ON public.%I FOR SELECT USING (true);', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Admin insert %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Admin insert %I" ON public.%I FOR INSERT TO authenticated WITH CHECK (true);', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Admin update %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Admin update %I" ON public.%I FOR UPDATE TO authenticated USING (true) WITH CHECK (true);', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Admin delete %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Admin delete %I" ON public.%I FOR DELETE TO authenticated USING (true);', t, t);
  END LOOP;
END $$;

