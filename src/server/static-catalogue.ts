import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Event, SourceStatus, VenueData } from '@/types';
import { isUpcoming } from '@/lib/concerts';
import { staticCatalogueSchema, type StaticCatalogue } from '@/lib/static-api';

export const CATALOGUE_PATH = resolve('public/catalogue.json');

const DAY = 24 * 60 * 60 * 1000;
const PAST_LIMIT = 180 * DAY;

/**
 * Picks what the public site shows. A gig that was listed once stays until its
 * date, even when its source can no longer be read or stops listing it.
 */
export function publicCatalogue(
  events: Event[],
  venues: VenueData[],
  sources: SourceStatus[],
  now = new Date()
): StaticCatalogue {
  const today = now.toISOString().slice(0, 10);
  return staticCatalogueSchema.parse({
    generated_at: now.toISOString(),
    events: events
      .filter((event) => {
        if (event.is_private || !event.datetime) return false;
        return (
          event.datetime.slice(0, 10) >= today ||
          now.getTime() - Date.parse(event.datetime) <= PAST_LIMIT
        );
      })
      .map((event) => ({ ...event, popularity: 0 })),
    venues,
    sources,
  });
}

let loaded: StaticCatalogue | undefined;

/** Read once per build worker by the exported event pages and sitemap. */
export function builtCatalogue(): StaticCatalogue {
  loaded ??= staticCatalogueSchema.parse(
    JSON.parse(readFileSync(CATALOGUE_PATH, 'utf8'))
  );
  return loaded;
}

export const upcomingCount = (catalogue: StaticCatalogue) =>
  catalogue.events.filter((event) => isUpcoming(event)).length;
