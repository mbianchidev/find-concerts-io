import assert from 'node:assert/strict';
import test from 'node:test';
import type { Event } from '../src/types';
import { ArtistGenres } from '../src/server/genres';
import { sameGig } from '../src/server/merge';
import { ConcertStore } from '../src/server/store';
import {
  programmeDate,
  programmeTime,
  venueClock,
} from '../src/server/venue-dates';
import {
  billedArtists,
  officialName,
  readVenueFeed,
  VENUE_FEEDS,
  type ArtistLookup,
} from '../src/server/venue-feeds';
import { movedAway } from '../src/server/venue-listing';

const now = new Date('2026-12-25T12:00:00Z');
const known: Record<string, string[]> = {
  'mock anvil': ['Metal'],
  'fictional static': ['Punk'],
  'velvet crooner': [],
};
const lookup: ArtistLookup = async (name) => known[name.toLowerCase()] ?? null;

function read(id: string, ...pages: string[]) {
  const source = VENUE_FEEDS.find((entry) => entry.id === id);
  assert.ok(source, id);
  return readVenueFeed(
    source,
    pages.map((text, index) => ({ url: source.pages[index], text })),
    lookup,
    now
  );
}

const flight = (data: unknown) =>
  `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify(data))}])</script>`;

test('programme dates are read in all four languages and formats', () => {
  for (const [value, expected] of [
    ['/event/2027-01-18-mock-anvil', '2027-01-18'],
    ['/event/20270110-mock-anvil/', '2027-01-10'],
    ['202701082130', '2027-01-08'],
    ['2027/01/24 20:00:00', '2027-01-24'],
    ['Fr. 05.02.2027 | 20:00 UHR', '2027-02-05'],
    ['31/12/2026', '2026-12-31'],
    ['Mi. 30 . 12 . | Einlass 22:00', '2026-12-30'],
    ['24 Januar 2027', '2027-01-24'],
    ['16 jan 27', '2027-01-16'],
    ['zo 27 dec 2026', '2026-12-27'],
    ['Za.22.Mei', '2027-05-22'],
    ['sabato 30 Gennaio', '2027-01-30'],
    ['Sat 13 th February 2027 @ 6:30pm', '2027-02-13'],
    ['Friday, January 22 Doors open: 19:30', '2027-01-22'],
    ['December 31, 2026', '2026-12-31'],
    ['28th & 29th January 2027', '2027-01-28'],
    ['Mon 11th January · 7pm', '2027-01-11'],
  ])
    assert.equal(programmeDate(value, now), expected, value);
});

test('a yearless date is refused when its weekday or distance does not fit', () => {
  assert.equal(programmeDate('Mon 15 January', now), null);
  assert.equal(programmeDate('20 Dec', now), null);
  assert.equal(programmeDate('31 February 2027', now), null);
  assert.equal(programmeDate('Admission 12 euro', now), null);
});

test('programme times prefer the start over doors', () => {
  for (const [value, expected] of [
    ['Einlass: 18:30 Uhr Beginn: 20:00 Uhr', '20:00'],
    ['Beginn: 19:30 | Einlass: 18:45', '19:30'],
    ['Doors 19h / Show 20h', '20:00'],
    ['20:00 Apertura porte 21:00 Inizio Show', '21:00'],
    ['30.01.2027 - 22:00', '22:00'],
    ['Doors from 7.15', '19:15'],
    ['7:30pm', '19:30'],
    ['12:00 am', undefined],
    ['25:00', undefined],
  ] as const)
    assert.equal(programmeTime(value), expected, value);
  assert.deepEqual(venueClock('2027-06-01T22:30:00.000Z', 'Europe/Berlin'), {
    date: '2027-06-02',
    time: '00:30',
  });
});

test('support lines never turn "Special Guests" into a band', () => {
  assert.deepEqual(billedArtists('Mock Anvil', '+ Special Guests'), [
    'Mock Anvil',
  ]);
  assert.deepEqual(
    billedArtists('MOCK ANVIL + Support: FICTIONAL STATIC +PAPER SAINTS'),
    ['MOCK ANVIL', 'FICTIONAL STATIC', 'PAPER SAINTS']
  );
  assert.deepEqual(
    billedArtists('Bar Anniversary', '', ['Mock Anvil / Fictional Static']),
    ['Mock Anvil', 'Fictional Static']
  );
});

test('repeated programme blocks become gigs with headings, tags, and own links', async () => {
  const columbia = await read(
    'columbiahalle-berlin',
    `<h1>Januar 2027</h1>
     <div class="eventlist_event"><p class="event_datum_tag">24</p><h2>Mock Anvil</h2><h3>Tour | Support: Fictional Static</h3>
       <div class="zeit"><p>Einlass: 18:30 Uhr</p><p>Beginn: 20:00 Uhr</p></div><p class="calendar"><a href="veranstaltung/mock.html">Kalender</a></p></div>
     <h1>Februar 2027</h1>
     <div class="eventlist_event"><p class="event_datum_tag">3</p><h2>Velvet Crooner</h2></div>`
  );
  assert.equal(columbia.events.length, 1);
  assert.equal(columbia.events[0].datetime, '2027-01-24T20:00:00+01:00');
  assert.deepEqual(columbia.events[0].lineup, [
    'Mock Anvil',
    'Fictional Static',
  ]);
  assert.equal(
    columbia.events[0].url,
    'https://www.columbiahalle.berlin/veranstaltung/mock.html'
  );

  const wild = await read(
    'wild-at-heart-berlin',
    `<table><tr><td><span class="datum">Fr<br>08.01.</span></td><td><span class="band">" Paper Saints "</span>
     <span class="stil-country">(Punk-Rock - D)</span><span class="supportband">" Thus "</span></td></tr></table>`
  );
  assert.deepEqual(wild.events[0].lineup, ['Paper Saints', 'Thus']);
  assert.ok(wild.events[0].genres.includes('Punk'));
  assert.match(wild.events[0].url, /#2027-01-08-paper-saints$/);
});

test('hidden Webflow labels do not cancel a gig, visible ones do', async () => {
  const item = (hidden: string) =>
    `<div class="event-item"><a href="/event/mock"></a><h2 fs-cmsfilter-field="title">Mock Anvil</h2>
     <div class="event-details-overwrapper">Fr. 05 . 02 . | Beginn 20:00 <i fs-cmsfilter-field="category">Konzert</i></div>
     <div class="${hidden}">Cancelled</div></div>`;
  const [shown, kept] = await Promise.all([
    read('cassiopeia-berlin', item('sold-out')),
    read('cassiopeia-berlin', item('sold-out w-condition-invisible')),
  ]);
  assert.equal(shown.events[0].status, 'cancelled');
  assert.equal(kept.events[0].status, 'scheduled');
});

test('every night of a run keeps its own entry', async () => {
  const night = (day: string) =>
    `<article class="agendaV2-item"><a href="https://www.afaslive.nl/agenda/mock"></a><h4>Mock Anvil <time>20:00</time></h4><p class="date"><span class="d">${day}</span></p></article>`;
  const { events } = await read(
    'afas-live-amsterdam',
    night('vrijdag 5 februari 2027') + night('zaterdag 6 februari 2027')
  );
  assert.equal(new Set(events.map(({ id }) => id)).size, 2);
  assert.equal(events[0].title, 'Mock Anvil');
});

test('data inside venue pages is read without the page layout', async () => {
  const festsaal = (more: object) => ({
    title: 'Mock Anvil',
    url: '/de/programm/mock-anvil/',
    date: '2027-02-01',
    start: '20:00:00',
    ...more,
  });
  const berlin = await read(
    'festsaal-kreuzberg-berlin',
    JSON.stringify({
      items: [
        festsaal({ changed_start: '19:00:00' }),
        festsaal({ changed_text: 'Findet im Example Club statt!' }),
      ],
    })
  );
  assert.equal(berlin.events.length, 1);
  assert.equal(berlin.events[0].datetime, '2027-02-01T19:00:00+01:00');

  const dome = await read(
    'ziggo-dome-amsterdam',
    JSON.stringify({
      data: [
        {
          showDate: '2027-02-02 19:00:00',
          showState: 'SoldOut',
          performerName: 'Paper Saints',
          genres: '[{"name":"Rock"}]',
          supportActDescription: '<p><strong>Thus</strong></p><p>Text</p>',
        },
      ],
    })
  );
  assert.deepEqual(dome.events[0].lineup, ['Paper Saints', 'Thus']);
  assert.equal(dome.events[0].status, 'sold_out');

  const paradiso = await read(
    'paradiso-amsterdam',
    flight([
      {
        url: 'https://www.paradiso.nl/en/program/paper-saints/1',
        __typename: 'event_default_Entry',
        title: 'Paper Saints',
        startDateTime: '2027-03-12T18:30:00+00:00',
        location: [{ title: 'Example Hall' }],
        eventType: [{ title: 'Concert' }],
        contentCategory: [{ title: 'Punk / Noise' }],
      },
    ])
  );
  assert.equal(paradiso.events[0].datetime, '2027-03-12T19:30:00+01:00');
  assert.equal(paradiso.events[0].venue.name, 'Example Hall');

  const helling = await read(
    'de-helling-utrecht',
    `<script type="application/ld+json">{broken</script><script type="application/ld+json">${JSON.stringify(
      {
        '@type': 'Event',
        name: 'Mock Anvil',
        url: 'https://dehelling.nl/agenda/mock/',
        startDate: '2027-01-02 20:00:00',
      }
    )}</script>`
  );
  assert.equal(helling.events[0].datetime, '2027-01-02T20:00:00+01:00');

  const fabrique = await read(
    'fabrique-milan',
    '"Title":[0,"Mock Anvil"],"Permalink":[0,"mock"],"EventDate":[0,"2027-01-15"],"Status":[0,"SoldOut"]'.replaceAll(
      '"',
      '&quot;'
    )
  );
  assert.equal(fabrique.events[0].status, 'sold_out');
  assert.equal(
    fabrique.events[0].url,
    'https://fabriquemilano.it/it/eventi/mock/'
  );
});

test('London genre codes and one-line listings are understood', async () => {
  const koko = await read(
    'koko-london',
    `${flight({ genres: [{ id: 7, name: 'Punk' }] })}<div data-genre-ids="7"><a href="/events/mock"></a><div class="x__title">Paper Saints</div><div class="x__date">Sat 23 Jan</div></div>`
  );
  assert.deepEqual(koko.events[0].genres, ['Punk']);

  const moth = await read(
    'moth-club-london',
    '<p>Paper Saints at MOTH Club, Hackney, London, Mon 1 Feb 2027. Post-punk, electro. Doors 7:30pm.</p>'
  );
  assert.equal(moth.events[0].datetime, '2027-02-01T19:30:00+00:00');
});

test('the Italian metal calendar keeps the Milan area and names each hall', async () => {
  const row = (title: string, place: string) =>
    `<a href="https://www.truemetal.it/concerti/x"><span><span> 08 </span><span> gen 2027 </span></span><span><span>${title}</span><span>${place}</span></span></a>`;
  const { events, venues } = await read(
    'truemetal-milan',
    row(
      'Paper Saints + Thus @ Example Club, Milano',
      'Milano · Example Club - Milano'
    ) +
      row('Thus @ La Cripta Club', 'Cusano Milanino (MI) · La Cripta') +
      row('Thus @ Example, Roma', 'Roma · Example') +
      row('Thus al Parco di Milano', '')
  );
  assert.deepEqual(
    events.map(({ venue }) => [venue.name, venue.region]),
    [
      ['Example Club', 'Lombardy'],
      ['La Cripta', 'Cusano Milanino, Lombardy'],
    ]
  );
  assert.deepEqual(events[0].lineup, ['Paper Saints', 'Thus']);
  assert.equal(events[0].source.genre_basis, 'calendar');
  assert.deepEqual(venues, []);
});

test('one gig is recognised under the different names of its hall', async () => {
  const [event] = (
    await read(
      'metropol-berlin',
      '<li class="ev"><time datetime="2027-01-29T21:00:00+01:00"></time><a class="ev__link" href="/event/mock">Mock Anvil</a><span class="ev__cat">Konzert</span></li>'
    )
  ).events;
  const listed = (name: string): Event => ({
    ...event,
    id: 'source:other',
    url: 'https://example.com/mock',
    source: { ...event.source, id: 'metal-de-berlin' },
    venue: { ...event.venue, name },
  });
  assert.ok(sameGig(event, listed('Metropol Berlin')));
  assert.ok(sameGig(event, listed('Metropol (ex Example)')));
  assert.ok(!sameGig(event, listed('Example Hall')));
});

test('calendars use the name that a hall gives itself', () => {
  assert.equal(
    officialName('Tivoli Vredenburg', 'Utrecht'),
    'TivoliVredenburg'
  );
  assert.equal(officialName('Metropol (ex Example)', 'Berlin'), 'Metropol');
  assert.equal(officialName('Metropol', 'London'), 'Metropol');
  assert.equal(officialName('Example Cellar', 'Berlin'), 'Example Cellar');
});

test('a show that moved to another hall leaves the old one', () => {
  for (const [notice, venue, moved] of [
    ['Verlegt / Relocated 23 Feb', 'Example Theater', true],
    ['Neuer Ort: Mock Hall statt Example Club.', 'Example Club', true],
    ['Neuer Ort: Mock Hall statt Example Club.', 'Mock Hall', false],
    ['vom Mock Hall ins Example verlegt!', 'Mock Hall', true],
    ['vom Mock Hall ins Example verlegt!', 'Example⁴⁴', false],
    ['In den Example verlegt, Tickets gelten', 'Example Club', false],
    ['HOCHVERLEGT INS EXAMPLE THEATER. Tickets gelten', 'Mock Hall', true],
    ['HOCHVERLEGT INS EXAMPLE THEATER. Tickets gelten', 'Example', false],
    ['Hochverlegt in größere Räume', 'Mock Hall', false],
    ['Vom 3. März auf den 9. Mai verlegt', 'Example Club', false],
  ] as const)
    assert.equal(movedAway(notice, venue), moved, `${notice} @ ${venue}`);
});

test('a specialist club keeps acts that nobody has tagged', async () => {
  const gig = (title: string) =>
    `<li class="col-span-1"><p class="nci-event-name">${title}</p><dd>30 Jan 2027 @ 18:00</dd></li>`;
  const { events } = await read(
    'new-cross-inn-london',
    gig('Paper Saints') + gig('Velvet Crooner') + gig('January Quiz')
  );
  assert.deepEqual(
    events.map(({ title, source }) => [title, source.genre_basis]),
    [['Paper Saints', 'house']]
  );
});

test('one source listing a gig twice yields one gig, a matinee stays', async () => {
  const [first] = (
    await read(
      'biko-milan',
      '<table><tr><td class="titolo-1">20 gennaio 2027</td></tr><tr><td class="titolo-5">Mock Anvil</td></tr></table>'
    )
  ).events;
  const show = {
    ...first,
    id: 'source:a',
    date_only: false,
    datetime: '2027-01-20T20:00:00+01:00',
  };
  const again = { ...show, id: 'source:b', url: `${show.url}-2` };
  assert.ok(sameGig(show, again));
  assert.ok(
    !sameGig(show, { ...again, datetime: '2027-01-20T18:00:00+01:00' })
  );
  const listed = (name: string): Event => ({
    ...show,
    lineup: [],
    venue: { ...show.venue, city: 'Utrecht', name },
    source: { ...show.source, id: 'metalagenda-utrecht' },
  });
  assert.ok(sameGig(listed('Tivoli Vredenburg'), listed('de Helling')));
});

test('genres stated for a band in one city identify it in the next', async () => {
  const store = new ConcertStore(':memory:');
  try {
    const artists = new ArtistGenres(
      store,
      async () => Response.json({ artists: [] }),
      0
    );
    assert.equal(await artists.lookup('Paper Saints'), null);
    const { events } = await read(
      'patronaat-haarlem',
      `<div class="event-program"><h3><a href="/event/x">Paper Saints</a></h3><div class="event-program__date">vr 5 feb 2027</div><a class="event__tags-item--genre">punk</a></div>`
    );
    artists.learn(events);
    assert.deepEqual(await artists.lookup('Paper Saints'), ['Punk']);
  } finally {
    store.close();
  }
});
