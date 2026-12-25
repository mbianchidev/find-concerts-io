import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Event, Venue, VenueData } from '@/types';
import type { TrackedCity } from '@/lib/cities';
import { artistKey, venueKey } from '@/lib/concerts';
import { eventSchema, isWebUrl, venueSchema } from '@/lib/schema';
import { gigTitle, type CalendarResult } from './calendars';
import { AppError } from './errors';
import { classifyGenres } from './genres';
import { load } from './html';
import { supportedImage } from './images';
import { parseConcertDate } from './imports';
import { logger } from './logger';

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
  /** False when the venue files the entry under club nights, talks, and so on. */
  concert?: boolean;
}

type ListingParser = (pages: FeedPage[], now: Date) => Listing[];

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
}

const text = (html: string) =>
  load(html).root().text().replace(/\s+/g, ' ').trim();

const paragraphs = (html: string) =>
  load(html.replace(/<\/(?:p|div|li|h\d)>|<br\s*\/?>/gi, ' $&'))
    .root()
    .text();

function backgroundImage(style = ''): string | undefined {
  return /url\(\s*['"]?([^'")]+)/i.exec(style)?.[1];
}

function statusFrom(value: string): Event['status'] | undefined {
  if (/cancell?ed|annullat[oa]|abgesagt|geannuleerd/i.test(value))
    return 'cancelled';
  if (/postponed|rinviat[oa]|verschoben|uitgesteld/i.test(value))
    return 'postponed';
  if (/sold[\s_-]?out|ausverkauft|uitverkocht/i.test(value)) return 'sold_out';
  return undefined;
}

function twentyFourHour(value: string): string | undefined {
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

/** Reads WordPress records one by one, so a single odd record is reported, not fatal. */
function wordpress<T, R>(
  schema: z.ZodType<T>,
  pages: FeedPage[],
  read: (item: T) => R
): (R | Listing)[] {
  return pages.flatMap((page) =>
    z
      .array(z.unknown())
      .parse(JSON.parse(page.text))
      .map((record) => {
        const item = schema.safeParse(record);
        return item.success
          ? read(item.data)
          : { title: '', date: null, url: page.url };
      })
  );
}

const rendered = z.object({ rendered: z.string() });
const openGraph = z
  .object({ og_image: z.array(z.object({ url: z.string() })).optional() })
  .optional()
  // PHP serializes empty metadata as an empty list.
  .catch(undefined);
const classTags = (classes: string[], prefix: string) =>
  classes
    .filter((name) => name.startsWith(prefix))
    .map((name) => name.slice(prefix.length).replaceAll('-', ' '));

const alcatraz: ListingParser = (pages) =>
  wordpress(
    z.object({
      link: z.string(),
      title: rendered,
      content: rendered.optional(),
      class_list: z.array(z.string()),
      acf: z.object({
        date: z.string().nullish(),
        starts_at: z.string().nullish(),
        sold_out: z.boolean().nullish(),
        canceled: z.boolean().nullish(),
      }),
      yoast_head_json: openGraph,
    }),
    pages,
    (item) => {
      const date = /^(\d{4})(\d{2})(\d{2})$/.exec(item.acf.date || '');
      return {
        title: text(item.title.rendered),
        date: date ? `${date[1]}-${date[2]}-${date[3]}` : null,
        time: twentyFourHour(item.acf.starts_at || ''),
        url: item.link,
        image: item.yoast_head_json?.og_image?.[0]?.url,
        description: paragraphs(item.content?.rendered || ''),
        concert: item.class_list.includes('event_category-live'),
        status: item.acf.canceled
          ? 'cancelled'
          : item.acf.sold_out
            ? 'sold_out'
            : undefined,
      };
    }
  );

const santeria: ListingParser = (pages) =>
  wordpress(
    z.object({
      link: z.string(),
      title: rendered,
      class_list: z.array(z.string()),
      all_meta: z.object({
        data_inizio: z.array(z.string()).optional(),
        sold_out: z.array(z.string()).optional(),
      }),
      yoast_head_json: openGraph,
    }),
    pages,
    (item) => {
      const [date, time] = (item.all_meta.data_inizio?.[0] || '').split(' ');
      const tags = classTags(item.class_list, 'genere-');
      return {
        title: text(item.title.rendered),
        date: parseConcertDate(date).datetime,
        time: twentyFourHour(time || ''),
        url: item.link,
        image: item.yoast_head_json?.og_image?.[0]?.url,
        tags,
        concert:
          tags.length > 0 &&
          !tags.some((tag) =>
            /^(?:dj set|comedy|podcast|quiz|corso|incontro|presentazione|proiezione|mostra.*|convention|talk|opening|instore|listening party|poetry slam)$/.test(
              tag
            )
          ),
        status: item.all_meta.sold_out?.[0] === '1' ? 'sold_out' : undefined,
      };
    }
  );

const magazziniGenerali: ListingParser = (pages) =>
  pages.flatMap((page) =>
    z
      .object({
        events: z.array(
          z.object({
            title: z.string(),
            url: z.string(),
            description: z.string().nullish(),
            all_day: z.boolean(),
            start_date: z.string(),
            image: z.union([z.object({ url: z.string() }), z.literal(false)]),
            categories: z.array(z.object({ slug: z.string() })),
          })
        ),
      })
      .parse(JSON.parse(page.text))
      .events.map((item) => {
        const [date, time] = item.start_date.split(' ');
        return {
          title: text(item.title),
          date: parseConcertDate(date).datetime,
          time: item.all_day ? undefined : twentyFourHour(time || ''),
          url: item.url,
          image: item.image ? item.image.url : undefined,
          description: paragraphs(item.description || ''),
          concert: !item.categories.some(({ slug }) => slug === 'club'),
        };
      })
  );

const magnolia: ListingParser = ([programme, ...categories]) => {
  const tags = new Map<string, string[]>();
  wordpress(
    z.object({ link: z.string(), class_list: z.array(z.string()) }),
    categories,
    (item) =>
      tags.set(
        item.link,
        classTags(item.class_list, 'event_listing_category-').filter(
          (tag) => tag !== 'eventi'
        )
      )
  );
  const $ = load(programme.text);
  const entries = new Map<string, Listing>();
  $('a[href*="/evento/"]').each((_, element) => {
    const href = $(element).attr('href');
    if (!href) return;
    const url = new URL(href, programme.url).href;
    const entry = entries.get(url) || {
      title: '',
      date: null,
      url,
      tags: tags.get(url),
    };
    entries.set(url, entry);
    entry.image ||= $(element).find('img').attr('src');
    const label = $(element).text().replace(/\s+/g, ' ').trim();
    const date = /^(\d{2})-(\d{2})-(\d{4})$/.exec(label);
    if (date)
      entry.date = parseConcertDate(
        `${date[3]}-${date[2]}-${date[1]}`
      ).datetime;
    else if (/^H\s*\d/.test(label)) entry.time = twentyFourHour(label);
    else if (label && !/^ticket/i.test(label)) entry.title ||= label;
  });
  return [...entries.values()].filter((entry) => entry.title || entry.date);
};

/** Lido and Astra run the same programme system with different class names. */
const kulturhaeuser =
  (names: {
    item: string;
    title: string;
    subtitle: string;
    kind: string;
    time: string;
  }): ListingParser =>
  ([page]) => {
    const $ = load(page.text);
    return $(names.item)
      .toArray()
      .map((element) => {
        const item = $(element);
        const link = item.find(names.title).first();
        const times = item
          .find(names.time)
          .toArray()
          .map((time) => $(time).text().trim());
        const subtitle = item.find(names.subtitle).first();
        const line = subtitle.length
          ? $.html(subtitle.toArray()[0]).replace(/<br\s*\/?>/gi, ' | ')
          : '';
        return {
          title: link.text().replace(/\s+/g, ' ').trim(),
          subtitle: text(line),
          date: parseConcertDate(
            (item.attr('data-realdate') || '').slice(0, 10)
          ).datetime,
          // Doors come first, then the published start.
          time: twentyFourHour(times[1] || times[0] || ''),
          url: new URL(link.attr('href') || '', page.url).href,
          concert: /^(?:concert|konzert|festival)$/i.test(
            item.find(names.kind).first().text().trim()
          ),
          status: statusFrom(item.text()),
        };
      });
  };

const melkweg: ListingParser = ([page]) => {
  const $ = load(page.text);
  return $('[class*="event-list-compact__item"]')
    .toArray()
    .flatMap((day) => {
      const date = parseConcertDate(
        ($(day).find('h2 time').first().attr('datetime') || '').slice(0, 10)
      ).datetime;
      return $(day)
        .find('a[class*="event-compact"]')
        .toArray()
        .map((element) => {
          const item = $(element);
          const labels = (selector: string) =>
            item
              .find(selector)
              .toArray()
              .map((label) => $(label).text().replace(/·/g, '').trim())
              .filter(Boolean);
          return {
            title: item.find('h3').first().text().trim(),
            date,
            url: new URL(item.attr('href') || '', page.url).href,
            image: item
              .find('img')
              .first()
              .attr('src')
              ?.replace(/width:\d+_height:\d*/, 'width:900_height:'),
            tags: labels('[class*="tags-list__tag"]'),
            concert: labels('[class*="type-item"]').some((type) =>
              /concert|festival/i.test(type)
            ),
            status: statusFrom(labels('[class*="label__"]').join(' ')),
          };
        });
    });
};

const troxy: ListingParser = ([page]) => {
  const $ = load(page.text);
  return $('.troxy-whatson-card')
    .toArray()
    .map((element) => {
      const item = $(element);
      const date = /^(\d{2})-(\d{2})-(\d{2})$/.exec(
        item.find('time').first().attr('datetime') || ''
      );
      return {
        title: item.find('.troxy-whatson-card__lower__title').text().trim(),
        date: date
          ? parseConcertDate(`20${date[3]}-${date[2]}-${date[1]}`).datetime
          : null,
        url: new URL(item.find('a').first().attr('href') || '', page.url).href,
        image: item.find('img').first().attr('data-src'),
        status: statusFrom(
          item.find('[data-status]').first().attr('data-status') || ''
        ),
      };
    });
};

const scala: ListingParser = ([page], now) => {
  const $ = load(page.text);
  return $('.tb-event-item')
    .toArray()
    .map((element) => {
      const item = $(element);
      const link = item.find('h2 a').first();
      return {
        title: link.text().trim(),
        subtitle: item.find('.tb-event-subtitle').first().text().trim(),
        date: weekdayDate(item.find('.date').first().text(), now),
        url: new URL(link.attr('href') || '', page.url).href,
        image: backgroundImage(
          item.find('.tb-event-feature-pic').first().attr('style')
        ),
        status: statusFrom(item.text()),
      };
    });
};

const electricBallroom: ListingParser = ([page], now) => {
  const $ = load(page.text);
  return $('.grid-block.whats-on')
    .toArray()
    .map((element) => {
      const item = $(element);
      const link = item.find('.event-name a').first();
      return {
        title: link.text().trim(),
        date: weekdayDate(item.find('.event-date').first().text(), now),
        time: twentyFourHour(item.find('.event-time').first().text()),
        url: new URL(link.attr('href') || '', page.url).href,
        image: backgroundImage(item.find('.grid-image').first().attr('style')),
        concert: item.hasClass('live'),
        status: statusFrom(item.text()),
      };
    });
};

const electricBrixton: ListingParser = ([page]) => {
  const $ = load(page.text);
  return $('.fl-post-grid-post')
    .toArray()
    .map((element) => {
      const item = $(element);
      const link = item.find('.event-title a').first();
      return {
        title: link.text().trim(),
        date: parseConcertDate(item.find('.event-date').first().text())
          .datetime,
        url: new URL(link.attr('href') || '', page.url).href,
        image: item.find('.event-image img').first().attr('src'),
        concert: item.hasClass('tag-live-events'),
        status: statusFrom(item.text()),
      };
    });
};

const dome: ListingParser = ([page]) => {
  const $ = load(page.text);
  const seen = new Set<string>();
  return $('.summary-item')
    .toArray()
    .flatMap((element) => {
      const item = $(element);
      const link = item.find('a.summary-title-link').first();
      const url = new URL(link.attr('href') || '', page.url).href;
      const dates = item.find('.summary-metadata-item--date').first().text();
      if (seen.has(url) || !dates.trim()) return [];
      seen.add(url);
      return [
        {
          title: link.text().trim(),
          date: parseConcertDate(dates.split(/[–-]/)[0]).datetime,
          url,
          image: item.find('img').first().attr('data-src'),
          status: statusFrom(item.text()),
        },
      ];
    });
};

function feed(
  input: Omit<VenueFeed, 'parser' | 'timeZone' | 'venue' | 'city'> & {
    city: TrackedCity;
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
} as const satisfies Record<TrackedCity, object>;

export const VENUE_FEEDS: VenueFeed[] = [
  feed({
    id: 'alcatraz-milan',
    name: 'Alcatraz',
    url: 'https://alcatrazmilano.it/calendario/',
    city: 'Milan',
    pages: [1, 2, 3].map(
      (page) =>
        `https://alcatrazmilano.it/wp-json/wp/v2/events?per_page=100&page=${page}&_fields=link,title,content,class_list,acf.date,acf.starts_at,acf.sold_out,acf.canceled,yoast_head_json.og_image`
    ),
    read: alcatraz,
  }),
  feed({
    id: 'magazzini-generali-milan',
    name: 'Magazzini Generali',
    url: 'https://www.magazzinigenerali.org/',
    city: 'Milan',
    pages: [
      'https://www.magazzinigenerali.org/wp-json/tribe/events/v1/events?per_page=50',
    ],
    read: magazziniGenerali,
  }),
  feed({
    id: 'santeria-milan',
    name: 'Santeria',
    url: 'https://www.santeria.milano.it/eventi/',
    city: 'Milan',
    pages: [1, 2].map(
      (page) =>
        `https://www.santeria.milano.it/wp-json/wp/v2/eventi?per_page=100&page=${page}&_fields=link,title,class_list,all_meta.data_inizio,all_meta.sold_out,yoast_head_json.og_image`
    ),
    read: santeria,
  }),
  feed({
    id: 'magnolia-milan',
    name: 'Circolo Magnolia',
    url: 'https://www.circolomagnolia.it/',
    city: 'Milan',
    region: 'Segrate, Lombardy',
    pages: [
      'https://www.circolomagnolia.it/',
      'https://www.circolomagnolia.it/wp-json/wp/v2/event_listing?per_page=100&_fields=link,class_list',
    ],
    read: magnolia,
  }),
  feed({
    id: 'electric-ballroom-london',
    name: 'Electric Ballroom',
    url: 'https://electricballroom.co.uk/whats-on/',
    city: 'London',
    pages: ['https://electricballroom.co.uk/whats-on/'],
    read: electricBallroom,
  }),
  feed({
    id: 'electric-brixton-london',
    name: 'Electric Brixton',
    url: 'https://www.electricbrixton.uk.com/events/',
    city: 'London',
    pages: ['https://www.electricbrixton.uk.com/events/'],
    read: electricBrixton,
  }),
  feed({
    id: 'dome-london',
    name: 'The Dome',
    url: 'https://www.domelondon.co.uk/',
    city: 'London',
    pages: ['https://www.domelondon.co.uk/'],
    read: dome,
  }),
  feed({
    id: 'scala-london',
    name: 'Scala',
    url: 'https://scala.co.uk/events/',
    city: 'London',
    pages: ['https://scala.co.uk/events/'],
    read: scala,
  }),
  feed({
    id: 'troxy-london',
    name: 'Troxy',
    url: 'https://troxy.co.uk/whats-on/',
    city: 'London',
    pages: ['https://troxy.co.uk/whats-on/'],
    delayMs: 10000,
    read: troxy,
  }),
  feed({
    id: 'lido-berlin',
    name: 'Lido',
    url: 'https://www.lido-berlin.de/',
    city: 'Berlin',
    pages: ['https://www.lido-berlin.de/'],
    read: kulturhaeuser({
      item: 'article.event-ticket',
      title: '.event-ticket__content__title a',
      subtitle: '.event-ticket__content__subtitle',
      kind: '.event-ticket__type__label',
      time: '.event-ticket__meta--desktop .event-ticket__meta__times__time__value',
    }),
  }),
  feed({
    id: 'astra-berlin',
    name: 'Astra Kulturhaus',
    url: 'https://www.astra-berlin.de/',
    city: 'Berlin',
    pages: ['https://www.astra-berlin.de/'],
    read: kulturhaeuser({
      item: 'article.event',
      title: 'a.event__title-link',
      subtitle: '.event__subtitle',
      kind: '.event__kind .event__label',
      time: '.event__time-value',
    }),
  }),
  feed({
    id: 'melkweg-amsterdam',
    name: 'Melkweg',
    url: 'https://www.melkweg.nl/en/agenda/',
    city: 'Amsterdam',
    pages: ['https://www.melkweg.nl/en/agenda/'],
    read: melkweg,
  }),
];

const GENERIC_TAGS =
  /^(?:live|live music|concert|concerti|indie|indie pop|alternative|alternativa|sperimentale|industrial|tribute|heavy|new wave|groovy|festival)$/i;
const NOT_A_GIG =
  /\b(?:party|club night|night fever|dj[\s-]?set|karaoke|quiz|bingo|comedy|wrestling|reggaeton|techno|rave|market|brunch|screening|all night long|anni 90|90s)\b/i;
const TRIBUTE =
  /\b(?:tribute|plays?|performs?|performing|celebrat(?:es?|ing)|experience|the music of|songs of)\b/i;

const splitActs = (value: string) => value.split(/\s*[,+]\s*|\s+&\s+/);

/** Splits a venue headline into the act names it actually states. */
export function billedArtists(title: string, subtitle = ''): string[] {
  const clean = (name: string) =>
    name
      .replace(/\((?:[^)]*)\)|\[[^\]]*\]/g, ' ')
      .replace(
        /[\s:,|–—-]*\b(?:sold out|(?:seconda|terza) data|extra show|zusatzshow|matinee|cancelled|postponed|live 20\d\d|(?:(?:uk|eu|european?|world|winter|spring|summer|autumn|anniversary|farewell)\s*(?:&|and|\/)?\s*)*tour\b.*|20\d\d)\s*$/i,
        ''
      )
      .replace(/^(?:an evening with|live nation presents:?)\s+/i, '')
      .replace(/^[\s"'“”|:+*,-]+|[\s"“”|:+*,-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const names = title
    .split(
      /\s+[–—|•]\s+|\s+-\s+|\s+\+\s+|\s+\/\s+|\s+x\s+|:\s+|\s+(?:w\/|feat\.?|ft\.?)\s+/i
    )
    .map(clean);
  let headliners = names.slice(0, 1);
  if (/\s(?:w\/|feat\.?|ft\.?)\s/i.test(title))
    headliners.push(...names.slice(1).flatMap(splitActs));
  else if (/\s[+/x]\s/i.test(title)) headliners = names;
  const billing = subtitle
    .split('|')
    .flatMap((line) => {
      const match =
        /^\s*(?:feat\.?|with|w\/|(?:\+\s*)?(?:special\s+)?(?:support|guests?)s?\s*:?|\+)\s*(.+)$/i.exec(
          line
        );
      return match ? splitActs(match[1].replace(/^:\s*/, '')) : [];
    })
    .map(clean);
  const seen = new Set<string>();
  return [...headliners, ...billing].filter((name) => {
    const key = artistKey(name);
    if (
      !name ||
      name.length > 80 ||
      /^(?:tba|tbc|more|guests?|special guests?|support|friends)$/i.test(
        name
      ) ||
      seen.has(key)
    )
      return false;
    seen.add(key);
    return true;
  });
}

/** Resolves to undefined when the artist could not be checked this time. */
export type ArtistLookup = (
  name: string
) => Promise<string[] | null | undefined>;

/**
 * "Band A & Band B" can be one act or two. Only an unknown name is split, and
 * the billing changes only when every part is a known artist.
 */
async function lookupAct(
  name: string,
  lookup: ArtistLookup
): Promise<{ genres: string[] | null | undefined; acts: string[] }> {
  const genres = await lookup(name);
  const parts = name.split(/\s+(?:&|and|with(?:\s+special\s+guests?)?)\s+/i);
  if (genres !== null || parts.length < 2) return { genres, acts: [name] };
  const found: (string[] | null)[] = [];
  for (const part of parts.slice(0, 3)) {
    const known = await lookup(part);
    if (known === undefined) return { genres: undefined, acts: [name] };
    found.push(known);
  }
  return {
    genres: found.find((known) => known?.length) || found.find(Boolean) || null,
    acts: parts.length <= 3 && found.every(Boolean) ? parts : [name],
  };
}

async function listingGenres(
  listing: Listing,
  lineup: string[],
  lookup: ArtistLookup
): Promise<{
  genres: string[];
  basis: Event['source']['genre_basis'];
  lineup?: string[];
}> {
  const tagged = classifyGenres((listing.tags || []).join(', '));
  if (tagged.length) return { genres: tagged, basis: 'venue' };
  if ((listing.tags || []).some((tag) => !GENERIC_TAGS.test(tag)))
    return { genres: [], basis: 'venue' };
  if (!TRIBUTE.test(listing.title)) {
    for (const name of lineup.slice(0, 3)) {
      const { genres, acts } = await lookupAct(name, lookup);
      if (genres === undefined) return { genres: [], basis: 'artist' };
      if (genres)
        return {
          genres,
          basis: 'artist',
          lineup: lineup.flatMap((act) => (act === name ? acts : [act])),
        };
    }
  }
  return {
    genres: classifyGenres(
      `${listing.title} ${listing.subtitle || ''} ${listing.description || ''}`
    ),
    basis: 'description',
  };
}

export async function readVenueFeed(
  source: VenueFeed,
  pages: FeedPage[],
  lookup: ArtistLookup,
  now = new Date()
): Promise<CalendarResult> {
  let listings: Listing[];
  try {
    listings = source.read(pages, now);
  } catch (error) {
    logger.error(
      { source: source.id, err: error },
      'Venue programme could not be parsed'
    );
    throw new AppError(
      502,
      'SOURCE_LAYOUT_CHANGED',
      `The ${source.name} programme did not have the expected format.`
    );
  }
  if (!listings.some((listing) => listing.title && listing.date))
    throw new AppError(
      502,
      'SOURCE_LAYOUT_CHANGED',
      `No dated listings were found in the ${source.name} programme.`
    );
  const venue: VenueData = venueSchema.parse({
    ...source.venue,
    id: venueKey(source.venue),
    event_count: 0,
    url: new URL(source.url).origin,
    source_url: source.url,
  });
  const result: CalendarResult = {
    events: [],
    venues: [venue],
    skipped: 0,
    warnings: [],
  };
  const today = now.toISOString().slice(0, 10);
  for (const listing of listings) {
    if (
      listing.concert === false ||
      (listing.date && listing.date < today) ||
      NOT_A_GIG.test(listing.title)
    ) {
      result.skipped++;
      continue;
    }
    if (
      !listing.title ||
      !listing.date ||
      !isWebUrl(listing.url) ||
      new URL(listing.url).origin !== new URL(source.url).origin
    ) {
      result.skipped++;
      result.warnings.push(
        'A venue listing had an unverified date, title, or link.'
      );
      continue;
    }
    const billed = billedArtists(listing.title, listing.subtitle);
    const {
      genres,
      basis,
      lineup = billed,
    } = await listingGenres(listing, billed, lookup);
    if (!genres.length) {
      result.skipped++;
      continue;
    }
    const image = supportedImage(listing.image, listing.url);
    result.events.push(
      eventSchema.parse({
        id: `source:${createHash('sha256').update(listing.url).digest('hex').slice(0, 40)}`,
        title: gigTitle(listing.title),
        datetime: listing.time
          ? localDateTime(listing.date, listing.time, source.timeZone)
          : listing.date,
        date_only: !listing.time,
        venue: source.venue,
        lineup: lineup.length ? lineup : [listing.title],
        genres,
        url: listing.url,
        image_url: image,
        image_kind: image ? 'event' : undefined,
        description: `Live at ${source.venue.name}, ${source.venue.city}. Check the venue's listing for tickets, door times, and access.`,
        source: {
          id: source.id,
          name: source.name,
          url: source.url,
          fetched_at: now.toISOString(),
          genre_basis: basis,
        },
        status: listing.status || statusFrom(listing.title) || 'scheduled',
        popularity: 0,
      })
    );
  }
  return result;
}
