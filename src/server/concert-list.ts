import { isUpcoming } from '@/lib/concerts';
import type { StaticCatalogue } from '@/lib/static-api';

export interface ListedConcert {
  id: string;
  date: string;
  title: string;
  lineup: string[];
  venue: string;
  city: string;
  genres: string[];
  status: string;
  url: string;
}

/** The plain facts of every upcoming gig, in an order that keeps diffs small. */
export function listConcerts(catalogue: StaticCatalogue): ListedConcert[] {
  return catalogue.events
    .filter((event) => isUpcoming(event))
    .map((event) => ({
      id: event.id,
      date: event.datetime ?? '',
      title: event.title,
      lineup: event.lineup,
      venue: event.venue.name,
      city: event.venue.city,
      genres: event.genres,
      status: event.status,
      url: event.url,
    }))
    .sort((a, b) =>
      `${a.date} ${a.id}` < `${b.date} ${b.id}`
        ? -1
        : `${a.date} ${a.id}` > `${b.date} ${b.id}`
          ? 1
          : 0
    );
}

/** One gig per line, so that a new gig is one added line in the diff. */
export const formatConcerts = (concerts: ListedConcert[]) =>
  concerts.length
    ? `[\n${concerts.map((concert) => JSON.stringify(concert)).join(',\n')}\n]\n`
    : '[]\n';

/**
 * Text for the pull request. It holds counts only: a gig title is written by
 * someone else, and an @name in it would notify a stranger on GitHub.
 */
export function describeUpdate(
  previous: Pick<ListedConcert, 'id'>[],
  current: ListedConcert[]
) {
  const known = new Set(previous.map((concert) => concert.id));
  const added = current.filter((concert) => !known.has(concert.id)).length;
  return {
    added,
    title: added
      ? `Add ${added} new ${added === 1 ? 'concert' : 'concerts'}`
      : 'Update the concert list',
  };
}
