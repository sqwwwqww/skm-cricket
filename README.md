# SKM Society Cricket — Official Statistics & Analytics Platform

A modern, publicly accessible society cricket analytics platform powered by **React + JavaScript + Vite + Tailwind CSS + Recharts + Supabase PostgreSQL**, built for historical tournament archives and ready for future live scoring.

## Features Implemented

- **Live Supabase PostgreSQL Backend & RLS** ([supabase/schema.sql](file:///d:/skm-socreboard/supabase/schema.sql)):
  - Relational tables for `categories` (`Male`, `Female`, `Kids`), `seasons`, `teams`, `players`, `team_memberships` (season & category specific), `matches`, `player_match_stats`, `import_batches`, `data_quality_flags`, `duplicate_player_candidates`, `season_standings`, plus future live-scoring tables (`match_innings`, `ball_events`).
  - Public read-only access via Row Level Security; all writes require authenticated Admin login.
- **Historical Data Migration with Full Traceability** ([scripts/import_historical_data.mjs](file:///d:/skm-socreboard/scripts/import_historical_data.mjs)):
  - Imported all `1,912` rows from `Raw Data` and seasonal team rosters from `SKM -2`, `SKM-1`, and `SPL-8`.
  - Preserves `source_row_number`, `raw_date`, `raw_match_label`, `raw_category`, `raw_player_name`, and `raw_payload`.
  - Flags invalid dates (`2022-26-22`), non-standard date formats (`2020-1-23`), category anomalies (`Rita Mehta` in Male `SPL-7`), and ambiguous match labels without silently modifying historical values.
  - Queues spelling/name variations (`Anu Bagadia` vs `Anu Bagadiya`, `Ashit` vs `Ashit Bhavsar`, `Subhash Dave` vs `Subhash Dve`, etc.) for admin review before merging.
  - `Kids` category is present and inactive (`is_active = false`) until Kids tournament data is imported.
- **Pages & Navigation**:
  - **Overview** (`/`) — KPI cards, global filters, performance summary, Batting/Bowling/Fielding leaderboards, and Recharts visualizations.
  - **Players** (`/players`) & **Player Profiles** (`/players/:id`) — Career batting/bowling/fielding matrices, season-wise breakdown, match-by-match log, graphs, and achievements.
  - **Batting** (`/batting`), **Bowling** (`/bowling`), **Fielding** (`/fielding`) — Dedicated rankings with qualification filters.
  - **Teams** (`/teams`) — Season-specific squad rosters and team performance.
  - **Matches** (`/matches`) — Historical match scorecards and player performance breakdown.
  - **Seasons** (`/seasons`) — Individual tournament views and combined All-Time view.
  - **Leaderboards** (`/leaderboards`) & **Records** (`/records`).
  - **Settings & Admin Panel** (`/settings`) — Supabase Auth login, Excel/CSV import wizard with preview & validation report, flagged records queue, duplicate identity merge tool, entity management, and stats editor.

## Local Development

```bash
npm install
npm run dev
```

## Vercel Deployment

1. Connect the repository to Vercel (Framework Preset: **Vite**).
2. Add Environment Variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. SPA routing is configured via `vercel.json`.

