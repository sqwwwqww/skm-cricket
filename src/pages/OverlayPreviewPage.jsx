import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Tv, Upload, Youtube, Copy, Check, Maximize2, ArrowLeft } from 'lucide-react';
import { useCricketData } from '../context/DataContext';
import { LiveBroadcastOverlayPage } from './LiveBroadcastOverlayPage';

function extractYouTubeId(rawUrl) {
  const input = (rawUrl || '').trim();
  if (!input) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return input;
  try {
    const u = new URL(input.startsWith('http') ? input : `https://${input}`);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return id && id.length === 11 ? id : null;
    }
    const vParam = u.searchParams.get('v');
    if (vParam && vParam.length === 11) return vParam;
    const parts = u.pathname.split('/').filter(Boolean);
    const markerIdx = parts.findIndex((p) => p === 'live' || p === 'shorts' || p === 'embed');
    if (markerIdx !== -1 && parts[markerIdx + 1]?.length === 11) {
      return parts[markerIdx + 1];
    }
  } catch {
    return null;
  }
  return null;
}

export function OverlayPreviewPage() {
  const { matches } = useCricketData();
  const stageRef = useRef(null);

  const [ytInput, setYtInput] = useState('');
  const [ytId, setYtId] = useState(null);
  const [ytError, setYtError] = useState(null);
  const [localVideoUrl, setLocalVideoUrl] = useState(null);
  const [localVideoName, setLocalVideoName] = useState('');
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [copied, setCopied] = useState(false);

  const liveOrRecentMatches = useMemo(
    () =>
      (matches || [])
        .filter((m) => m.match_type === 'live_scored')
        .sort((a, b) => {
          if (a.status === 'live' && b.status !== 'live') return -1;
          if (b.status === 'live' && a.status !== 'live') return 1;
          return (b.match_number || 0) - (a.match_number || 0);
        }),
    [matches]
  );

  useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  const handleLoadYouTube = (e) => {
    e.preventDefault();
    const id = extractYouTubeId(ytInput);
    if (!id) {
      setYtError('Could not read a valid YouTube video ID. Paste a full youtube.com or youtu.be link.');
      return;
    }
    if (localVideoUrl) {
      URL.revokeObjectURL(localVideoUrl);
      setLocalVideoUrl(null);
      setLocalVideoName('');
    }
    setYtError(null);
    setYtId(id);
  };

  const handlePickLocalVideo = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    const url = URL.createObjectURL(file);
    setYtId(null);
    setYtError(null);
    setLocalVideoUrl(url);
    setLocalVideoName(file.name);
  };

  const overlayPath = selectedMatchId ? `/matches/${selectedMatchId}/overlay` : '/overlay/live';
  const fullOverlayUrl = `${window.location.origin}${overlayPath}`;

  const handleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      el.requestFullscreen?.();
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/matches"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Matches
          </Link>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Tv className="w-6 h-6 text-amber-500" />
            Live Overlay Video Tester
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Test how the real-time scoreboard bar looks & updates over any existing YouTube video or phone clip — no live channel needed.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(fullOverlayUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-sm transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied PRISM Link!' : 'Copy PRISM / OBS URL'}
        </button>
      </div>

      {/* Controls */}
      <div className="analytics-card p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <form onSubmit={handleLoadYouTube} className="lg:col-span-6 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Youtube className="w-4 h-4 text-rose-500" />
            Paste Any Existing YouTube Video Link
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="flex-1 rounded-xl border px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:opacity-90 text-white text-xs font-bold shrink-0"
            >
              Load Video
            </button>
          </div>
          {ytError && <p className="text-xs text-rose-500 font-medium">{ytError}</p>}
        </form>

        <div className="lg:col-span-3 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Upload className="w-4 h-4 text-emerald-500" />
            Or Pick Phone / PC Video
          </label>
          <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer truncate">
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{localVideoName || 'Choose .mp4 / .mov clip'}</span>
            <input
              type="file"
              accept="video/*"
              onChange={handlePickLocalVideo}
              className="sr-only"
            />
          </label>
        </div>

        <div className="lg:col-span-3 space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Scoreboard Match Source
          </label>
          <select
            value={selectedMatchId}
            onChange={(e) => setSelectedMatchId(e.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-sm"
          >
            <option value="">Auto-Follow LIVE Match (/overlay/live)</option>
            {liveOrRecentMatches.map((m) => (
              <option key={m.id} value={m.id}>
                [{m.status.toUpperCase()}] {m.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 16:9 Broadcast Stage */}
      <div
        ref={stageRef}
        className="relative w-full aspect-video rounded-2xl overflow-hidden bg-gradient-to-b from-emerald-950 via-slate-950 to-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl"
      >
        {ytId ? (
          <iframe
            title="YouTube Preview Video"
            src={`https://www.youtube.com/embed/${ytId}?autoplay=1&mute=1&playsinline=1&rel=0`}
            className="absolute inset-0 w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : localVideoUrl ? (
          <video
            src={localVideoUrl}
            controls
            autoPlay
            loop
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-cover bg-black"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 text-slate-300">
            <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-3">
              <Tv className="w-7 h-7 text-amber-400" />
            </div>
            <p className="text-sm sm:text-base font-bold text-white">
              Paste your posted YouTube video link or pick a video clip above
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-md">
              The live scoreboard bar at the bottom updates automatically from Supabase every time a ball is scored.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={handleFullscreen}
          className="absolute top-3 right-3 z-30 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white text-xs font-semibold border border-white/15"
          title="Toggle Fullscreen"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Fullscreen</span>
        </button>

        {/* Live Broadcast Scoreboard Overlay sitting directly over the video */}
        <div className="absolute inset-0 pointer-events-none z-20">
          <LiveBroadcastOverlayPage embedded matchIdOverride={selectedMatchId || null} />
        </div>
      </div>
    </div>
  );
}

