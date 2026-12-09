import React, { useEffect, useId, useMemo, useState } from 'react';
import { Plus, X, Check } from 'lucide-react';
import {
  compareSeasonsNewestFirst,
  createOrValidateNewSeason,
  isActiveOrUpcomingSeason,
} from '../../lib/seasonUtils';

/**
 * Season selector scoped to current/upcoming seasons (excludes completed historical seasons)
 * with inline "Enter New Season" creation (e.g. SKM-3).
 */
export function SeasonSelectorWithCreate({
  seasons,
  value,
  onChange,
  session,
  reload,
  label = 'SKM Season',
  onError,
  draftName = '',
  onDraftNameChange,
  draftYear = String(new Date().getFullYear()),
  onDraftYearChange,
  creatingOverride = false,
  onCreatingOverrideChange,
}) {
  const controlId = useId();
  const activeSeasons = useMemo(
    () => seasons.filter(isActiveOrUpcomingSeason).sort(compareSeasonsNewestFirst),
    [seasons]
  );

  const [internalCreating, setInternalCreating] = useState(false);
  const [internalName, setInternalName] = useState('');
  const [internalYear, setInternalYear] = useState(String(new Date().getFullYear()));
  const [busy, setBusy] = useState(false);

  const isControlledDraft = typeof onDraftNameChange === 'function';
  const nameVal = isControlledDraft ? draftName : internalName;
  const setNameVal = isControlledDraft ? onDraftNameChange : setInternalName;
  const yearVal = typeof onDraftYearChange === 'function' ? draftYear : internalYear;
  const setYearVal = typeof onDraftYearChange === 'function' ? onDraftYearChange : setInternalYear;

  const isCreating =
    typeof onCreatingOverrideChange === 'function'
      ? creatingOverride || activeSeasons.length === 0
      : internalCreating || activeSeasons.length === 0;

  const setCreating = (next) => {
    if (typeof onCreatingOverrideChange === 'function') onCreatingOverrideChange(next);
    else setInternalCreating(next);
  };

  useEffect(() => {
    if (activeSeasons.length > 0 && !activeSeasons.some((s) => s.id === value)) {
      onChange(activeSeasons[0].id);
    } else if (activeSeasons.length === 0 && value) {
      onChange('');
    }
  }, [activeSeasons, value, onChange]);

  const handleCreateSeason = async () => {
    if (onError) onError(null);
    if (!session) {
      if (onError) onError('Please sign in via Settings to create a new season.');
      return;
    }
    setBusy(true);
    try {
      const created = await createOrValidateNewSeason({
        name: nameVal,
        year: yearVal,
        existingSeasons: seasons,
      });
      await reload();
      onChange(created.id);
      setNameVal('');
      setCreating(false);
    } catch (err) {
      if (onError) onError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!busy && nameVal.trim()) {
        handleCreateSeason();
      }
    } else if (e.key === 'Escape' && activeSeasons.length > 0) {
      e.preventDefault();
      if (onError) onError(null);
      setCreating(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between mb-1 gap-x-2 gap-y-1">
        <label htmlFor={controlId} className="block text-xs font-semibold text-ink-muted">
          {label}
        </label>
        {activeSeasons.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (onError) onError(null);
              setCreating(!isCreating);
            }}
            className="text-[11px] font-semibold text-accent-text hover:underline inline-flex items-center gap-0.5 transition-colors duration-200 shrink-0"
          >
            {isCreating ? (
              <>
                <X className="w-3 h-3" /> Back to list
              </>
            ) : (
              <>
                <Plus className="w-3 h-3" /> New Season
              </>
            )}
          </button>
        )}
      </div>

      {isCreating ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap min-[420px]:flex-nowrap gap-1.5">
            <input
              id={controlId}
              type="text"
              value={nameVal}
              onChange={(e) => setNameVal(e.target.value)}
              onKeyDown={handleInputKeyDown}
              aria-label="New season name"
              placeholder="Enter new season (e.g. SKM-3)"
              className="w-full min-[420px]:w-auto min-[420px]:flex-1 min-w-0 h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors duration-200"
            />
            <input
              type="number"
              value={yearVal}
              onChange={(e) => setYearVal(e.target.value)}
              onKeyDown={handleInputKeyDown}
              aria-label="Season year"
              className="flex-1 min-[420px]:flex-none min-[420px]:w-20 min-w-[78px] h-10 px-2.5 rounded-xl border border-line bg-surface text-ink text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors duration-200"
            />
            <button
              type="button"
              disabled={busy || !session || !nameVal.trim()}
              onClick={handleCreateSeason}
              title="Create season"
              className="h-10 px-3 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-contrast text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors duration-200"
            >
              <Check className="w-3.5 h-3.5" />
              {busy ? 'Adding...' : 'Add'}
            </button>
          </div>
          <p className="text-[11px] text-ink-muted leading-snug">
            Completed past seasons are hidden. Enter your upcoming season (e.g. SKM-3).
          </p>
        </div>
      ) : (
        <select
          id={controlId}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-10 px-3 rounded-xl border border-line bg-surface text-ink text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors duration-200"
        >
          {activeSeasons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.display_name} ({s.year || 'Active'})
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
