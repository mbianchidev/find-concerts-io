import { z } from 'zod';
import type {
  CitySummary,
  Event,
  PageResult,
  SearchFilters,
  VenueData,
} from '@/types';
import { TRACKED_CITIES } from './cities';
import {
  artistKey,
  collectArtists,
  collectTours,
  collectVenues,
  filterEvents,
  isUpcoming,
  matchesGenre,
  sortEvents,
} from './concerts';
import { searchFiltersSchema } from './schema';

export const catalogueQuerySchema = searchFiltersSchema.safeExtend({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  past: z.enum(['true', 'false']).optional(),
  saved: z.enum(['true', 'false']).optional(),
  view: z.enum(['all', 'trending']).optional(),
  ids: z.string().max(6000).optional(),
  today: z.iso.date().optional(),
});

export type CatalogueQuery = z.infer<typeof catalogueQuerySchema>;

export function pageResult<T>(
  items: T[],
  query: CatalogueQuery,
  matchingEvents?: Event[]
): PageResult<T> {
  return {
    data: items.slice((query.page - 1) * query.limit, query.page * query.limit),
    meta: {
      total: items.length,
      page: query.page,
      limit: query.limit,
      has_next: query.page * query.limit < items.length,
      ...(matchingEvents
        ? {
            venues: collectVenues(matchingEvents).map((venue) => ({
              id: venue.id,
              name: venue.name,
              city: venue.city,
              event_count: venue.event_count,
            })),
          }
        : {}),
    },
  };
}

export function selectEvents(
  events: Event[],
  query: CatalogueQuery,
  defaultPeriod: SearchFilters['period'] = 'all'
) {
  const period =
    query.period ||
    (query.past === 'true' || query.date || query.date_from || query.date_to
      ? 'all'
      : defaultPeriod);
  const matching = filterEvents(
    events,
    { ...query, period, venue: undefined },
    query.today
  );
  return {
    matching,
    selected: filterEvents(matching, { venue: query.venue }),
  };
}

export function eventPage(
  events: Event[],
  query: CatalogueQuery,
  defaultPeriod: SearchFilters['period'] = 'all',
  ranked = false
): PageResult<Event> {
  const { matching, selected } = selectEvents(events, query, defaultPeriod);
  return pageResult(
    ranked && !query.sort ? selected : sortEvents(selected, query.sort),
    query,
    matching
  );
}

/** Finds a concert by its id, or by the id of a listing merged into it. */
export function eventById(events: Event[], id: string): Event | undefined {
  return (
    events.find((event) => event.id === id) ||
    events.find((event) => event.other_ids?.includes(id))
  );
}

/** Saved concerts keep the id they were saved under. */
export function eventsById(events: Event[], ids: string): Event[] {
  const wanted = new Set(ids.split(',').filter(Boolean));
  return events.flatMap((event) => {
    const id = [event.id, ...(event.other_ids || [])].find((entry) =>
      wanted.has(entry)
    );
    return id ? [{ ...event, id }] : [];
  });
}

export function cityNames(venues: { city: string }[]): string[] {
  const cities = new Map(
    venues
      .map((venue) => venue.city.trim())
      .filter(Boolean)
      .map((city) => [artistKey(city), city])
  );
  return [...cities.values()].sort((a, b) => a.localeCompare(b));
}

export function citySummaries(events: Event[], today?: string): CitySummary[] {
  return TRACKED_CITIES.map((city) => {
    const upcoming = sortEvents(
      events.filter(
        (event) =>
          artistKey(event.venue.city) === artistKey(city) &&
          isUpcoming(event, today)
      )
    );
    const next = upcoming[0];
    return {
      city,
      event_count: upcoming.length,
      ...(next?.datetime
        ? {
            next: {
              id: next.id,
              title: next.title,
              datetime: next.datetime,
              venue: next.venue.name,
            },
          }
        : {}),
    };
  });
}

/** Artists, venues, or tours for one set of filters. */
export function directoryPage(
  kind: 'artists' | 'venues' | 'tours',
  catalogue: Event[],
  venuesOf: (events: Event[]) => VenueData[],
  query: CatalogueQuery,
  savedVenues?: Set<string>
): PageResult<unknown> {
  const { matching, selected } = selectEvents(catalogue, query, 'upcoming');
  if (kind === 'tours')
    return pageResult(collectTours(selected), query, matching);
  if (kind === 'artists')
    return pageResult(
      collectArtists(selected).filter(
        (artist) =>
          !query.artist ||
          artist.name.toLowerCase().includes(query.artist.toLowerCase())
      ),
      query,
      matching
    );
  const contains = (value: string, search?: string) =>
    !search || artistKey(value).includes(artistKey(search));
  const needsShows = !!(
    query.artist ||
    query.date ||
    query.date_from ||
    query.date_to ||
    (query.period && query.period !== 'upcoming')
  );
  return pageResult(
    venuesOf(selected).filter(
      (venue) =>
        (!query.city || artistKey(venue.city) === artistKey(query.city)) &&
        contains(
          [venue.name, venue.city, venue.country].join(' '),
          query.location
        ) &&
        matchesGenre(venue.genres || [], query.genre) &&
        (!query.venue || venue.id === query.venue) &&
        (!needsShows || venue.event_count > 0) &&
        (!savedVenues || savedVenues.has(venue.id))
    ),
    query,
    matching
  );
}
