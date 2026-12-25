import { z } from 'zod';
import type { VenueData } from '@/types';
import { ApiError } from './api-error';
import {
  catalogueQuerySchema,
  cityNames,
  citySummaries,
  directoryPage,
  eventPage,
  eventsById,
} from './catalogue';
import { collectVenues, isUpcoming, recommendEvents } from './concerts';
import { eventSchema, sourceStatusSchema, venueSchema } from './schema';

/** What the exported public site ships instead of a database. */
export const staticCatalogueSchema = z.object({
  generated_at: z.iso.datetime(),
  events: z.array(eventSchema),
  venues: z.array(venueSchema),
  sources: z.array(sourceStatusSchema),
});
export type StaticCatalogue = z.infer<typeof staticCatalogueSchema>;

/** Answers the public read endpoints of the API from an exported catalogue. */
export function answerStatically(
  catalogue: StaticCatalogue,
  path: string
): unknown {
  const url = new URL(path, 'https://static.invalid');
  const route = decodeURIComponent(url.pathname).replace(/^\/|\/$/g, '');
  const query = () =>
    catalogueQuerySchema.parse(Object.fromEntries(url.searchParams));
  const venuesOf = (events: Parameters<typeof collectVenues>[0]): VenueData[] =>
    collectVenues(events, catalogue.venues);

  if (route === 'sessions/current') return { data: null };
  if (route === 'sources') return { data: catalogue.sources };
  if (route === 'cities')
    return { data: cityNames(venuesOf(catalogue.events)) };
  if (route === 'cities/tracked')
    return { data: citySummaries(catalogue.events, query().today) };
  if (route === 'events') {
    const filters = query();
    return eventPage(
      filters.ids === undefined
        ? catalogue.events
        : eventsById(catalogue.events, filters.ids),
      filters,
      'upcoming'
    );
  }
  if (route === 'artists' || route === 'venues' || route === 'tours')
    return directoryPage(route, catalogue.events, venuesOf, query());
  const similar = /^events\/(.+)\/similar$/.exec(route);
  const event =
    similar && catalogue.events.find((entry) => entry.id === similar[1]);
  if (event) {
    const filters = query();
    return eventPage(
      recommendEvents(
        catalogue.events.filter((entry) => isUpcoming(entry, filters.today)),
        [],
        filters.today,
        event
      ),
      filters,
      'upcoming',
      true
    );
  }
  throw new ApiError(
    'This feature needs the hosted app and is not part of the public listing.',
    404,
    'NOT_AVAILABLE'
  );
}

let loading: Promise<StaticCatalogue> | undefined;

async function load(): Promise<StaticCatalogue> {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
  const response = await fetch(`${base}/catalogue.json`);
  if (!response.ok)
    throw new ApiError(
      `The gig list could not be loaded (HTTP ${response.status}).`,
      response.status,
      'CATALOGUE_UNAVAILABLE'
    );
  return staticCatalogueSchema.parse(await response.json());
}

export async function staticRequest(
  path: string,
  options?: RequestInit
): Promise<unknown> {
  if (options?.method && options.method !== 'GET')
    throw new ApiError(
      'This feature needs the hosted app and is not part of the public listing.',
      404,
      'NOT_AVAILABLE'
    );
  loading ??= load().catch((error: unknown) => {
    loading = undefined;
    console.error('Gig catalogue could not be loaded', error);
    throw error instanceof ApiError
      ? error
      : new ApiError(
          'The gig list could not be loaded. Check your connection and try again.',
          0,
          'NETWORK_ERROR'
        );
  });
  return answerStatically(await loading, path);
}
