import type { Event } from '@/types';
import { actKey } from './genres';

// Aggregators cover many venues; the venue's own programme is closer to the truth.
const AGGREGATOR =
  /^(?:metal-de|metalagenda|truemetal|greyzone|trinity|ticketmaster)/;
/** "Metropol Berlin", "Frannz Club", and "Arena (ex Hall)" name one place. */
const placeKey = (venue: Event['venue']) => {
  const short = actKey(
    venue.name
      .replace(/\([^)]*\)/g, ' ')
      .replace(
        new RegExp(`\\b(?:${venue.city}|club|szimpla|am|the)\\b`, 'gi'),
        ' '
      )
  );
  return short || actKey(venue.name);
};
const MAX_TIME_GAP = 3 * 60 * 60 * 1000;

const timed = (event: Event) =>
  !event.date_only && (event.datetime?.length || 0) > 10;

function closeInTime(a: Event, b: Event): boolean {
  if (!timed(a) || !timed(b)) return true;
  const gap = Date.parse(a.datetime || '') - Date.parse(b.datetime || '');
  return Math.abs(gap) <= MAX_TIME_GAP;
}

function sharesHeadliner(a: Event, b: Event): boolean {
  const acts = (event: Event) => event.lineup.map(actKey);
  const [first, second] = [acts(a), acts(b)];
  return (
    second.includes(first[0]) ||
    first.includes(second[0]) ||
    // Festivals are billed in a different order by every source.
    first.filter((act) => second.includes(act)).length > 1
  );
}

/** Recognises one gig across two sources, or a venue's own listing seen again. */
export function sameGig(a: Event, b: Event): boolean {
  // Venue listing ids derive from the URL, so a shared URL is the same listing.
  if (a.source.id === b.source.id)
    return (
      a.url === b.url &&
      b.id.startsWith('source:') &&
      !AGGREGATOR.test(a.source.id)
    );
  return (
    !!a.datetime &&
    a.datetime.slice(0, 10) === b.datetime?.slice(0, 10) &&
    actKey(a.venue.city) === actKey(b.venue.city) &&
    placeKey(a.venue) === placeKey(b.venue) &&
    closeInTime(a, b) &&
    sharesHeadliner(a, b)
  );
}

/** Combines two listings of one gig under the id that people may have saved. */
export function mergeGig(existing: Event, incoming: Event): Event {
  const [best, other] =
    AGGREGATOR.test(incoming.source.id) && !AGGREGATOR.test(existing.source.id)
      ? [existing, incoming]
      : [incoming, existing];
  const clock = timed(best) || !timed(other) ? best : other;
  const known = new Set(best.lineup.map(actKey));
  const picture = best.image_url ? best : other;
  return {
    ...best,
    id: existing.id,
    datetime: clock.datetime,
    date_only: clock.date_only,
    end_datetime: best.end_datetime || other.end_datetime,
    lineup: [
      ...best.lineup,
      ...other.lineup.filter((name) => !known.has(actKey(name))),
    ],
    genres: [...new Set([...best.genres, ...other.genres])],
    image_url: picture.image_url,
    image_kind: picture.image_kind,
  };
}
