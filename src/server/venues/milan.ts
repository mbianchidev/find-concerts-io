import { z } from 'zod';
import { load } from '../html';
import { cards, tribeEvents } from '../venue-cards';
import { programmeDate, programmeTime } from '../venue-dates';
import {
  feed,
  statusFrom,
  text,
  type ListingParser,
  type VenueFeed,
} from '../venue-listing';

const fabrique: ListingParser = (pages, now) =>
  pages.flatMap((page) =>
    [
      ...page.text
        .replaceAll('&quot;', '"')
        .matchAll(
          /"Title":\[0,("(?:[^"\\]|\\.)*")\],"Permalink":\[0,"([^"]+)"\],"EventDate":\[0,"([^"]+)"\],"Status":\[0,"([^"]*)"\]/g
        ),
    ].map(([, title, slug, date, status]) => ({
      title: text(z.string().parse(JSON.parse(title))),
      date: programmeDate(date, now),
      url: `https://fabriquemilano.it/it/eventi/${slug}/`,
      status: statusFrom(status),
    }))
  );

const bloomEvent = z.object({
  subject: z.literal('event'),
  id: z.number(),
  slug: z.string(),
  type: z.string(),
  title: z.string(),
  subTitle: z.string().nullish(),
  date: z.string(),
  time: z.string().nullish(),
  teaser: z.string().nullish(),
  location: z.object({ isBloom: z.boolean() }).nullish(),
  categories: z.array(z.object({ name: z.string() })).nullish(),
});

const bloom: ListingParser = (pages, now) =>
  pages.flatMap((page) => {
    const found: z.infer<typeof bloomEvent>[] = [];
    const visit = (value: unknown): void => {
      const event = bloomEvent.safeParse(value).data;
      if (event) found.push(event);
      else if (value && typeof value === 'object')
        Object.values(value).forEach(visit);
    };
    visit(JSON.parse(load(page.text)('#__NEXT_DATA__').text()));
    return found.map((item) => ({
      title: text(item.title),
      subtitle: item.subTitle === item.title ? '' : text(item.subTitle || ''),
      date: programmeDate(item.date, now),
      time: programmeTime(item.time || ''),
      url: new URL(`/calendario/${item.id}/${item.slug}`, page.url).href,
      description: text(item.teaser || ''),
      concert:
        !/^(?:cinema|course)$/.test(item.type) &&
        item.location?.isBloom !== false,
    }));
  });

const MILAN_AREA =
  /\bmilano\b|\((?:mi|mb)\)|\b(?:trezzo|legnano|segrate|assago|sesto san giovanni|cusano|paderno dugnano|mezzago)\b/i;
const HALLS: [RegExp, string][] = [
  [/cripta/i, 'La Cripta'],
  [/carroponte/i, 'Carroponte'],
  [/live club/i, 'Live Club'],
];

/** The Italian metal calendar covers clubs that publish no programme online. */
const trueMetal: ListingParser = (pages, now) =>
  pages.flatMap((page) => {
    const $ = load(page.text);
    return $('a[href*="/concerti/"]')
      .toArray()
      .flatMap((element) => {
        const item = $(element);
        const lines = item
          .find('span')
          .toArray()
          .map((line) => $(line))
          .filter((line) => !line.find('span').length)
          .map((line) => line.text().replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        const month = lines.findIndex((line) =>
          /^\p{L}{3} 20\d\d$/u.test(line)
        );
        const [billing, place = ''] = lines.slice(month + 1);
        if (month < 1 || !billing || !MILAN_AREA.test(`${billing} ${place}`))
          return [];
        const [title, at = ''] = billing.split(/\s+@\s+/);
        const [town, listed] = place.split(' · ');
        const hall = (listed || at || town)
          .split(/\s+-\s+|,/)[0]
          .replace(/\([^)]*\)|\bdi milano\b/gi, '')
          .trim();
        if (!hall) return [];
        const suburb = listed && !/^milano$/i.test(town) ? town : '';
        return [
          {
            title,
            date: programmeDate(
              lines.slice(month - 1, month + 1).join(' '),
              now
            ),
            url: new URL(item.attr('href') || '', page.url).href,
            image: item.find('img').attr('src'),
            tags: ['Metal'],
            venue: {
              name: HALLS.find(([name]) => name.test(hall))?.[1] || hall,
              ...(suburb && {
                region: `${suburb.replace(/\s*\([^)]*\)/, '')}, Lombardy`,
              }),
            },
          },
        ];
      });
  });

export const MILAN_FEEDS: VenueFeed[] = [
  feed({
    id: 'live-club-milan',
    name: 'Live Club',
    url: 'https://www.liveclub.it/eventi/',
    city: 'Milan',
    region: "Trezzo sull'Adda, Lombardy",
    pages: ['https://www.liveclub.it/eventi/'],
    read: cards({
      item: 'article.bufev-card',
      title: '.bufev-title',
      subtitle: '.bufev-sub',
      date: '.bufev-bar',
      time: '.bufev-schedule',
    }),
  }),
  feed({
    id: 'fabrique-milan',
    name: 'Fabrique',
    url: 'https://fabriquemilano.it/it/',
    city: 'Milan',
    pages: ['https://fabriquemilano.it/it/'],
    read: fabrique,
  }),
  feed({
    id: 'bellezza-milan',
    name: 'Arci Bellezza',
    url: 'https://arcibellezza.it/',
    city: 'Milan',
    pages: [
      'https://arcibellezza.it/wp-json/tribe/events/v1/events?per_page=50',
    ],
    read: tribeEvents,
  }),
  feed({
    id: 'bloom-milan',
    name: 'Bloom',
    url: 'https://bloomnet.org/calendario',
    city: 'Milan',
    region: 'Mezzago, Lombardy',
    pages: ['https://bloomnet.org/calendario'],
    read: bloom,
  }),
  feed({
    id: 'biko-milan',
    name: 'Biko',
    url: 'https://www.bikoclub.net/',
    city: 'Milan',
    pages: ['https://www.bikoclub.net/'],
    read: cards({
      heading: 'td.titolo-1',
      item: 'td.titolo-5',
      title: '',
      date: [],
    }),
  }),
  feed({
    id: 'truemetal-milan',
    name: 'TrueMetal.it',
    calendar: true,
    url: 'https://www.truemetal.it/concerti',
    city: 'Milan',
    pages: [
      'https://www.truemetal.it/concerti',
      ...[2, 3, 4, 5].map(
        (page) => `https://www.truemetal.it/concerti?page=${page}`
      ),
    ],
    read: trueMetal,
  }),
];
