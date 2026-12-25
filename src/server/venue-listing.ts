import type { Event, Venue } from '@/types';
import type { TrackedCity } from '@/lib/cities';
import { load } from './html';
import { parseConcertDate } from './imports';

export type FeedCity = TrackedCity | 'Haarlem' | 'Utrecht';

export interface FeedPage {
  url: string;
  text: string;
}

/** One dated entry on a venue's own programme, before genre checks. */
export interface Listing {
  title: string;
  subtitle?: string;
  date: string | null;
  time?: string;
  url: string;
  image?: string;
  tags?: string[];
  description?: string;
  status?: Event['status'];
  /** Everything the entry says, to notice shows that moved to another hall. */
  notice?: string;
  /** False when the venue files the entry under club nights, talks, and so on. */
  concert?: boolean;
  /** Acts the venue lists one by one, next to the title. */
  acts?: string[];
  /** Set when a calendar covers other halls than its own. */
  venue?: Partial<Pick<Venue, 'name' | 'city' | 'region'>>;
}

export type ListingParser = (
  pages: FeedPage[],
  now: Date,
  timeZone: string
) => Listing[];

export interface VenueFeed {
  id: string;
  name: string;
  url: string;
  parser: 'venue-feed';
  city: string;
  timeZone: string;
  venue: Venue;
  pages: string[];
  read: ListingParser;
  delayMs?: number;
  /** What a specialist club books, for acts that no other rule can place. */
  houseGenres?: string[];
  /** Lists other halls; it is not a venue itself. */
  calendar?: boolean;
}

export const text = (html: string) =>
  load(html).root().text().replace(/\s+/g, ' ').trim();

export const paragraphs = (html: string) =>
  load(html.replace(/<\/(?:p|div|li|h\d)>|<br\s*\/?>/gi, ' $&'))
    .root()
    .text();

export function backgroundImage(style = ''): string | undefined {
  return /url\(\s*['"]?([^'")]+)/i.exec(style)?.[1];
}

export function statusFrom(value: string): Event['status'] | undefined {
  if (/cancell?ed|annullat[oa]|abgesagt|geannuleerd/i.test(value))
    return 'cancelled';
  if (/postponed|rinviat[oa]|verschoben|uitgesteld/i.test(value))
    return 'postponed';
  if (/sold[\s_-]?out|ausverkauft|uitverkocht/i.test(value)) return 'sold_out';
  return undefined;
}

/**
 * True when an entry says that the show now takes place in another hall. Plain
 * "verlegt" can also mean a new date, so a destination or a clear label counts.
 */
export function movedAway(notice: string, venue: string): boolean {
  if (/\brelocated\b/i.test(notice)) return true;
  const squash = (value: string) =>
    value.toLowerCase().replace(/[^\p{L}]/gu, '');
  const [first] = venue.split(' ').filter((word) => squash(word).length > 3);
  const own = squash(first || venue);
  const destination =
    /\bneuer (?:veranstaltungs)?ort:?\s+(.{3,40})/i.exec(notice) ||
    /\b(?:ins|in (?:den|die|das))\s+(.{3,40}?)\s+(?:hoch)?verlegt\b/i.exec(
      notice
    ) ||
    /verlegt\s+(?:ins|in (?:den|die|das))\s+(.{3,40})/i.exec(notice);
  return !!destination && !squash(destination[1]).startsWith(own);
}

export function twentyFourHour(value: string): string | undefined {
  const match = /(\d{1,2})[:.](\d{2})\s*(AM|PM)?/i.exec(value);
  if (!match) return undefined;
  let hour = Number(match[1]);
  if (match[3]) {
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0);
  }
  return hour < 24 && Number(match[2]) < 60
    ? `${String(hour).padStart(2, '0')}:${match[2]}`
    : undefined;
}

/** Adds the venue's UTC offset on that day, so daylight saving is respected. */
export function localDateTime(
  date: string,
  time: string,
  timeZone: string
): string {
  const offset = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    timeZoneName: 'longOffset',
  })
    .formatToParts(new Date(`${date}T${time}:00Z`))
    .find((part) => part.type === 'timeZoneName')
    ?.value.replace('GMT', '');
  return `${date}T${time}:00${offset || '+00:00'}`;
}

/** Resolves "Friday 15th January" only when the weekday confirms the year. */
export function weekdayDate(value: string, now: Date): string | null {
  const match =
    /([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)/i.exec(value);
  if (!match) return null;
  const today = now.toISOString().slice(0, 10);
  for (const year of [now.getUTCFullYear(), now.getUTCFullYear() + 1]) {
    const date = parseConcertDate(`${match[2]} ${match[3]} ${year}`).datetime;
    if (!date || date < today) continue;
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
      weekday: 'short',
      timeZone: 'UTC',
    });
    if (weekday.toLowerCase() === match[1].toLowerCase()) return date;
  }
  return null;
}

export function feed(
  input: Omit<VenueFeed, 'parser' | 'timeZone' | 'venue' | 'city'> & {
    city: FeedCity;
    region?: string;
  }
): VenueFeed {
  const { country, timeZone, region } = CITY_DETAILS[input.city];
  return {
    ...input,
    parser: 'venue-feed',
    timeZone,
    venue: {
      name: input.name,
      city: input.city,
      region: input.region || region,
      country,
      latitude: '',
      longitude: '',
    },
  };
}

export const CITY_DETAILS = {
  Amsterdam: {
    country: 'Netherlands',
    countryCode: 'NL',
    region: '',
    timeZone: 'Europe/Amsterdam',
    localName: 'Amsterdam',
  },
  Berlin: {
    country: 'Germany',
    countryCode: 'DE',
    region: '',
    timeZone: 'Europe/Berlin',
    localName: 'Berlin',
  },
  Haarlem: {
    country: 'Netherlands',
    countryCode: 'NL',
    region: '',
    timeZone: 'Europe/Amsterdam',
    localName: 'Haarlem',
  },
  London: {
    country: 'United Kingdom',
    countryCode: 'GB',
    region: 'England',
    timeZone: 'Europe/London',
    localName: 'London',
  },
  Milan: {
    country: 'Italy',
    countryCode: 'IT',
    region: 'Lombardy',
    timeZone: 'Europe/Rome',
    localName: 'Milano',
  },
  Utrecht: {
    country: 'Netherlands',
    countryCode: 'NL',
    region: '',
    timeZone: 'Europe/Amsterdam',
    localName: 'Utrecht',
  },
} as const satisfies Record<FeedCity, object>;
