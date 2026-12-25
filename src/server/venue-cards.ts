import { z } from 'zod';
import { load } from './html';
import { parseConcertDate } from './imports';
import { programmeDate, programmeTime, venueClock } from './venue-dates';
import {
  backgroundImage,
  paragraphs,
  statusFrom,
  text,
  twentyFourHour,
  type Listing,
  type ListingParser,
} from './venue-listing';

/** A CSS selector, or `selector@attribute`; `@attribute` reads the entry itself. */
type Field = string;

export interface CardRules {
  item: string;
  /** Precedes a group of entries, such as "January 2027"; joins their dates. */
  heading?: string;
  title: Field;
  subtitle?: Field;
  acts?: Field;
  date: Field | Field[];
  time?: Field;
  link?: Field;
  image?: Field;
  tags?: Field;
  description?: Field;
  venue?: Field;
  /** "A, B, C - Name of the night": commas in the title separate acts. */
  commaBill?: boolean;
  /** One page covers a run of nights, so the date completes the link. */
  runs?: boolean;
  /** Entries stay only when this field matches. */
  keep?: [Field, RegExp];
  /** Entries go when this field matches. */
  drop?: [Field, RegExp];
}

type Entry = ReturnType<ReturnType<typeof load>>;

const spaced = (html: string) => text(html.replace(/<(?=[/a-z])/gi, ' <'));
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/;

/** Marks an entry on its programme page when it has no page of its own. */
export function anchor(page: string, date: string | null, title: string) {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return new URL(`#${[date, slug].filter(Boolean).join('-')}`, page).href;
}

function ownLink(href: string | undefined, page: string): string | undefined {
  if (!href || href.startsWith('#')) return undefined;
  try {
    const url = new URL(href, page);
    return url.origin === new URL(page).origin ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Some programmes arrive as a JSON string of markup. */
const markup = (body: string) =>
  body.trimStart().startsWith('"') ? z.string().parse(JSON.parse(body)) : body;

/** Joins the data that Next.js pages stream inside their scripts. */
export const embeddedText = (html: string) =>
  [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)]
    .map(([, chunk]) => z.string().parse(JSON.parse(chunk)))
    .join('');

/** Reads a programme whose entries share one repeated block of markup. */
export const cards =
  (rules: CardRules): ListingParser =>
  (pages, now, timeZone) =>
    pages.flatMap((page) => {
      const $ = load(markup(page.text));
      const read = (item: Entry, field: Field | undefined): string[] => {
        if (field === undefined) return [];
        const [selector, attribute] = field.split('@');
        return (selector ? item.find(selector) : item)
          .toArray()
          .map((element) =>
            attribute
              ? $(element).attr(attribute) || ''
              : spaced($.html(element))
          )
          .filter(Boolean);
      };
      const headings = new Set(rules.heading ? $(rules.heading).toArray() : []);
      let heading = '';
      return $([rules.heading, rules.item].filter(Boolean).join(', '))
        .toArray()
        .flatMap((element): Listing[] => {
          if (headings.has(element)) {
            heading = spaced($.html(element));
            return [];
          }
          const item = $(element);
          const title = (read(item, rules.title)[0] || '')
            .replace(/\s+\d{1,2}[:.]\d{2}$/, '')
            .replace(/^["“”\s]+|["“”\s]+$/g, '');
          const when = [rules.date]
            .flat()
            .flatMap((field) => read(item, field))
            .concat(heading)
            .join(' ')
            .trim();
          if (!title) return [];
          const instant = INSTANT.test(when) && venueClock(when, timeZone);
          const date = instant ? instant.date : programmeDate(when, now);
          const image = read(item, rules.image || 'img@src')
            .map((source) => backgroundImage(source) || source)
            .find((source) => !source.startsWith('data:'));
          const url =
            read(item, rules.link || 'a@href')
              .map((href) => ownLink(href, page.url))
              .find(Boolean) || anchor(page.url, date, title);
          // Webflow keeps the sold-out and cancelled labels of every entry.
          const visible = item.clone();
          visible.find('.w-condition-invisible').remove();
          const matches = ([field, pattern]: [Field, RegExp]) =>
            read(item, field).some((value) => pattern.test(value));
          return [
            {
              title,
              subtitle: read(item, rules.subtitle).join(' | '),
              acts: rules.commaBill
                ? title.split(/\s+[-–]\s+/)[0].split(/,\s+/)
                : read(item, rules.acts),
              date,
              time:
                (rules.time !== undefined &&
                  programmeTime(read(item, rules.time).join(' '))) ||
                (instant ? instant.time : undefined),
              url: rules.runs && date ? new URL(`#${date}`, url).href : url,
              image: image && new URL(image, page.url).href,
              tags: read(item, rules.tags)
                .flatMap((value) => value.split(/\s*[,/|\\]\s*/))
                .filter(Boolean),
              description: read(item, rules.description).join(' '),
              venue: rules.venue
                ? { name: read(item, rules.venue)[0] }
                : undefined,
              concert:
                (!rules.keep || matches(rules.keep)) &&
                !(rules.drop && matches(rules.drop)),
              status: statusFrom(visible.text()),
              notice: visible.text().replace(/\s+/g, ' '),
            },
          ];
        });
    });

const structuredEvent = z.object({
  '@type': z.string(),
  name: z.string(),
  url: z.string().optional(),
  image: z.union([z.string(), z.array(z.string())]).optional(),
  description: z.string().optional(),
  startDate: z.string(),
  eventStatus: z.string().optional(),
  offers: z.unknown().optional(),
});

/** Reads schema.org events that a venue publishes for search engines. */
export const structuredEvents: ListingParser = (pages, now, timeZone) =>
  pages.flatMap((page) => {
    const $ = load(page.text);
    return $('script[type="application/ld+json"]')
      .toArray()
      .flatMap((element) => {
        try {
          const data: unknown = JSON.parse($(element).text());
          return Array.isArray(data) ? data : [data];
        } catch {
          // One broken block must not hide the others.
          return [];
        }
      })
      .flatMap((record): Listing[] => {
        const item = structuredEvent.safeParse(record).data;
        if (!item || !/Event$/.test(item['@type'])) return [];
        const instant =
          INSTANT.test(item.startDate) && venueClock(item.startDate, timeZone);
        const title = text(item.name);
        const date = instant
          ? instant.date
          : programmeDate(item.startDate, now);
        return [
          {
            title,
            date,
            time: instant ? instant.time : programmeTime(item.startDate),
            url: ownLink(item.url, page.url) || anchor(page.url, date, title),
            image: [item.image].flat()[0],
            description: text(item.description || ''),
            status: statusFrom(
              `${item.eventStatus || ''} ${JSON.stringify(item.offers || '')}`
            ),
          },
        ];
      });
  });

/** The public feed of WordPress sites that run The Events Calendar. */
export const tribeEvents: ListingParser = (pages) =>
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
