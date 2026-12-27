import React, { useEffect, useRef, useState } from 'react';

const CELEBRATION_DURATIONS = {
  four: 4200,
  six: 4800,
  fifty: 5500,
  century: 6000,
};

const PALETTES = {
  four: ['#38bdf8', '#0ea5e9', '#e0f2fe', '#ffffff', '#facc15'],
  six: ['#10b981', '#34d399', '#facc15', '#fbbf24', '#ffffff', '#fde68a'],
  fifty: ['#f59e0b', '#fbbf24', '#fde047', '#fef3c7', '#ffffff', '#10b981'],
  century: ['#facc15', '#fbbf24', '#f59e0b', '#fef08a', '#ffffff', '#fb923c', '#34d399'],
};

/**
 * Pure detector: compares previous deliveries vs next deliveries for a live match
 * and returns the highest-priority celebration event (if any) without mutating state.
 * Priority: century > fifty > six > four
 */
export function detectCelebrationEvent({
  match,
  nextDeliveries,
  seenBallIds,
  triggeredMilestones,
  playersMap,
}) {
  if (!match || match.status !== 'live' || !Array.isArray(nextDeliveries)) {
    return null;
  }

  // First load seeding is handled by caller — only process truly unseen balls
  const newBalls = nextDeliveries.filter((d) => {
    if (!d?.id || String(d.id).startsWith('temp-')) return false;
    if (seenBallIds.has(d.id)) return false;
    if (d.is_edited) return false;
    return true;
  });

  if (newBalls.length === 0) return null;

  // Compute individual batter runs per innings from ALL deliveries sorted chronologically
  const sortedAll = [...nextDeliveries].sort(
    (a, b) => (a.sequence_number || 0) - (b.sequence_number || 0)
  );
  const newBallIdSet = new Set(newBalls.map((b) => b.id));

  // Track cumulative runs before each new ball for exact milestone crossing (e.g. 49 -> 51)
  const batterRunsByInnings = new Map(); // `${innings_id}:${player_id}` -> runs
  let bestEvent = null;
  const priority = { four: 1, six: 2, fifty: 3, century: 4 };

  const consider = (evt) => {
    if (!evt) return;
    if (!bestEvent || priority[evt.type] > priority[bestEvent.type]) {
      bestEvent = evt;
    }
  };

  for (const d of sortedAll) {
    const key = d.striker_id && d.innings_id ? `${d.innings_id}:${d.striker_id}` : null;
    const prevRuns = key ? batterRunsByInnings.get(key) || 0 : 0;
    const addedRuns = Number(d.runs_off_bat || 0);
    const nextRuns = prevRuns + addedRuns;
    if (key) batterRunsByInnings.set(key, nextRuns);

    if (!newBallIdSet.has(d.id)) continue;

    // Guard against stale balls (e.g. reconnecting after a long pause)
    const createdMs = d.created_at ? Date.parse(d.created_at) : NaN;
    const isFresh = Number.isNaN(createdMs) || Date.now() - createdMs < 60000;
    if (!isFresh) continue;

    // Individual milestone detection (never team totals; works across Male, Female & Kids)
    if (key && d.striker_id) {
      const playerName = (playersMap?.get(d.striker_id)?.full_name || 'BATTER').toUpperCase();
      const milestone100Key = `${key}:100`;
      const milestone50Key = `${key}:50`;

      if (prevRuns < 100 && nextRuns >= 100 && !triggeredMilestones.has(milestone100Key)) {
        triggeredMilestones.add(milestone100Key);
        triggeredMilestones.add(milestone50Key);
        consider({
          id: `${d.id}-100`,
          type: 'century',
          headline: 'CENTURY!',
          subheadline: '100 RUNS',
          playerName,
          durationMs: CELEBRATION_DURATIONS.century,
        });
      } else if (prevRuns < 50 && nextRuns >= 50 && !triggeredMilestones.has(milestone50Key)) {
        triggeredMilestones.add(milestone50Key);
        consider({
          id: `${d.id}-50`,
          type: 'fifty',
          headline: 'HALF CENTURY!',
          subheadline: '50 RUNS',
          playerName,
          durationMs: CELEBRATION_DURATIONS.fifty,
        });
      }
    }

    // Boundary celebrations (NO player name, NO individual score)
    if (d.is_six) {
      consider({
        id: `${d.id}-6`,
        type: 'six',
        headline: 'SIX!',
        subheadline: null,
        playerName: null,
        durationMs: CELEBRATION_DURATIONS.six,
      });
    } else if (d.is_four) {
      consider({
        id: `${d.id}-4`,
        type: 'four',
        headline: 'FOUR!',
        subheadline: null,
        playerName: null,
        durationMs: CELEBRATION_DURATIONS.four,
      });
    }
  }

  return bestEvent;
}

/** Seeds seenBallIds & triggeredMilestones on first load so refreshes never replay old celebrations. */
export function seedCelebrationState(deliveries, seenBallIds, triggeredMilestones) {
  const runsMap = new Map();
  const sorted = [...(deliveries || [])].sort(
    (a, b) => (a.sequence_number || 0) - (b.sequence_number || 0)
  );
  for (const d of sorted) {
    if (d?.id && !String(d.id).startsWith('temp-')) {
      seenBallIds.add(d.id);
    }
    if (d?.striker_id && d?.innings_id) {
      const key = `${d.innings_id}:${d.striker_id}`;
      const nextRuns = (runsMap.get(key) || 0) + Number(d.runs_off_bat || 0);
      runsMap.set(key, nextRuns);
      if (nextRuns >= 50) triggeredMilestones.add(`${key}:50`);
      if (nextRuns >= 100) triggeredMilestones.add(`${key}:100`);
    }
  }
}

function CelebrationCanvas({ type, eventId }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = null;
    let width = (canvas.width = canvas.offsetWidth || window.innerWidth);
    let height = (canvas.height = canvas.offsetHeight || window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = canvas.offsetWidth || window.innerWidth;
      height = canvas.height = canvas.offsetHeight || window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const colors = PALETTES[type] || PALETTES.four;
    const particles = [];

    const spawnBurst = (cx, cy, count, speedMin, speedMax, shapeMix = 'both') => {
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        const isRibbon =
          shapeMix === 'ribbon' || (shapeMix === 'both' && Math.random() > 0.45);
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (isRibbon ? 1.5 : 0.8),
          size: isRibbon ? 5 + Math.random() * 6 : 2.5 + Math.random() * 3.5,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 1,
          decay: isRibbon ? 0.008 + Math.random() * 0.007 : 0.014 + Math.random() * 0.012,
          gravity: isRibbon ? 0.14 : 0.09,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.28,
          isRibbon,
        });
      }
    };

    const spawnPopper = (originX, originY, dirX, count) => {
      for (let i = 0; i < count; i += 1) {
        const spread = (Math.random() - 0.5) * 0.9;
        const angle = (dirX > 0 ? -Math.PI * 0.3 : -Math.PI * 0.7) + spread;
        const speed = 7 + Math.random() * 11;
        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 5 + Math.random() * 6,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 1,
          decay: 0.007 + Math.random() * 0.006,
          gravity: 0.18,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.3,
          isRibbon: true,
        });
      }
    };

    const timers = [];
    const schedule = (ms, fn) => {
      const id = window.setTimeout(fn, ms);
      timers.push(id);
    };

    if (type === 'four') {
      spawnBurst(width * 0.5, height * 0.42, 65, 3, 11);
      spawnPopper(width * 0.12, height * 0.68, 1, 32);
      spawnPopper(width * 0.88, height * 0.68, -1, 32);
    } else if (type === 'six') {
      spawnBurst(width * 0.5, height * 0.42, 95, 4, 14);
      spawnPopper(width * 0.1, height * 0.72, 1, 45);
      spawnPopper(width * 0.9, height * 0.72, -1, 45);
      schedule(450, () => {
        spawnBurst(width * 0.28, height * 0.28, 60, 2.5, 9.5);
        spawnBurst(width * 0.72, height * 0.28, 60, 2.5, 9.5);
      });
      schedule(1000, () => spawnBurst(width * 0.5, height * 0.22, 65, 3, 10));
    } else if (type === 'fifty') {
      spawnBurst(width * 0.5, height * 0.4, 110, 4, 14);
      spawnPopper(width * 0.08, height * 0.74, 1, 55);
      spawnPopper(width * 0.92, height * 0.74, -1, 55);
      schedule(500, () => {
        spawnBurst(width * 0.25, height * 0.26, 70, 3, 10);
        spawnBurst(width * 0.75, height * 0.26, 70, 3, 10);
      });
      schedule(1200, () => {
        spawnPopper(width * 0.15, height * 0.72, 1, 40);
        spawnPopper(width * 0.85, height * 0.72, -1, 40);
      });
      schedule(1800, () => spawnBurst(width * 0.5, height * 0.25, 80, 3, 11));
    } else if (type === 'century') {
      spawnBurst(width * 0.5, height * 0.4, 140, 4, 16);
      spawnPopper(width * 0.06, height * 0.76, 1, 70);
      spawnPopper(width * 0.94, height * 0.76, -1, 70);
      schedule(450, () => {
        spawnBurst(width * 0.22, height * 0.24, 85, 3, 11);
        spawnBurst(width * 0.78, height * 0.24, 85, 3, 11);
      });
      schedule(1000, () => {
        spawnBurst(width * 0.5, height * 0.2, 95, 3.5, 12);
        spawnPopper(width * 0.12, height * 0.74, 1, 45);
        spawnPopper(width * 0.88, height * 0.74, -1, 45);
      });
      schedule(1750, () => {
        spawnBurst(width * 0.3, height * 0.32, 75, 2.5, 10);
        spawnBurst(width * 0.7, height * 0.32, 75, 2.5, 10);
      });
      schedule(2500, () => spawnBurst(width * 0.5, height * 0.26, 100, 3, 12));
    }

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.985;
        p.alpha -= p.decay;
        p.rotation += p.spin;

        if (p.alpha <= 0 || p.y > height + 30) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.isRibbon) {
          ctx.fillRect(-p.size, -p.size * 0.38, p.size * 2, p.size * 0.76);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', onResize);
      timers.forEach((id) => window.clearTimeout(id));
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [type, eventId]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    />
  );
}

/**
 * Transparent broadcast-friendly IPL-style celebration overlay.
 * Keeps the lower-third scoreboard completely visible while animating in center screen.
 */
export function BroadcastCelebrationOverlay({ event, onDone }) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!event) return undefined;
    setExiting(false);
    const total = event.durationMs || CELEBRATION_DURATIONS[event.type] || 4500;
    const exitTimer = window.setTimeout(() => setExiting(true), Math.max(500, total - 450));
    const doneTimer = window.setTimeout(() => onDone?.(), total);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [event, onDone]);

  if (!event) return null;

  const isCentury = event.type === 'century';
  const isFifty = event.type === 'fifty';
  const isSix = event.type === 'six';

  const ringColor = isCentury
    ? 'border-amber-300/90 shadow-[0_0_80px_rgba(250,204,21,0.75)]'
    : isFifty
      ? 'border-amber-400/80 shadow-[0_0_65px_rgba(251,191,36,0.65)]'
      : isSix
        ? 'border-emerald-300/85 shadow-[0_0_60px_rgba(16,185,129,0.65)]'
        : 'border-sky-300/85 shadow-[0_0_50px_rgba(56,189,248,0.6)]';

  const cardBg = isCentury
    ? 'from-[#1f1300]/95 via-[#3b2500]/95 to-[#1f1300]/95 border-amber-300'
    : isFifty
      ? 'from-[#1f1400]/92 via-[#2f1f00]/92 to-[#1f1400]/92 border-amber-400'
      : isSix
        ? 'from-[#042419]/92 via-[#063c29]/92 to-[#042419]/92 border-emerald-300'
        : 'from-[#041b2e]/92 via-[#062c49]/92 to-[#041b2e]/92 border-sky-300';

  const headlineGrad = isCentury
    ? 'from-yellow-100 via-amber-300 to-yellow-500'
    : isFifty
      ? 'from-amber-100 via-yellow-300 to-amber-500'
      : isSix
        ? 'from-emerald-100 via-yellow-200 to-emerald-400'
        : 'from-sky-100 via-cyan-200 to-sky-400';

  return (
    <div
      className={`fixed inset-0 z-[40] pointer-events-none overflow-hidden flex items-center justify-center pb-16 sm:pb-20 transition-opacity duration-400 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
      aria-live="polite"
    >
      {/* Stadium Light Beams for Fifty & Century */}
      {(isFifty || isCentury) && (
        <>
          <div className="skm-celeb-beam skm-celeb-beam-left" aria-hidden="true" />
          <div className="skm-celeb-beam skm-celeb-beam-right" aria-hidden="true" />
        </>
      )}

      {/* Confetti / Fireworks Particle Canvas */}
      <CelebrationCanvas type={event.type} eventId={event.id} />

      {/* Center Celebration Graphic */}
      <div className="relative flex items-center justify-center">
        {/* Expanding Shockwave Ring */}
        <div
          className={`absolute rounded-full border-4 ${ringColor} ${
            isCentury ? 'w-52 h-52 sm:w-80 sm:h-80' : 'w-44 h-44 sm:w-64 sm:h-64'
          } animate-skm-celeb-ring`}
          aria-hidden="true"
        />
        {(isSix || isFifty || isCentury) && (
          <div
            className={`absolute rounded-full border-2 ${ringColor} ${
              isCentury ? 'w-60 h-60 sm:w-96 sm:h-96' : 'w-48 h-48 sm:w-72 sm:h-72'
            } animate-skm-celeb-ring-delayed`}
            aria-hidden="true"
          />
        )}

        {/* Main Broadcast Badge */}
        <div
          className={`relative rounded-2xl sm:rounded-3xl border-2 bg-gradient-to-br ${cardBg} shadow-[0_20px_70px_rgba(0,0,0,0.65)] backdrop-blur-md text-center overflow-hidden animate-skm-celeb-pop ${
            isCentury
              ? 'px-8 py-5 sm:px-14 sm:py-8'
              : isFifty
                ? 'px-7 py-4 sm:px-12 sm:py-7'
                : 'px-8 py-4 sm:px-12 sm:py-6'
          }`}
        >
          {/* Shimmer sweep */}
          <div className="animate-skm-celeb-shine" aria-hidden="true" />

          {event.subheadline && (
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400 text-[#18110B] text-[10px] sm:text-xs font-black tracking-[0.2em] uppercase mb-2 shadow">
              {isCentury ? '★ ' : ''}{event.subheadline}{isCentury ? ' ★' : ''}
            </div>
          )}

          <div
            className={`font-display font-black tracking-wider uppercase leading-none bg-gradient-to-b ${headlineGrad} bg-clip-text text-transparent drop-shadow-[0_4px_18px_rgba(0,0,0,0.55)] ${
              isCentury
                ? 'text-5xl sm:text-8xl'
                : isFifty
                  ? 'text-4xl sm:text-7xl'
                  : isSix
                    ? 'text-6xl sm:text-8xl'
                    : 'text-5xl sm:text-7xl'
            }`}
          >
            {event.headline}
          </div>

          {event.playerName && (
            <div className="mt-2.5 sm:mt-3.5 text-lg sm:text-3xl font-display font-extrabold tracking-wide text-white uppercase drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]">
              {event.playerName}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
