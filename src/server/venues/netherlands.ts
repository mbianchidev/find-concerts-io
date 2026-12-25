import { z } from 'zod';
import { load } from '../html';
import { cards, embeddedText, structuredEvents } from '../venue-cards';
import { programmeDate, programmeTime, venueClock } from '../venue-dates';
import {
  feed,
  statusFrom,
  text,
  type ListingParser,
  type VenueFeed,
} from '../venue-listing';

const tolhuistuinEvent = z.object({
  title: z.string(),
  eventStartDate: z.string(),
  eventType: z.object({ label: z.string() }),
  soldOut: z.boolean().nullish(),
  url: z.string(),
});

const tolhuistuin: ListingParser = (pages, now) =>
  pages.flatMap((page) => {
    const items = load(page.text)('agenda-filter-component').attr(':all-items');
    return z
      .array(z.unknown())
      .parse(JSON.parse(items || ''))
      .map((record) => {
        const item = tolhuistuinEvent.safeParse(record).data;
        if (!item) return { title: '', date: null, url: page.url };
        return {
          title: text(item.title),
          date: programmeDate(item.eventStartDate, now),
          time: programmeTime(item.eventStartDate),
          url: item.url,
          concert: /muziek|music/i.test(item.eventType.label),
          status: item.soldOut ? 'sold_out' : undefined,
        };
      });
  });

const ziggoShow = z.object({
  showDate: z.string(),
  showState: z.string().nullish(),
  performerName: z.string(),
  event: z.object({ title: z.string().nullish() }).nullish(),
  genres: z.string().nullish(),
  supportActDescription: z.string().nullish(),
});

const ziggoDome: ListingParser = (pages, now) =>
  pages.flatMap((page) =>
    z
      .object({ data: z.array(z.unknown()) })
      .parse(JSON.parse(page.text))
      .data.map((record) => {
        const item = ziggoShow.safeParse(record).data;
        if (!item) return { title: '', date: null, url: page.url };
        const date = programmeDate(item.showDate, now);
        const support = /^\s*<p><strong>([^<]{2,60})<\/strong><\/p>/.exec(
          item.supportActDescription || ''
        )?.[1];
        return {
          title: text(item.performerName),
          subtitle: [item.event?.title, support && `Support: ${text(support)}`]
            .filter(Boolean)
            .join(' | '),
          date,
          time: programmeTime(item.showDate),
          url: `https://www.ziggodome.nl/agenda/#${date}-${encodeURIComponent(item.performerName)}`,
          tags: z
            .array(z.object({ name: z.string() }))
            .catch([])
            .parse(JSON.parse(item.genres || '[]'))
            .map(({ name }) => name),
          status: statusFrom(item.showState || ''),
        };
      })
  );

const titles = (section: string, field: string) =>
  z
    .array(z.object({ title: z.string() }))
    .catch([])
    .parse(
      JSON.parse(
        new RegExp(`"${field}":(\\[(?:\\{"title":"[^"]*"\\},?)*\\])`).exec(
          section
        )?.[1] || '[]'
      )
    )
    .map(({ title }) => title);

/** Paradiso streams its highlighted gigs as data inside the page scripts. */
const paradiso: ListingParser = (pages, _now, timeZone) =>
  pages.flatMap((page) =>
    embeddedText(page.text)
      .split(/(?="url":"https:\/\/www\.paradiso\.nl\/en\/program\/)/)
      .slice(1)
      .flatMap((section) => {
        const entry =
          /^"url":"([^"]+)".{0,400}?"title":("(?:[^"\\]|\\.)*"),"startDateTime":"([^"]+)"/s.exec(
            section
          );
        if (!entry) return [];
        const start = venueClock(entry[3], timeZone);
        const place = titles(section, 'location')[0];
        return [
          {
            title: text(z.string().parse(JSON.parse(entry[2]))),
            date: start?.date || null,
            time: start?.time,
            url: entry[1],
            image: /"desktop":"([^"]+)"/.exec(section)?.[1],
            tags: titles(section, 'contentCategory').filter(
              (tag) => tag !== 'Concert'
            ),
            concert: titles(section, 'eventType').includes('Concert'),
            venue: place ? { name: place } : undefined,
          },
        ];
      })
  );

const tivoliCards = cards({
  item: 'li.agenda-list-item',
  title: 'h2 a',
  date: 'time',
  link: 'h2 a@href',
  tags: '.js-favourites@data-genre',
  description: '.agenda-list-item__text',
});

const tivoli: ListingParser = (...input) =>
  tivoliCards(...input).map((listing) => ({
    ...listing,
    // Tivoli also programmes nights in the neighbouring club.
    venue: /\bin de helling\b/i.test(listing.description || '')
      ? { name: 'De Helling' }
      : undefined,
  }));

export const NETHERLANDS_FEEDS: VenueFeed[] = [
  feed({
    id: 'paradiso-amsterdam',
    name: 'Paradiso',
    url: 'https://www.paradiso.nl/en',
    city: 'Amsterdam',
    pages: ['https://www.paradiso.nl/en'],
    read: paradiso,
  }),
  feed({
    id: 'occii-amsterdam',
    name: 'OCCII',
    url: 'https://occii.org/events/',
    city: 'Amsterdam',
    pages: ['https://occii.org/events/'],
    read: cards({
      item: 'div.occii-event-display',
      title: 'h3 a',
      date: '.occii-event-times',
      time: '.occii-event-times',
      link: 'h3 a@href',
      image: 'img@data-src',
      description: '.occii-events-description',
    }),
  }),
  feed({
    id: 'q-factory-amsterdam',
    name: 'Q-Factory',
    url: 'https://q-factory.com/nl',
    city: 'Amsterdam',
    pages: ['https://q-factory.com/nl'],
    read: cards({
      item: 'a.block',
      title: '[id="SH-03"]',
      date: '[id="body-md"]',
      link: '@href',
      runs: true,
      description: '[id="body-sm"]',
      keep: ['[id="body-sm"]', /concert/i],
    }),
  }),
  feed({
    id: 'nieuwe-anita-amsterdam',
    name: 'De Nieuwe Anita',
    url: 'https://denieuweanita.nl/',
    city: 'Amsterdam',
    pages: ['https://denieuweanita.nl/'],
    read: cards({
      item: 'article.type-agenda',
      title: 'h2.post_title',
      date: '._space_yearless_date',
      time: '.agenda_time_start',
    }),
  }),
  feed({
    id: 'cinetol-amsterdam',
    name: 'Cinetol',
    url: 'https://www.cinetol.nl/programma',
    city: 'Amsterdam',
    pages: ['https://www.cinetol.nl/programma'],
    read: cards({
      item: '.cms_list-item',
      title: '[fs-list-field="name"]',
      subtitle: '[fs-list-field="support"]',
      date: '.event_date-wrapper.mobile',
      link: 'a[href^="/events/"]@href',
      description: '[fs-list-field="genre"]',
    }),
  }),
  feed({
    id: 'tolhuistuin-amsterdam',
    name: 'Tolhuistuin',
    url: 'https://tolhuistuin.nl/agenda/',
    city: 'Amsterdam',
    pages: ['https://tolhuistuin.nl/agenda/'],
    read: tolhuistuin,
  }),
  feed({
    id: 'afas-live-amsterdam',
    name: 'AFAS Live',
    url: 'https://www.afaslive.nl/agenda',
    city: 'Amsterdam',
    pages: ['https://www.afaslive.nl/agenda'],
    read: cards({
      item: 'article.agendaV2-item',
      title: 'h4',
      date: '.date .d',
      time: 'h4 time',
      runs: true,
    }),
  }),
  feed({
    id: 'ziggo-dome-amsterdam',
    name: 'Ziggo Dome',
    url: 'https://www.ziggodome.nl/agenda/',
    city: 'Amsterdam',
    pages: [0, 50, 100].map(
      (offset) =>
        `https://www.ziggodome.nl/api/agenda/aankomend/?limit=50&offset=${offset}`
    ),
    read: ziggoDome,
  }),
  feed({
    id: 'tivolivredenburg-utrecht',
    name: 'TivoliVredenburg',
    url: 'https://www.tivolivredenburg.nl/agenda/',
    city: 'Utrecht',
    pages: [
      'https://www.tivolivredenburg.nl/agenda/?sf_genre=metal-punk-heavy',
      'https://www.tivolivredenburg.nl/agenda/page/2/?sf_genre=metal-punk-heavy',
    ],
    read: tivoli,
  }),
  feed({
    id: 'ekko-utrecht',
    name: 'EKKO',
    url: 'https://ekko.nl/agenda/',
    city: 'Utrecht',
    pages: ['https://ekko.nl/agenda/'],
    read: cards({
      item: 'a.event-line-item',
      title: 'h3',
      subtitle: 'h3 + span',
      date: 'span.whitespace-nowrap',
      link: '@href',
      description: '[title]@title',
      keep: ['button', /concert/i],
    }),
  }),
  feed({
    id: 'acu-utrecht',
    name: 'ACU',
    url: 'https://acu.nl/',
    city: 'Utrecht',
    pages: ['https://acu.nl/'],
    read: cards({
      item: 'li.AgendaEntry',
      title: '.pseudo-h2',
      subtitle: '.pseudo-h3',
      date: 'a@href',
      time: '.AgendaDetails',
    }),
  }),
  feed({
    id: 'de-helling-utrecht',
    name: 'De Helling',
    url: 'https://dehelling.nl/agenda/',
    city: 'Utrecht',
    pages: ['https://dehelling.nl/agenda/'],
    read: structuredEvents,
  }),
  feed({
    id: 'patronaat-haarlem',
    name: 'Patronaat',
    url: 'https://patronaat.nl/programma/',
    city: 'Haarlem',
    pages: ['https://patronaat.nl/programma/'],
    read: cards({
      item: '.event-program',
      title: 'h3 a',
      subtitle: '.event-program__subtitle',
      date: '.event-program__date',
      link: 'h3 a@href',
      tags: '.event__tags-item--genre',
    }),
  }),
];
