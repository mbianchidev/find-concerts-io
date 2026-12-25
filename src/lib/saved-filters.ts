import { z } from 'zod';
import type { SearchFilters } from '@/types';
import { artistKey, genreList } from './concerts';
import { searchFiltersSchema } from './schema';
import { weekendRange } from './utils';

export const SAVED_FILTERS_KEY = 'find-concerts-filters';
export const MAX_SAVED_FILTERS = 30;
export const MAX_NAME_LENGTH = 60;

const savedFilterSchema = z.object({
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
  filters: searchFiltersSchema,
  /** "This weekend" is worked out again each time, not kept as fixed dates. */
  weekend: z.boolean().optional(),
});
export const savedFiltersSchema = z
  .array(savedFilterSchema)
  .max(MAX_SAVED_FILTERS);
export type SavedFilter = z.infer<typeof savedFilterSchema>;
export type FilterChoice = Omit<SavedFilter, 'name'>;

/** Leaves out empty values and defaults, so that equal choices compare equal. */
export function filterChoice(filters: SearchFilters): FilterChoice {
  const kept: SearchFilters = Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value)
  );
  const range = weekendRange();
  const weekend = kept.date_from === range.from && kept.date_to === range.to;
  if (weekend) {
    delete kept.date_from;
    delete kept.date_to;
  }
  const dated = weekend || kept.date || kept.date_from || kept.date_to;
  if (kept.period === (dated ? 'all' : 'upcoming')) delete kept.period;
  if (kept.sort === 'date_asc') delete kept.sort;
  return { filters: kept, ...(weekend ? { weekend } : {}) };
}

export const isEmptyChoice = (choice: FilterChoice) =>
  !choice.weekend && !Object.keys(choice.filters).length;

const choiceKey = ({ filters, weekend }: FilterChoice) =>
  JSON.stringify([Object.entries(filters).sort(), !!weekend]);

export const sameChoice = (a: FilterChoice, b: FilterChoice) =>
  choiceKey(a) === choiceKey(b);

export function applyChoice(choice: FilterChoice): SearchFilters {
  if (!choice.weekend) return choice.filters;
  const { from, to } = weekendRange();
  return { ...choice.filters, date_from: from, date_to: to, period: 'all' };
}

const PERIODS = { today: 'today', past: 'past gigs', all: 'all dates' };
const SORTS = {
  date_desc: 'latest first',
  band_asc: 'bands A to Z',
  band_desc: 'bands Z to A',
};

/** A first name for a new saved filter, such as "Berlin, Metal + Punk". */
export function suggestName(
  { filters, weekend }: FilterChoice,
  venueName?: string
): string {
  const day = (value: string) =>
    new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  const from = filters.date_from || filters.date;
  const to = filters.date_to || filters.date;
  const parts = [
    filters.artist,
    filters.city || filters.location,
    genreList(filters.genre).join(' + '),
    filters.venue && (venueName || 'one venue'),
    weekend && 'this weekend',
    from && to
      ? from === to
        ? day(from)
        : `${day(from)} to ${day(to)}`
      : from
        ? `from ${day(from)}`
        : to && `until ${day(to)}`,
    filters.period && filters.period !== 'upcoming' && PERIODS[filters.period],
    filters.sort && filters.sort !== 'date_asc' && SORTS[filters.sort],
  ].filter(Boolean);
  return (parts.join(', ') || 'My filter').slice(0, MAX_NAME_LENGTH).trim();
}

export const sameName = (a: string, b: string) => artistKey(a) === artistKey(b);

/** Adds a filter, or replaces the one that already has this name. */
export function withFilter(
  saved: SavedFilter[],
  added: SavedFilter
): SavedFilter[] {
  return saved.some((entry) => sameName(entry.name, added.name))
    ? saved.map((entry) => (sameName(entry.name, added.name) ? added : entry))
    : [...saved, added];
}
