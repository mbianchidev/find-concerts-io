import { z } from 'zod';
import { isUpcoming } from '@/lib/concerts';
import { eventSchema } from '@/lib/schema';
import type { Event } from '@/types';
import type { ConcertStore } from './store';

const localGigsSchema = z.array(eventSchema);

/** Every public upcoming gig, one per line, so that diffs stay readable. */
export function exportGigs(store: ConcertStore): {
  count: number;
  text: string;
} {
  const events = store
    .listings(null)
    .filter((event) => !event.is_private && isUpcoming(event))
    .map((event) => JSON.stringify({ ...event, popularity: 0 }));
  return {
    count: events.length,
    text: events.length ? `[\n${events.join(',\n')}\n]\n` : '[]\n',
  };
}

/**
 * Adds gigs that were collected on another computer. A gig that this database
 * has seen more recently keeps its own details.
 */
export function importGigs(
  store: ConcertStore,
  text: string
): { read: number; used: number; added: number } {
  const events: Event[] = localGigsSchema.parse(JSON.parse(text));
  const fresher = events.filter((event) => {
    if (!isUpcoming(event)) return false;
    const stored = store.event(event.id);
    return (
      !stored ||
      Date.parse(stored.source.fetched_at) < Date.parse(event.source.fetched_at)
    );
  });
  return {
    read: events.length,
    used: fresher.length,
    added: store.upsertPublic(fresher),
  };
}
