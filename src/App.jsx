import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { DataProvider } from './context/DataContext';
import { FilterProvider } from './context/FilterContext';
import { AppShell } from './components/layout/AppShell';
import { AdminAccessGate } from './components/auth/AdminAccessGate';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

// Set to false whenever you want to re-open the website to public viewers.
const SITE_ADMIN_LOCK_ENABLED = true;
import { LoadingSkeleton } from './components/ui/AnimatedPrimitives';

const OverviewPage = lazy(() =>
  import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const PlayersPage = lazy(() =>
  import('./pages/PlayersPage').then((m) => ({ default: m.PlayersPage }))
);
const PlayerProfilePage = lazy(() =>
  import('./pages/PlayerProfilePage').then((m) => ({ default: m.PlayerProfilePage }))
);
const BattingPage = lazy(() =>
  import('./pages/BattingPage').then((m) => ({ default: m.BattingPage }))
);
const BowlingPage = lazy(() =>
  import('./pages/BowlingPage').then((m) => ({ default: m.BowlingPage }))
);
const FieldingPage = lazy(() =>
  import('./pages/FieldingPage').then((m) => ({ default: m.FieldingPage }))
);
const TeamsPage = lazy(() =>
  import('./pages/TeamsPage').then((m) => ({ default: m.TeamsPage }))
);
const MatchesPage = lazy(() =>
  import('./pages/MatchesPage').then((m) => ({ default: m.MatchesPage }))
);
const LiveScoringPage = lazy(() =>
  import('./pages/LiveScoringPage').then((m) => ({ default: m.LiveScoringPage }))
);
const LiveMatchPublicPage = lazy(() =>
  import('./pages/LiveMatchPublicPage').then((m) => ({ default: m.LiveMatchPublicPage }))
);
const LiveBroadcastOverlayPage = lazy(() =>
  import('./pages/LiveBroadcastOverlayPage').then((m) => ({ default: m.LiveBroadcastOverlayPage }))
);
const OverlayPreviewPage = lazy(() =>
  import('./pages/OverlayPreviewPage').then((m) => ({ default: m.OverlayPreviewPage }))
);
const SeasonsPage = lazy(() =>
  import('./pages/SeasonsPage').then((m) => ({ default: m.SeasonsPage }))
);
const LeaderboardsPage = lazy(() =>
  import('./pages/LeaderboardsPage').then((m) => ({ default: m.LeaderboardsPage }))
);
const RecordsPage = lazy(() =>
  import('./pages/RecordsPage').then((m) => ({ default: m.RecordsPage }))
);
const SettingsAdminPage = lazy(() =>
  import('./pages/SettingsAdminPage').then((m) => ({ default: m.SettingsAdminPage }))
);

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ThemeProvider>
          <DataProvider>
            <FilterProvider>
              <AdminAccessGate enabled={SITE_ADMIN_LOCK_ENABLED}>
                <AppShell>
                <Suspense fallback={<LoadingSkeleton rows={6} />}>
                  <Routes>
                    <Route path="/" element={<OverviewPage />} />
                    <Route path="/players" element={<PlayersPage />} />
                    <Route path="/players/:id" element={<PlayerProfilePage />} />
                    <Route path="/batting" element={<BattingPage />} />
                    <Route path="/bowling" element={<BowlingPage />} />
                    <Route path="/fielding" element={<FieldingPage />} />
                    <Route path="/teams" element={<TeamsPage />} />
                    <Route path="/matches" element={<MatchesPage />} />
                    <Route path="/matches/:id/score" element={<LiveScoringPage />} />
                    <Route path="/matches/:id/live" element={<LiveMatchPublicPage />} />
                    <Route path="/matches/:id/overlay" element={<LiveBroadcastOverlayPage />} />
                    <Route path="/overlay/live" element={<LiveBroadcastOverlayPage />} />
                    <Route path="/overlay/preview" element={<OverlayPreviewPage />} />
                    <Route path="/overlay" element={<Navigate to="/overlay/live" replace />} />
                    <Route path="/seasons" element={<SeasonsPage />} />
                    <Route path="/leaderboards" element={<LeaderboardsPage />} />
                    <Route path="/records" element={<RecordsPage />} />
                    <Route path="/settings" element={<SettingsAdminPage />} />
                    <Route path="/admin" element={<Navigate to="/settings" replace />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
                </AppShell>
              </AdminAccessGate>
            </FilterProvider>
          </DataProvider>
        </ThemeProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
