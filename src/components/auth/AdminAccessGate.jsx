import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Lock, LogIn, ShieldCheck, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCricketData } from '../../context/DataContext';

/**
 * Temporary admin-only access gate.
 * When enabled, public visitors see only this clean admin login screen
 * (no sidebar, stats, players, or matches).
 * Broadcast overlay routes (/overlay/live, /matches/:id/overlay) stay open
 * so YouTube / PRISM Live streaming continues uninterrupted.
 */
export function AdminAccessGate({ enabled = true, children }) {
  const location = useLocation();
  const { session } = useCricketData();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const isOverlayRoute =
    location.pathname === '/overlay' ||
    location.pathname === '/overlay/' ||
    location.pathname === '/overlay/live' ||
    location.pathname === '/overlay/live/' ||
    /^\/matches\/[^/]+\/overlay\/?$/.test(location.pathname);

  if (!enabled || isOverlayRoute || session) {
    return children;
  }

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authErr) throw authErr;
    } catch (err) {
      setError(err.message || 'Invalid admin email or password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] w-full flex items-center justify-center p-4 bg-surface-page text-ink">
      <div className="analytics-card w-full max-w-md p-6 sm:p-8 shadow-2xl space-y-6 border-line-strong">
        <div className="text-center space-y-3">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-accent/15 border border-accent/35 text-accent-text flex items-center justify-center shadow-sm">
            <Lock className="w-7 h-7" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.18em] text-accent-text">
              SKM Society Cricket
            </div>
            <h1 className="text-2xl font-display font-extrabold text-ink mt-1">
              Admin Sign-In Required
            </h1>
            <p className="text-sm text-ink-muted mt-1.5 leading-relaxed">
              Match stats are temporarily paused for updates. Sign in with your admin account to score live and view all statistics.
            </p>
          </div>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="admin-gate-email" className="block text-xs font-semibold text-ink-muted mb-1.5">
              Admin Email
            </label>
            <input
              id="admin-gate-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              className="w-full h-11 px-3.5 rounded-xl border border-line bg-surface text-ink text-sm focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="admin-gate-password" className="block text-xs font-semibold text-ink-muted mb-1.5">
              Password
            </label>
            <input
              id="admin-gate-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full h-11 px-3.5 rounded-xl border border-line bg-surface text-ink text-sm focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span>{busy ? 'Signing in...' : 'Sign In as Admin'}</span>
          </button>
        </form>

        <div className="pt-2 border-t border-line flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
          <ShieldCheck className="w-3.5 h-3.5 text-accent-text" />
          <span>Public viewing will be re-enabled once stats are verified.</span>
        </div>
      </div>
    </div>
  );
}
