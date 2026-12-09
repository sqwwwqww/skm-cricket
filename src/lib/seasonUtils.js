import { supabase } from './supabase';

export function isActiveOrUpcomingSeason(season) {
  return season && season.status !== 'historical' && season.status !== 'completed';
}

const SEASON_STATUS_RANK = { live: 3, upcoming: 2, completed: 1, historical: 0 };

/**
 * Sort seasons newest-first:
 * 1) Higher year first
 * 2) Active/upcoming statuses (live -> upcoming -> completed -> historical)
 * 3) Most recently created first
 * 4) Natural numeric name descending (e.g. SKM-3 before SKM-2 before SKM-1)
 */
export function compareSeasonsNewestFirst(a, b) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;

  const yearDiff = (b.year || 0) - (a.year || 0);
  if (yearDiff !== 0) return yearDiff;

  const statusDiff = (SEASON_STATUS_RANK[b.status] ?? 0) - (SEASON_STATUS_RANK[a.status] ?? 0);
  if (statusDiff !== 0) return statusDiff;

  const createdDiff = (b.created_at || '').localeCompare(a.created_at || '');
  if (createdDiff !== 0) return createdDiff;

  return (b.display_name || b.name || '').localeCompare(a.display_name || a.name || '', undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

export function cleanSeasonName(str) {
  return (str || '').trim().replace(/\s+/g, ' ');
}

export function toSeasonSlug(str) {
  return cleanSeasonName(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/**
 * Create a new upcoming season in Supabase (or reuse an existing active/upcoming one).
 * Rejects duplicates of completed/historical seasons so new matches aren't mixed into old archives.
 */
export async function createOrValidateNewSeason({ name, year, existingSeasons = [] }) {
  const cleaned = cleanSeasonName(name);
  if (!cleaned) {
    throw new Error('Please enter a new season name (e.g. SKM-3).');
  }
  const slug = toSeasonSlug(cleaned);
  if (!slug) {
    throw new Error('Season name must include letters or numbers.');
  }

  const normalizedInput = cleaned.toLowerCase();
  const duplicate = existingSeasons.find(
    (s) =>
      s.slug?.toLowerCase() === slug ||
      s.name?.trim().toLowerCase() === normalizedInput ||
      s.display_name?.trim().toLowerCase() === normalizedInput
  );

  if (duplicate) {
    if (!isActiveOrUpcomingSeason(duplicate)) {
      throw new Error(
        `"${duplicate.display_name}" is a completed/historical season. Enter a new season like SKM-3.`
      );
    }
    return duplicate;
  }

  const parsedYear = Number(year) || new Date().getFullYear();
  const { data: created, error } = await supabase
    .from('seasons')
    .insert({
      name: cleaned,
      display_name: cleaned,
      slug,
      year: parsedYear,
      status: 'upcoming',
      is_all_time_eligible: true,
    })
    .select()
    .single();

  if (error) throw error;
  return created;
}

