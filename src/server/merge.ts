import type { Event } from '@/types';
import { actKey } from './genres';

// Aggregators cover many venues; the venue's own programme is closer to the truth.
const AGGREGATOR =
  /^(?:metal-de|metalagenda|truemetal|greyzone|trinity|ticketmaster)/;
/** A source that lists many halls, not only its own shows. */
export const isCalendar = (event: Event) => AGGREGATOR.test(event.source.id);
/** "Metropol Berlin", "Frannz Club", and "Arena (ex Hall)" name one place. */
export const placeKey = (venue: Pick<Event['venue'], 'name' | 'city'>) => {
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
// TivoliVredenburg also sells the shows of the smaller club across town.
const SHARED_BOX_OFFICE = ['tivolivredenburg', 'dehelling'];
export const samePlace = (a: Event['venue'], b: Event['venue']) => {
  const places = [placeKey(a), placeKey(b)];
  return (
    actKey(a.city) === actKey(b.city) &&
    (places[0] === places[1] ||
      places.every((place) => SHARED_BOX_OFFICE.includes(place)))
  );
};
const MAX_TIME_GAP = 3 * 60 * 60 * 1000;

const timed = (event: Event) =>
  !event.date_only && (event.datetime?.length || 0) > 10;

export function closeInTime(a: Event, b: Event): boolean {
  if (!timed(a) || !timed(b)) return true;
  const gap = Date.parse(a.datetime || '') - Date.parse(b.datetime || '');
  return Math.abs(gap) <= MAX_TIME_GAP;
}

function sharesHeadliner(a: Event, b: Event): boolean {
  const acts = (event: Event) =>
    (event.lineup.length ? event.lineup : event.title.split(/\s+\+\s+/)).map(
      actKey
    );
  const [first, second] = [acts(a), acts(b)];
  return (
    second.includes(first[0]) ||
    first.includes(second[0]) ||
    // Festivals are billed in a different order by every source.
    first.filter((act) => second.includes(act)).length > 1
  );
}

/** Recognises one gig across two sources, or listed twice by the same one. */
export function sameGig(a: Event, b: Event): boolean {
  if (a.source.id === b.source.id && !isCalendar(a))
    return (
      b.id.startsWith('source:') &&
      // Venue listing ids derive from the URL, so that is the same listing.
      (a.url === b.url ||
        // A matinee has its own start time or title.
        (!!a.datetime &&
          a.datetime === b.datetime &&
          actKey(a.title) === actKey(b.title) &&
          samePlace(a.venue, b.venue)))
    );
  return (
    !!a.datetime &&
    a.datetime.slice(0, 10) === b.datetime?.slice(0, 10) &&
    samePlace(a.venue, b.venue) &&
    closeInTime(a, b) &&
    sharesHeadliner(a, b)
  );
}

/** Combines two listings of one gig under the id that people may have saved. */
export function mergeGig(existing: Event, incoming: Event): Event {
  const [best, other] =
    isCalendar(incoming) && !isCalendar(existing)
      ? [existing, incoming]
      : [incoming, existing];
  return { ...mergeListings(best, other), id: existing.id };
}

/** Fills the gaps of the better listing from another one of the same show. */
export function mergeListings(
  best: Event,
  other: Event,
  sameAct = (a: string, b: string) => actKey(a) === actKey(b)
): Event {
  const clock =
    timed(best) || !timed(other) || !samePlace(best.venue, other.venue)
      ? best
      : other;
  const picture = best.image_url ? best : other;
  return {
    ...best,
    datetime: clock.datetime,
    date_only: clock.date_only,
    end_datetime: best.end_datetime || other.end_datetime,
    lineup: [
      ...best.lineup,
      ...other.lineup.filter(
        (name) => !best.lineup.some((known) => sameAct(known, name))
      ),
    ],
    genres: [...new Set([...best.genres, ...other.genres])],
    image_url: picture.image_url,
    image_kind: picture.image_kind,
  };
}
