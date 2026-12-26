-- Live Cricket Scoring, Match Management & Automatic Stats Integration Migration
-- Extends the existing SKM Society Cricket schema safely without touching historical data.

-- 1. Extend matches table
ALTER TABLE public.matches DROP CONSTRAINT IF EXISTS matches_status_check;
ALTER TABLE public.matches
  ADD CONSTRAINT matches_status_check
  CHECK (status IN ('upcoming', 'scheduled', 'live', 'completed'));

ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS toss_winner_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS toss_decision text CHECK (toss_decision IN ('bat', 'bowl')),
  ADD COLUMN IF NOT EXISTS batting_first_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bowling_first_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS match_format text DEFAULT 'T10',
  ADD COLUMN IF NOT EXISTS overs_limit integer DEFAULT 10,
  ADD COLUMN IF NOT EXISTS target_runs integer,
  ADD COLUMN IF NOT EXISTS current_innings_number integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS player_of_match_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS scorer_user_id uuid,
  ADD COLUMN IF NOT EXISTS scorer_email text,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

-- 2. Match Players (Playing XI / Squad for live matches)
CREATE TABLE IF NOT EXISTS public.match_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  is_playing_xi boolean NOT NULL DEFAULT true,
  is_substitute boolean NOT NULL DEFAULT false,
  is_captain boolean NOT NULL DEFAULT false,
  is_wicketkeeper boolean NOT NULL DEFAULT false,
  batting_order integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(match_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_match_players_match ON public.match_players(match_id);

-- 3. Extend match_innings
ALTER TABLE public.match_innings
  ADD COLUMN IF NOT EXISTS target_runs integer,
  ADD COLUMN IF NOT EXISTS overs_limit integer,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  ADD COLUMN IF NOT EXISTS striker_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS non_striker_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS current_bowler_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_over_bowler_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS extras_wides integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extras_noballs integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extras_byes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extras_legbyes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extras_penalty integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS trg_match_innings_updated_at ON public.match_innings;
CREATE TRIGGER trg_match_innings_updated_at
  BEFORE UPDATE ON public.match_innings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Extend ball_events (Deliveries source of truth)
ALTER TABLE public.ball_events
  ADD COLUMN IF NOT EXISTS sequence_number integer,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS delivery_type text NOT NULL DEFAULT 'legal' CHECK (delivery_type IN ('legal', 'wide', 'no_ball', 'no_pace', 'bye', 'leg_bye', 'penalty')),
  ADD COLUMN IF NOT EXISTS is_legal_delivery boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS total_runs_on_ball integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_four boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_six boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_edited boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS edited_note text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ball_events_seq ON public.ball_events(innings_id, sequence_number) WHERE sequence_number IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_ball_events_idemp ON public.ball_events(innings_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ball_events_match ON public.ball_events(match_id);

-- 5. Extend player_match_stats to distinguish historical_import vs live_scored cleanly
ALTER TABLE public.player_match_stats
  ADD COLUMN IF NOT EXISTS stat_source text NOT NULL DEFAULT 'historical_import' CHECK (stat_source IN ('historical_import', 'live_scored'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_pms_live_unique
  ON public.player_match_stats(match_id, player_id)
  WHERE stat_source = 'live_scored';

-- 6. Scoring Audit Log (Undo / Edit / Correction history)
CREATE TABLE IF NOT EXISTS public.scoring_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_id uuid REFERENCES public.match_innings(id) ON DELETE CASCADE,
  delivery_id uuid,
  action text NOT NULL,
  actor_email text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_match ON public.scoring_audit_log(match_id, created_at DESC);

-- 7. Future AI Video Event Suggestions Stub
CREATE TABLE IF NOT EXISTS public.ai_event_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_id uuid REFERENCES public.match_innings(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  suggested_runs integer NOT NULL DEFAULT 0,
  confidence numeric(4,2),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Role-Based Access Control (Admin & Scorer)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'scorer' CHECK (role IN ('admin', 'scorer')),
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.user_roles (email, role)
VALUES ('neelshah1405@gmail.com', 'admin')
ON CONFLICT (email) DO NOTHING;

CREATE OR REPLACE FUNCTION public.has_scoring_role(required_role text DEFAULT 'any')
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE lower(ur.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      AND (
        required_role = 'any'
        OR ur.role = 'admin'
        OR ur.role = required_role
      )
  );
$$;

-- 9. Transactional RPC: Recompute Live Match Innings & Player Stats from ball_events
CREATE OR REPLACE FUNCTION public.recompute_live_match(p_match_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.matches%ROWTYPE;
  v_inn record;
BEGIN
  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match % not found', p_match_id;
  END IF;

  -- Update every innings summary from its ball_events
  FOR v_inn IN SELECT id FROM public.match_innings WHERE match_id = p_match_id LOOP
    UPDATE public.match_innings mi
    SET
      total_runs = COALESCE(agg.total_runs, 0),
      total_wickets = COALESCE(agg.total_wickets, 0),
      balls_bowled = COALESCE(agg.legal_balls, 0),
      extras_total = COALESCE(agg.extras_total, 0),
      extras_wides = COALESCE(agg.wides, 0),
      extras_noballs = COALESCE(agg.noballs, 0),
      extras_byes = COALESCE(agg.byes, 0),
      extras_legbyes = COALESCE(agg.legbyes, 0),
      extras_penalty = COALESCE(agg.penalties, 0),
      updated_at = now()
    FROM (
      SELECT
        SUM(total_runs_on_ball)::int AS total_runs,
        COUNT(*) FILTER (WHERE is_wicket)::int AS total_wickets,
        COUNT(*) FILTER (WHERE is_legal_delivery)::int AS legal_balls,
        SUM(extra_runs)::int AS extras_total,
        COALESCE(SUM(extra_runs) FILTER (WHERE delivery_type = 'wide'), 0)::int AS wides,
        COALESCE(SUM(extra_runs) FILTER (WHERE delivery_type = 'no_ball'), 0)::int AS noballs,
        COALESCE(SUM(extra_runs) FILTER (WHERE delivery_type = 'bye'), 0)::int AS byes,
        COALESCE(SUM(extra_runs) FILTER (WHERE delivery_type = 'leg_bye'), 0)::int AS legbyes,
        COALESCE(SUM(extra_runs) FILTER (WHERE delivery_type = 'penalty'), 0)::int AS penalties
      FROM public.ball_events
      WHERE innings_id = v_inn.id
    ) agg
    WHERE mi.id = v_inn.id;
  END LOOP;

  -- Remove existing live_scored stats for this match and recompute cleanly from deliveries + match_players
  DELETE FROM public.player_match_stats
  WHERE match_id = p_match_id AND stat_source = 'live_scored';

  WITH involved_players AS (
    SELECT player_id, team_id FROM public.match_players WHERE match_id = p_match_id
    UNION
    SELECT DISTINCT be.striker_id AS player_id, mi.batting_team_id AS team_id
      FROM public.ball_events be JOIN public.match_innings mi ON mi.id = be.innings_id
      WHERE be.match_id = p_match_id AND be.striker_id IS NOT NULL
    UNION
    SELECT DISTINCT be.non_striker_id AS player_id, mi.batting_team_id AS team_id
      FROM public.ball_events be JOIN public.match_innings mi ON mi.id = be.innings_id
      WHERE be.match_id = p_match_id AND be.non_striker_id IS NOT NULL
    UNION
    SELECT DISTINCT be.bowler_id AS player_id, mi.bowling_team_id AS team_id
      FROM public.ball_events be JOIN public.match_innings mi ON mi.id = be.innings_id
      WHERE be.match_id = p_match_id AND be.bowler_id IS NOT NULL
    UNION
    SELECT DISTINCT be.dismissed_player_id AS player_id, mi.batting_team_id AS team_id
      FROM public.ball_events be JOIN public.match_innings mi ON mi.id = be.innings_id
      WHERE be.match_id = p_match_id AND be.dismissed_player_id IS NOT NULL
    UNION
    SELECT DISTINCT be.fielder_id AS player_id, mi.bowling_team_id AS team_id
      FROM public.ball_events be JOIN public.match_innings mi ON mi.id = be.innings_id
      WHERE be.match_id = p_match_id AND be.fielder_id IS NOT NULL
    UNION
    SELECT DISTINCT mi.striker_id AS player_id, mi.batting_team_id AS team_id
      FROM public.match_innings mi WHERE mi.match_id = p_match_id AND mi.striker_id IS NOT NULL
    UNION
    SELECT DISTINCT mi.non_striker_id AS player_id, mi.batting_team_id AS team_id
      FROM public.match_innings mi WHERE mi.match_id = p_match_id AND mi.non_striker_id IS NOT NULL
    UNION
    SELECT DISTINCT mi.current_bowler_id AS player_id, mi.bowling_team_id AS team_id
      FROM public.match_innings mi WHERE mi.match_id = p_match_id AND mi.current_bowler_id IS NOT NULL
  ),
  dedup_players AS (
    SELECT player_id, MAX(team_id::text)::uuid AS team_id
    FROM involved_players
    WHERE player_id IS NOT NULL
    GROUP BY player_id
  ),
  batting_agg AS (
    SELECT
      p.player_id,
      (
        EXISTS (SELECT 1 FROM public.ball_events be WHERE be.match_id = p_match_id AND (be.striker_id = p.player_id OR be.non_striker_id = p.player_id OR be.dismissed_player_id = p.player_id))
        OR EXISTS (SELECT 1 FROM public.match_innings mi WHERE mi.match_id = p_match_id AND (mi.striker_id = p.player_id OR mi.non_striker_id = p.player_id))
      ) AS did_bat,
      COALESCE(SUM(be.runs_off_bat) FILTER (WHERE be.striker_id = p.player_id), 0)::int AS runs,
      COALESCE(COUNT(*) FILTER (WHERE be.striker_id = p.player_id AND be.delivery_type NOT IN ('wide', 'penalty', 'no_pace')), 0)::int AS balls_faced,
      COALESCE(COUNT(*) FILTER (WHERE be.striker_id = p.player_id AND be.is_four), 0)::int AS fours,
      COALESCE(COUNT(*) FILTER (WHERE be.striker_id = p.player_id AND be.is_six), 0)::int AS sixes,
      BOOL_OR(be.is_wicket AND be.dismissed_player_id = p.player_id) AS dismissed
    FROM dedup_players p
    LEFT JOIN public.ball_events be ON be.match_id = p_match_id AND (be.striker_id = p.player_id OR be.dismissed_player_id = p.player_id)
    GROUP BY p.player_id
  ),
  bowler_overs AS (
    SELECT
      be.bowler_id AS player_id,
      be.innings_id,
      be.over_number,
      COUNT(*) FILTER (WHERE be.is_legal_delivery) AS legal_balls,
      SUM(
        be.runs_off_bat
        + CASE WHEN be.delivery_type IN ('wide', 'no_ball') THEN be.extra_runs ELSE 0 END
        - CASE WHEN be.over_number = 4 AND be.is_wicket AND NOT EXISTS (
            SELECT 1 FROM public.categories c WHERE c.id = v_match.category_id AND (lower(c.slug) = 'kids' OR lower(c.name) = 'kids')
          ) THEN 5 ELSE 0 END
      ) AS bowler_runs
    FROM public.ball_events be
    WHERE be.match_id = p_match_id AND be.bowler_id IS NOT NULL
    GROUP BY be.bowler_id, be.innings_id, be.over_number
  ),
  bowling_agg AS (
    SELECT
      p.player_id,
      (
        EXISTS (SELECT 1 FROM public.ball_events be WHERE be.match_id = p_match_id AND be.bowler_id = p.player_id)
        OR EXISTS (SELECT 1 FROM public.match_innings mi WHERE mi.match_id = p_match_id AND mi.current_bowler_id = p.player_id)
      ) AS did_bowl,
      COALESCE(COUNT(*) FILTER (WHERE be.bowler_id = p.player_id AND be.is_legal_delivery), 0)::int AS balls_bowled,
      COALESCE(SUM(
        be.runs_off_bat
        + CASE WHEN be.delivery_type IN ('wide', 'no_ball') THEN be.extra_runs ELSE 0 END
        - CASE WHEN be.over_number = 4 AND be.is_wicket AND NOT EXISTS (
            SELECT 1 FROM public.categories c WHERE c.id = v_match.category_id AND (lower(c.slug) = 'kids' OR lower(c.name) = 'kids')
          ) THEN 5 ELSE 0 END
      ) FILTER (WHERE be.bowler_id = p.player_id), 0)::int AS runs_conceded,
      COALESCE(COUNT(*) FILTER (WHERE be.bowler_id = p.player_id AND be.is_wicket AND be.wicket_type IN ('bowled', 'caught', 'lbw', 'stumped', 'hit_wicket', 'direct_out')), 0)::int AS wickets,
      COALESCE(SUM(be.extra_runs) FILTER (WHERE be.bowler_id = p.player_id AND be.delivery_type IN ('wide', 'no_ball')), 0)::int AS extras,
      COALESCE((SELECT COUNT(*) FROM bowler_overs bo WHERE bo.player_id = p.player_id AND bo.legal_balls = 6 AND bo.bowler_runs <= 0), 0)::int AS maidens
    FROM dedup_players p
    LEFT JOIN public.ball_events be ON be.match_id = p_match_id AND be.bowler_id = p.player_id
    GROUP BY p.player_id
  ),
  fielding_agg AS (
    SELECT
      p.player_id,
      COALESCE(COUNT(*) FILTER (WHERE be.fielder_id = p.player_id AND be.is_wicket AND be.wicket_type = 'caught'), 0)::int AS catches,
      COALESCE(COUNT(*) FILTER (WHERE be.fielder_id = p.player_id AND be.is_wicket AND be.wicket_type = 'run_out'), 0)::int AS run_outs,
      COALESCE(COUNT(*) FILTER (WHERE be.fielder_id = p.player_id AND be.is_wicket AND be.wicket_type = 'stumped'), 0)::int AS stumpings
    FROM dedup_players p
    LEFT JOIN public.ball_events be ON be.match_id = p_match_id AND be.fielder_id = p.player_id
    GROUP BY p.player_id
  )
  INSERT INTO public.player_match_stats (
    match_id, season_id, category_id, team_id, player_id,
    stat_source, did_bat, runs, balls_faced, fours, sixes, dismissed,
    did_bowl, overs_bowled_raw, balls_bowled, runs_conceded, wickets, maidens, extras,
    catches, run_outs, stumpings, is_verified
  )
  SELECT
    p_match_id,
    v_match.season_id,
    v_match.category_id,
    dp.team_id,
    dp.player_id,
    'live_scored',
    ba.did_bat,
    CASE WHEN ba.did_bat THEN ba.runs ELSE NULL END,
    CASE WHEN ba.did_bat THEN ba.balls_faced ELSE NULL END,
    CASE WHEN ba.did_bat THEN ba.fours ELSE NULL END,
    CASE WHEN ba.did_bat THEN ba.sixes ELSE NULL END,
    CASE WHEN ba.did_bat THEN COALESCE(ba.dismissed, false) ELSE NULL END,
    bwa.did_bowl,
    CASE WHEN bwa.did_bowl THEN ((bwa.balls_bowled / 6)::text || '.' || (bwa.balls_bowled % 6)::text) ELSE NULL END,
    CASE WHEN bwa.did_bowl THEN bwa.balls_bowled ELSE NULL END,
    CASE WHEN bwa.did_bowl THEN bwa.runs_conceded ELSE NULL END,
    CASE WHEN bwa.did_bowl THEN bwa.wickets ELSE NULL END,
    CASE WHEN bwa.did_bowl THEN bwa.maidens ELSE NULL END,
    CASE WHEN bwa.did_bowl THEN bwa.extras ELSE NULL END,
    CASE WHEN fa.catches > 0 THEN fa.catches ELSE NULL END,
    CASE WHEN fa.run_outs > 0 THEN fa.run_outs ELSE NULL END,
    CASE WHEN fa.stumpings > 0 THEN fa.stumpings ELSE NULL END,
    true
  FROM dedup_players dp
  JOIN batting_agg ba ON ba.player_id = dp.player_id
  JOIN bowling_agg bwa ON bwa.player_id = dp.player_id
  JOIN fielding_agg fa ON fa.player_id = dp.player_id;

  UPDATE public.matches SET version = version + 1 WHERE id = p_match_id;
END;
$$;

-- 10. RLS on new tables
ALTER TABLE public.match_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scoring_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_event_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['match_players', 'scoring_audit_log', 'ai_event_suggestions', 'user_roles']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Public read %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Public read %I" ON public.%I FOR SELECT USING (true);', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Role insert %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Role insert %I" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_scoring_role(''any''));', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Role update %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Role update %I" ON public.%I FOR UPDATE TO authenticated USING (public.has_scoring_role(''any'')) WITH CHECK (public.has_scoring_role(''any''));', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Role delete %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Role delete %I" ON public.%I FOR DELETE TO authenticated USING (public.has_scoring_role(''admin''));', t, t);
  END LOOP;
END $$;

-- 11. Enable Supabase Realtime on live scoring & stats tables
DO $$
DECLARE
  rt text;
BEGIN
  FOREACH rt IN ARRAY ARRAY['matches', 'match_innings', 'ball_events', 'player_match_stats', 'team_memberships', 'players']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = rt
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', rt);
    END IF;
  END LOOP;
END $$;

