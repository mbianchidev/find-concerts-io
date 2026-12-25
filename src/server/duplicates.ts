import type { Event } from '@/types';
import { actKey } from './genres';
import {
  closeInTime,
  isCalendar,
  mergeListings,
  placeKey,
  sameGig,
  samePlace,
} from './merge';

const FRESHER = 60 * 60 * 1000;
// Two halls can both have a "Punk Party", so such a name proves nothing.
const GENERIC =
  /\b(?:party|night|nacht|notte|fest|festa|festival|festivalen|silvester|new year'?s?|nye|karaoke|open mic|jam|session|quiz|disco|market|support|guests?|tba|tbc|tribute|evening|abend|concert|konzert|tour)\b/i;

const words = (name: string) =>
  name
    .split(/[^\p{L}\p{N}\p{M}'’]+/u)
    .map(actKey)
    .filter(Boolean);

/** "Hall presents: Mock Anvil (UK)" is about Mock Anvil. */
const plain = (name: string) =>
  name
    .replace(/^.*\bpresents?\b:?\s+/i, '')
    .replace(/\s*\([^)]*\)/g, ' ')
    .trim();

function headliners(event: Event): string[] {
  const title = plain(event.title);
  const [first] = title.split(/\s+[-–—|+/]\s+/);
  return [event.lineup[0] || '', title, first].filter((name) => actKey(name));
}

const acts = (event: Event) => [...event.lineup, ...headliners(event)];

function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < Math.min(a.length, b.length) - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  return Math.max(a.length, b.length) - start - end <= 1;
}

/** Spelling slips and longer billings, safe only within one hall and day. */
function alike(a: string, b: string): boolean {
  const [first, second] = [actKey(a), actKey(b)];
  if (first === second) return true;
  if (Math.min(first.length, second.length) < 5) return false;
  if (Math.min(first.length, second.length) > 5 && oneEditApart(first, second))
    return true;
  const [short, long] = [words(a), words(b)].sort(
    (x, y) => x.length - y.length
  );
  return short.every((word, index) => word === long[index]);
}

/** True when a merged line-up would only repeat an act, or add a mere dash. */
const billed = (known: string, name: string) =>
  !/[\p{L}\p{N}]/u.test(name) ||
  alike(known, name) ||
  (actKey(name).length > 4 && actKey(known).includes(actKey(name)));

const active = (event: Event) =>
  event.status !== 'cancelled' && event.status !== 'postponed';

/** The same bands in the same city on the same day, whichever hall says so. */
export function sameConcert(a: Event, b: Event): boolean {
  if (sameGig(a, b)) return true;
  // One hall lists a matinee and an evening show as two entries on purpose.
  if (a.source.id === b.source.id && !isCalendar(a)) return false;
  if (
    !a.datetime ||
    a.datetime.slice(0, 10) !== b.datetime?.slice(0, 10) ||
    actKey(a.venue.city) !== actKey(b.venue.city) ||
    !closeInTime(a, b)
  )
    return false;
  if (samePlace(a.venue, b.venue))
    return (
      headliners(a).some((name) => acts(b).some((act) => alike(name, act))) ||
      headliners(b).some((name) => acts(a).some((act) => alike(name, act)))
    );
  // Another hall: the show moved, so the names have to match exactly.
  if (!active(a) || !active(b)) return false;
  const keys = (names: string[]) =>
    new Set(names.filter((name) => !GENERIC.test(name)).map(actKey));
  const shared = (x: Set<string>, y: Set<string>) =>
    [...x].filter((key) => y.has(key)).length;
  return (
    shared(keys(headliners(a)), keys(headliners(b))) > 0 ||
    shared(keys(a.lineup), keys(b.lineup)) > 1
  );
}

/** Negative when `a` is the listing to trust. */
function byTrust(a: Event, b: Event): number {
  // TivoliVredenburg also sells and co-presents shows in other halls.
  const reseller = (event: Event) =>
    Number(placeKey(event.venue) === 'tivolivredenburg');
  const age = Date.parse(b.source.fetched_at) - Date.parse(a.source.fetched_at);
  return (
    Number(isCalendar(a)) - Number(isCalendar(b)) ||
    reseller(a) - reseller(b) ||
    // A hall that stopped listing the show is no longer refreshed.
    (Math.abs(age) > FRESHER ? age : 0) ||
    b.lineup.length - a.lineup.length ||
    (a.id < b.id ? -1 : 1)
  );
}

/**
 * Shows every concert once. The listings themselves stay stored, so a wrong
 * match loses nothing, and the other ids keep leading to the concert.
 */
export function withoutDuplicates(events: Event[]): Event[] {
  const days = new Map<string, Event[][]>();
  const result: Event[][] = [];
  for (const event of events.toSorted(byTrust)) {
    const key = `${actKey(event.venue.city)}|${event.datetime?.slice(0, 10)}`;
    const groups = days.get(key) || [];
    const group = groups.find(
      (listed) =>
        listed.some((other) => sameConcert(other, event)) &&
        listed.every(
          (other) =>
            other.source.id !== event.source.id ||
            isCalendar(event) ||
            sameConcert(other, event)
        )
    );
    if (group) group.push(event);
    else {
      const fresh = [event];
      groups.push(fresh);
      days.set(key, groups);
      result.push(fresh);
    }
  }
  return result
    .map(([best, ...others]) =>
      others.length
        ? {
            ...others.reduce(
              (merged, other) => mergeListings(merged, other, billed),
              best
            ),
            popularity: [best, ...others].reduce(
              (total, { popularity }) => total + popularity,
              0
            ),
            other_ids: others.map(({ id }) => id),
          }
        : best
    )
    .sort((a, b) =>
      `${a.datetime || ''} ${a.id}` < `${b.datetime || ''} ${b.id}` ? -1 : 1
    );
}
