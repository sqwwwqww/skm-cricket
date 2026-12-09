-- Database Scalability Indexes & Historical Archive Delete Protection
-- Ensures historical records (Tournament, SPL-7, SPL-8, SKM-1, SKM-2) cannot be deleted accidentally.

-- 1. Performance Indexes for High-Traffic Queries
CREATE INDEX IF NOT EXISTS idx_ball_events_innings_seq
  ON public.ball_events(innings_id, sequence_number);

CREATE INDEX IF NOT EXISTS idx_match_innings_match_num
  ON public.match_innings(match_id, innings_number);

CREATE INDEX IF NOT EXISTS idx_matches_status_date
  ON public.matches(status, match_date);

CREATE INDEX IF NOT EXISTS idx_pms_stat_source_match
  ON public.player_match_stats(stat_source, match_id);

CREATE INDEX IF NOT EXISTS idx_team_memberships_season_team
  ON public.team_memberships(season_id, team_id);

-- 2. Historical Archive Delete Protection Trigger
-- Blocks accidental DELETE on historical seasons, historical matches, and historical player_match_stats
-- unless an authorized migration explicitly sets: SET LOCAL skm.allow_historical_delete = 'on';
CREATE OR REPLACE FUNCTION public.prevent_historical_season_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('skm.allow_historical_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF OLD.status = 'historical' THEN
    RAISE EXCEPTION 'Protected historical season "%" (%) cannot be deleted.', OLD.display_name, OLD.id;
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_historical_match_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('skm.allow_historical_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF OLD.match_type = 'historical_import' THEN
    RAISE EXCEPTION 'Protected historical match "%" (%) cannot be deleted.', OLD.title, OLD.id;
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_historical_pms_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('skm.allow_historical_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF OLD.stat_source = 'historical_import' THEN
    RAISE EXCEPTION 'Protected historical player_match_stats row (%) cannot be deleted.', OLD.id;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_historical_seasons ON public.seasons;
CREATE TRIGGER trg_protect_historical_seasons
  BEFORE DELETE ON public.seasons
  FOR EACH ROW EXECUTE FUNCTION public.prevent_historical_season_delete();

DROP TRIGGER IF EXISTS trg_protect_historical_matches ON public.matches;
CREATE TRIGGER trg_protect_historical_matches
  BEFORE DELETE ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.prevent_historical_match_delete();

DROP TRIGGER IF EXISTS trg_protect_historical_pms ON public.player_match_stats;
CREATE TRIGGER trg_protect_historical_pms
  BEFORE DELETE ON public.player_match_stats
  FOR EACH ROW EXECUTE FUNCTION public.prevent_historical_pms_delete();
