import React from 'react';

/**
 * Reusable theme-aware Recharts tooltip component.
 * Reads --skm-chart-tooltip-* CSS variables directly so all 4 color themes
 * and Light/Dark modes stay consistent without per-page tooltip boilerplate.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
  subtitleKey,
}) {
  if (!active || !payload || !payload.length) return null;

  const rowPayload = payload[0]?.payload || null;
  const displayLabel =
    typeof labelFormatter === 'function' ? labelFormatter(label, payload) : label;
  const subtitle =
    subtitleKey && rowPayload && rowPayload[subtitleKey] != null
      ? rowPayload[subtitleKey]
      : null;

  return (
    <div
      className="backdrop-blur-md px-3.5 py-2.5 rounded-xl shadow-xl border text-xs transition-colors duration-200 min-w-[148px]"
      style={{
        backgroundColor: 'var(--skm-chart-tooltip-bg)',
        borderColor: 'var(--skm-chart-tooltip-border)',
        color: 'var(--skm-chart-tooltip-text)',
      }}
    >
      {displayLabel !== undefined && displayLabel !== null && displayLabel !== '' && (
        <div
          className="font-semibold text-sm leading-snug mb-1"
          style={{ color: 'var(--skm-chart-tooltip-text)' }}
        >
          {displayLabel}
        </div>
      )}

      {subtitle !== null && subtitle !== '' && (
        <div
          className="text-[11px] opacity-75 mb-1.5 leading-snug"
          style={{ color: 'var(--skm-chart-tooltip-text)' }}
        >
          {subtitle}
        </div>
      )}

      <div className="space-y-1">
        {payload.map((entry, idx) => {
          if (!entry) return null;
          const swatchColor =
            entry.color || entry.stroke || entry.fill || 'var(--skm-chart-1)';
          const formattedValue =
            typeof valueFormatter === 'function'
              ? valueFormatter(entry.value, entry.name, entry, payload)
              : typeof entry.value === 'number'
                ? entry.value.toLocaleString('en-IN')
                : entry.value ?? '—';

          return (
            <div
              key={`${entry.dataKey || entry.name || 'series'}-${idx}`}
              className="flex items-center justify-between gap-4 py-0.5"
            >
              <span
                className="flex items-center gap-2 opacity-85 min-w-0"
                style={{ color: 'var(--skm-chart-tooltip-text)' }}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full ring-1 ring-white/30 shrink-0"
                  style={{ backgroundColor: swatchColor }}
                />
                <span className="truncate">{entry.name}</span>
              </span>
              <span
                className="font-mono font-semibold tabular-nums shrink-0"
                style={{ color: 'var(--skm-chart-tooltip-text)' }}
              >
                {formattedValue}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default ChartTooltip;
