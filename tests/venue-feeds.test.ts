import assert from 'node:assert/strict';
import test from 'node:test';
import imageSources from '../src/lib/image-sources.json';
import {
  billedArtists,
  localDateTime,
  readVenueFeed,
  VENUE_FEEDS,
  weekdayDate,
  type ArtistLookup,
} from '../src/server/venue-feeds';

const now = new Date('2026-12-25T12:00:00Z');
const known: Record<string, string[]> = {
  'mock anvil': ['Metal'],
  'fictional static': ['Punk'],
  'velvet crooner': [],
};
const lookup: ArtistLookup = async (name) => known[name.toLowerCase()] ?? null;

function read(id: string, pages: string[], find = lookup) {
  const source = VENUE_FEEDS.find((entry) => entry.id === id);
  assert.ok(source);
  return readVenueFeed(
    source,
    pages.map((text, index) => ({
      url: source.pages[index] || source.url,
      text,
    })),
    find,
    now
  );
}

test('every tracked city has direct venue coverage on its own HTTPS site', () => {
  assert.deepEqual(
    [...new Set(VENUE_FEEDS.map((source) => source.city))].sort(),
    ['Amsterdam', 'Berlin', 'Haarlem', 'London', 'Milan', 'Utrecht']
  );
  for (const source of VENUE_FEEDS)
    for (const page of source.pages) {
      assert.equal(new URL(page).protocol, 'https:');
      const site = (url: string) =>
        new URL(url).hostname.split('.').slice(-2).join('.');
      assert.equal(site(page), site(source.url));
    }
});

test('local times keep daylight saving and yearless dates need a matching weekday', () => {
  assert.equal(
    localDateTime('2027-07-06', '21:00', 'Europe/Rome'),
    '2027-07-06T21:00:00+02:00'
  );
  assert.equal(
    localDateTime('2027-01-06', '19:30', 'Europe/London'),
    '2027-01-06T19:30:00+00:00'
  );
  assert.equal(weekdayDate('Friday 15th January', now), '2027-01-15');
  assert.equal(weekdayDate('Monday 15th January', now), null);
});

test('billing separates acts from tour names without splitting band names', () => {
  assert.deepEqual(billedArtists('MOCK ANVIL – EUROPEAN TOUR 2027'), [
    'MOCK ANVIL',
  ]);
  assert.deepEqual(billedArtists('Sleeping with Examples'), [
    'Sleeping with Examples',
  ]);
  assert.deepEqual(
    billedArtists('Example Fest w/ Mock Anvil, Fictional Static'),
    ['Example Fest', 'Mock Anvil', 'Fictional Static']
  );
  assert.deepEqual(
    billedArtists(
      'EXAMPLE FEST',
      'feat. MOCK ANVIL, PAPER SAINTS | + Support: THUS & CO'
    ),
    ['EXAMPLE FEST', 'MOCK ANVIL', 'PAPER SAINTS', 'THUS', 'CO']
  );
});

test('Alcatraz keeps live rock and metal, drops club nights, and reports odd records', async () => {
  const record = (slug: string, title: string, more = {}, live = true) => ({
    link: `https://alcatrazmilano.it/eventi/${slug}/`,
    title: { rendered: title },
    content: { rendered: '<p>Un concerto.</p>' },
    class_list: [live ? 'event_category-live' : 'event_category-club'],
    acf: {
      date: '20270325',
      starts_at: '21:00:00',
      sold_out: false,
      canceled: false,
      ...more,
    },
    yoast_head_json: [],
  });
  const result = await read('alcatraz-milan', [
    JSON.stringify([
      record('mock-anvil', 'MOCK ANVIL &#8211; EUROPE 2027', {
        sold_out: true,
      }),
      record('crooner', 'Velvet Crooner'),
      record('disco', 'Mock Anvil', {}, false),
      record('old', 'Mock Anvil', { date: '20200101' }),
      { link: 7 },
    ]),
  ]);
  assert.equal(result.events.length, 1);
  assert.equal(result.skipped, 4);
  assert.equal(result.warnings.length, 1);
  const [event] = result.events;
  assert.equal(event.datetime, '2027-03-25T21:00:00+01:00');
  assert.equal(event.status, 'sold_out');
  assert.equal(event.venue.city, 'Milan');
  assert.deepEqual(event.lineup, ['MOCK ANVIL']);
  assert.equal(event.source.genre_basis, 'artist');
});

test('unknown joint names are split into known co-headliners, never real band names', async () => {
  const lookups: Record<string, string[]> = {
    ...known,
    'mock & the anvils': ['Rock'],
  };
  const titles = [
    'Mock Anvil & Fictional Static',
    'Mock & The Anvils',
    'Mock Anvil & Nobody Known',
    'Velvet Crooner & Nobody Known',
  ];
  const result = await read(
    'alcatraz-milan',
    [
      JSON.stringify(
        titles.map((title, index) => ({
          link: `https://alcatrazmilano.it/eventi/${index}/`,
          title: { rendered: title },
          content: { rendered: '' },
          class_list: ['event_category-live'],
          acf: {
            date: '20270325',
            starts_at: '21:00:00',
            sold_out: false,
            canceled: false,
          },
          yoast_head_json: [],
        }))
      ),
    ],
    async (name) => lookups[name.toLowerCase()] ?? null
  );
  assert.deepEqual(
    result.events.map((event) => [event.lineup, event.genres]),
    [
      [['Mock Anvil', 'Fictional Static'], ['Metal']],
      [['Mock & The Anvils'], ['Rock']],
      [['Mock Anvil & Nobody Known'], ['Metal']],
    ]
  );
});

test('venue genre tags decide before any artist lookup', async () => {
  const item = (slug: string, tags: string[]) => ({
    link: `https://www.santeria.milano.it/evento/${slug}/`,
    title: { rendered: 'Mock Anvil' },
    class_list: tags.map((tag) => `genere-${tag}`),
    all_meta: { data_inizio: ['2027-04-13 21:00:00'], sold_out: ['0'] },
  });
  const result = await read(
    'santeria-milan',
    [
      JSON.stringify([
        item('rock', ['punk-rock']),
        item('pop', ['pop']),
        item('talk', ['comedy', 'rock']),
      ]),
    ],
    async () => assert.fail('A tagged listing must not trigger a lookup.')
  );
  assert.deepEqual(
    result.events.map((event) => [event.url, event.genres]),
    [['https://www.santeria.milano.it/evento/rock/', ['Rock', 'Punk']]]
  );
  assert.equal(result.events[0].source.genre_basis, 'venue');
});

test('Berlin programme entries use the start time and billed support acts', async () => {
  const result = await read('lido-berlin', [
    `<article class="event-ticket" data-realdate="2027-01-28 18:30:00 +0100">
      <div class="event-ticket__meta--desktop"><b class="event-ticket__meta__times__time__value">18:30</b><b class="event-ticket__meta__times__time__value">19:30</b></div>
      <h1 class="event-ticket__content__title"><a href="/events/mock-anvil">MOCK ANVIL</a></h1>
      <div class="event-ticket__content__subtitle">"Loud Tour" <br>+ Support: PAPER SAINTS</div>
      <div class="event-ticket__type__label">Concert</div></article>
    <article class="event-ticket" data-realdate="2027-01-29 23:00:00 +0100">
      <h1 class="event-ticket__content__title"><a href="/events/night">Fictional Static</a></h1>
      <div class="event-ticket__type__label">Party</div></article>`,
  ]);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].datetime, '2027-01-28T19:30:00+01:00');
  assert.deepEqual(result.events[0].lineup, ['MOCK ANVIL', 'PAPER SAINTS']);
});

test('SO36 keeps concerts in its own hall with their support acts', async () => {
  const product = (id: number, title: string, more = {}) => ({
    title,
    subtitle: '',
    supertitle: 'Konzert',
    valid_start_on: '2027-02-05',
    time_begin: '19:00',
    location_ids: [1],
    sold_out_status_text: null,
    image: { url: `/uploads/so36/ticket/image/${id}/poster.jpeg` },
    url: `/produkte/${id}-tickets-example`,
    ...more,
  });
  const result = await read('so36-berlin', [
    JSON.stringify({
      locations: [
        { id: 1, title: 'SO36' },
        { id: 2, title: 'Fictional Annex' },
      ],
      products: [
        product(1, 'MOCK ANVIL', { subtitle: '+ PAPER SAINTS + THUS' }),
        product(2, 'FICTIONAL STATIC *ZUSATZSHOW*', {
          subtitle: 'Plus Special Guest: Paper Saints',
          sold_out_status_text: 'Ausverkauft',
        }),
        product(3, 'Mock Anvil', { supertitle: 'Party' }),
        product(4, 'Mock Anvil', { location_ids: [2] }),
        { id: 5 },
      ],
    }),
  ]);
  assert.equal(result.events.length, 2);
  assert.equal(result.warnings.length, 1);
  const [first, second] = result.events;
  assert.equal(first.datetime, '2027-02-05T19:00:00+01:00');
  assert.equal(first.status, 'scheduled');
  assert.equal(first.url, 'https://www.so36.com/produkte/1-tickets-example');
  assert.equal(
    first.image_url,
    'https://www.so36.com/uploads/so36/ticket/image/1/poster.jpeg'
  );
  assert.deepEqual(first.lineup, ['MOCK ANVIL', 'PAPER SAINTS', 'THUS']);
  assert.equal(second.title, 'FICTIONAL STATIC ZUSATZSHOW');
  assert.deepEqual(second.lineup, ['FICTIONAL STATIC', 'Paper Saints']);
  assert.equal(second.status, 'sold_out');
});

test('London and Amsterdam programmes are read from their own markup', async () => {
  const ballroom = await read('electric-ballroom-london', [
    `<div class="grid-block live whats-on"><div class="grid-image" style="background-image: url('https://electricballroom.co.uk/a.jpg');"><span class="event-date">Friday 15th January</span></div>
    <h2 class="event-name"><a href="https://electricballroom.co.uk/mock-anvil/">Mock Anvil</a></h2><span class="event-time">7.00PM</span></div>`,
  ]);
  assert.equal(ballroom.events[0].datetime, '2027-01-15T19:00:00+00:00');
  assert.equal(
    ballroom.events[0].image_url,
    'https://electricballroom.co.uk/a.jpg'
  );

  const melkweg = await read('melkweg-amsterdam', [
    `<ol><li class="x_event-list-compact__item__1"><h2><time datetime="2027-02-10">We 10 Feb</time></h2><ol><li>
      <a class="x_event-compact__1" href="/en/agenda/mock-anvil/"><ul><li class="x_type-item__1"><span>Concert</span></li></ul><h3>Mock Anvil</h3>
      <p><span class="x_tags-list__tag__1"><span>Metalcore</span> · </span></p><span class="x_label__1">Sold out</span></a></li></ol></li></ol>`,
  ]);
  assert.equal(melkweg.events[0].status, 'sold_out');
  assert.equal(melkweg.events[0].date_only, true);
  assert.deepEqual(melkweg.events[0].genres, ['Metal', 'Hardcore punk']);
});

test('a changed venue layout is an explicit error', async () => {
  await assert.rejects(
    () => read('scala-london', ['<main>New website</main>']),
    /No dated listings/
  );
  await assert.rejects(
    () => read('alcatraz-milan', ['<html>Maintenance</html>']),
    /expected format/
  );
});

test('picture hosts stay within the 50 that Next.js accepts', () => {
  const { imageHosts } = imageSources;
  assert.equal(new Set(imageHosts).size, imageHosts.length);
  assert.ok(imageHosts.length <= 50);
});
