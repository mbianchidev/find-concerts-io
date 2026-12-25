import { z } from 'zod';
import { anchor, cards, embeddedText } from '../venue-cards';
import { programmeDate, programmeTime } from '../venue-dates';
import {
  feed,
  text,
  type ListingParser,
  type VenueFeed,
} from '../venue-listing';

/** Village Underground and EartH share one site design. */
const listedEvents = cards({
  item: 'li.list--events__item',
  title: 'h3',
  date: 'time[itemprop="startDate"]@datetime',
  time: 'time.time',
  tags: '.listed-in',
});

const kokoCards = cards({
  item: '[data-genre-ids]',
  title: '[class*="__title"]',
  subtitle: '[class*="__subtitle"]',
  date: '[class*="__date"]',
  tags: '@data-genre-ids',
});

const koko: ListingParser = (pages, now, timeZone) =>
  pages.flatMap((page) => {
    const genres = new Map(
      z
        .array(z.object({ id: z.number(), name: z.string() }))
        .catch([])
        .parse(
          JSON.parse(
            /"genres":(\[\{"id":[^\]]*\])/.exec(embeddedText(page.text))?.[1] ||
              '[]'
          )
        )
        .map(({ id, name }) => [String(id), text(name)])
    );
    return kokoCards([page], now, timeZone).map((listing) => ({
      ...listing,
      tags: listing.tags?.flatMap((id) => genres.get(id) || []),
    }));
  });

/** MOTH Club writes every gig as one sentence with its genres and doors. */
const mothClub: ListingParser = (pages, now) =>
  pages.flatMap((page) => {
    const seen = new Set<string>();
    return [
      ...text(page.text.replace(/<[^>]*>|\\[nrt]/g, ' ')).matchAll(
        /([^.;"<>{}]{2,140}?) at MOTH Club, Hackney, London, (\w{3} \d{1,2} \w{3,9} \d{4})\. ([^.]{2,80})\. Doors ([\d:.]+\s*[ap]m)/g
      ),
    ].flatMap(([, title, day, genres, doors]) => {
      const date = programmeDate(day, now);
      const url = anchor(page.url, date, title.trim());
      if (seen.has(url)) return [];
      seen.add(url);
      return [
        {
          title: title.trim(),
          date,
          time: programmeTime(doors),
          url,
          tags: genres.split(/\s*,\s*/),
        },
      ];
    });
  });

export const LONDON_FEEDS: VenueFeed[] = [
  feed({
    id: 'new-cross-inn-london',
    name: 'New Cross Inn',
    url: 'https://www.newcrossinn.com/gigs/',
    city: 'London',
    houseGenres: ['Punk', 'Metal'],
    pages: ['https://www.newcrossinn.com/gigs/'],
    read: cards({
      item: 'li.col-span-1',
      title: '.nci-event-name',
      date: 'dd',
      time: 'dd',
    }),
  }),
  feed({
    id: 'cart-and-horses-london',
    name: 'Cart & Horses',
    url: 'https://www.cartandhorses.london/news-offers-events/',
    city: 'London',
    houseGenres: ['Metal', 'Rock'],
    pages: ['https://www.cartandhorses.london/news-offers-events/'],
    read: cards({
      item: 'article.calendar-list',
      title: 'h1 a',
      date: ['.calendar-list__day', '.calendar-list__month'],
      link: 'h1 a@href',
    }),
  }),
  feed({
    id: 'lexington-london',
    name: 'The Lexington',
    url: 'https://www.thelexington.co.uk/events.php',
    city: 'London',
    pages: ['https://www.thelexington.co.uk/events.php'],
    read: cards({
      item: 'article.event-card',
      title: 'h2 a',
      date: '.event-date',
      time: '.event-date',
      link: 'h2 a@href',
      commaBill: true,
      keep: ['.event-label', /gig/i],
    }),
  }),
  feed({
    id: 'fighting-cocks-london',
    name: 'The Fighting Cocks',
    url: 'https://the-fighting-cocks.co.uk/gigs-events/',
    city: 'London',
    region: 'Kingston upon Thames, England',
    pages: ['https://the-fighting-cocks.co.uk/gigs-events/'],
    read: cards({
      item: 'li[id="livegig"]',
      title: 'h4',
      date: '.eDate',
      time: '.eTime',
    }),
  }),
  feed({
    id: 'dublin-castle-london',
    name: 'Dublin Castle',
    url: 'https://bugbearbookings.com/dublin-castle/',
    city: 'London',
    pages: ['https://bugbearbookings.com/dublin-castle/'],
    read: cards({
      item: 'div.listing',
      title: '.listingTitle',
      date: '.listingDate',
      time: '.listingDate',
    }),
  }),
  feed({
    id: 'islington-assembly-hall-london',
    name: 'Islington Assembly Hall',
    url: 'https://islingtonassemblyhall.co.uk/events/',
    city: 'London',
    pages: ['https://islingtonassemblyhall.co.uk/events/'],
    read: cards({
      item: 'li.event__item',
      title: '.event__item__title',
      date: '.event__item__date',
    }),
  }),
  feed({
    id: 'roundhouse-london',
    name: 'Roundhouse',
    url: 'https://www.roundhouse.org.uk/whats-on/',
    city: 'London',
    pages: [
      'https://www.roundhouse.org.uk/whats-on/',
      ...[2, 3, 4, 5, 6].map(
        (page) => `https://www.roundhouse.org.uk/whats-on/page/${page}/`
      ),
    ],
    read: cards({
      item: 'div.event-card',
      title: '.event-card__title',
      subtitle: '.event-card__subtitle',
      date: '.event-card__date',
      drop: ['.event-card__season-label', /term|course|workshop/i],
    }),
  }),
  feed({
    id: 'koko-london',
    name: 'KOKO',
    url: 'https://www.koko.co.uk/whats-on',
    city: 'London',
    pages: ['https://www.koko.co.uk/whats-on'],
    read: koko,
  }),
  feed({
    id: 'village-underground-london',
    name: 'Village Underground',
    url: 'https://villageunderground.co.uk/events/',
    city: 'London',
    pages: ['https://villageunderground.co.uk/events/'],
    read: listedEvents,
  }),
  feed({
    id: 'earth-london',
    name: 'EartH',
    url: 'https://earthackney.co.uk/events/',
    city: 'London',
    pages: ['https://earthackney.co.uk/events/'],
    read: listedEvents,
  }),
  feed({
    id: 'moth-club-london',
    name: 'MOTH Club',
    url: 'https://mothclub.co.uk/',
    city: 'London',
    pages: ['https://mothclub.co.uk/'],
    read: mothClub,
  }),
  feed({
    id: '100-club-london',
    name: '100 Club',
    url: 'https://www.the100club.co.uk/',
    city: 'London',
    pages: ['https://www.the100club.co.uk/'],
    read: cards({
      item: 'a.wrap',
      title: 'h2',
      date: 'p.date',
      link: '@href',
    }),
  }),
  feed({
    id: 'barfly-camden-london',
    name: 'Barfly Camden',
    url: 'https://www.barflycamden.com/',
    city: 'London',
    pages: ['https://www.barflycamden.com/'],
    read: cards({
      item: '.barfly--event--card--wrapper',
      title: '.barfly--event--card--title',
      date: '.barfly--event--card--date',
      description: '.barfly--event--card--details',
      keep: ['.event--category--identifier', /live/i],
    }),
  }),
  feed({
    id: 'signature-brew-london',
    name: 'Signature Brew',
    url: 'https://events.signaturebrew.co.uk/',
    city: 'London',
    pages: ['https://events.signaturebrew.co.uk/'],
    read: cards({
      item: '.cal-info',
      title: '.b-show',
      date: '.months.date',
      time: '.months.date',
      venue: '.venuename',
    }),
  }),
  feed({
    id: 'dingwalls-london',
    name: 'Dingwalls',
    url: 'https://dingwalls.com/whats-on/',
    city: 'London',
    pages: ['https://dingwalls.com/whats-on/'],
    read: cards({
      item: '.e-loop-item',
      title: 'h1 a',
      date: 'p.elementor-heading-title',
      link: 'h1 a@href',
    }),
  }),
  feed({
    id: 'windmill-brixton-london',
    name: 'The Windmill',
    url: 'https://www.windmillbrixton.co.uk/',
    city: 'London',
    pages: ['https://www.windmillbrixton.co.uk/'],
    read: cards({
      item: 'a.EventLink',
      title: '.title',
      date: '@href',
      time: '.eventTime',
      link: '@href',
      commaBill: true,
    }),
  }),
  feed({
    id: 'heaven-london',
    name: 'Heaven',
    url: 'https://g-a-yandheaven.co.uk/listings/',
    city: 'London',
    pages: ['https://g-a-yandheaven.co.uk/listings/'],
    read: cards({
      item: 'article.event-card',
      title: '.title',
      subtitle: '.support',
      date: '.datetime@content',
      time: '.datetime@content',
    }),
  }),
  feed({
    id: 'outernet-london',
    name: 'Outernet Live',
    url: 'https://www.outernet.com/events',
    city: 'London',
    pages: ['https://www.outernet.com/events'],
    read: cards({
      item: 'a.event-row-link',
      title: 'h3',
      date: '.event-row-meta',
      time: '.event-row-meta',
      link: '@href',
      venue: '.event-row-meta span',
    }),
  }),
  feed({
    id: 'eventim-apollo-london',
    name: 'Eventim Apollo',
    url: 'https://www.eventimapollo.com/events/',
    city: 'London',
    pages: ['https://www.eventimapollo.com/events/'],
    read: cards({
      item: 'div.search-item',
      title: '.card__title',
      date: '.date',
      link: 'a.cover-link@href',
    }),
  }),
  feed({
    id: 'the-o2-london',
    name: 'The O2',
    url: 'https://www.theo2.co.uk/events',
    city: 'London',
    pages: [0, 60, 120].map(
      (offset) =>
        `https://www.theo2.co.uk/events/events_ajax/${offset}?category=0&venue=0&team=0&exclude=&per_page=60&came_from_page=event-list-page`
    ),
    read: cards({
      item: '.eventItem',
      title: 'h3 a',
      subtitle: '.tagline',
      date: '.date',
      time: '.start',
      link: 'h3 a@href',
      venue: '.location',
    }),
  }),
];
