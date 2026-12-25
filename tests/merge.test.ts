import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeGig, sameGig } from '../src/server/merge';
import { ConcertStore } from '../src/server/store';
import type { Event } from '../src/types';
import { concert } from './fixtures';

const base = concert();
const venue = { ...base.venue, name: 'Mock Hall', city: 'Berlin' };

function listing(source: string, changes: Partial<Event> = {}): Event {
  return concert({
    id: `source:${source}`,
    title: 'Mock Anvil',
    datetime: '2099-03-04',
    date_only: true,
    venue,
    lineup: ['Mock Anvil'],
    genres: ['Metal'],
    url: `https://example.com/${source}`,
    image_url: undefined,
    image_kind: undefined,
    source: { ...base.source, id: source, name: source },
    ...changes,
  });
}

const calendar = listing('metal-de-berlin', {
  lineup: ['MOCK ANVIL', 'Paper Saints'],
});
const programme = listing('mock-hall-berlin', {
  datetime: '2099-03-04T20:00:00+01:00',
  date_only: false,
  genres: ['Rock'],
  status: 'sold_out',
});

test('a festival billed in another order is one gig, a single shared support act is not', () => {
  const festival = (source: string, lineup: string[]) =>
    listing(source, { title: 'Mock Fest', lineup });
  const programme = festival('mock-hall-berlin', [
    'Mock Fest',
    'A One',
    'B Two',
  ]);
  assert.equal(
    sameGig(festival('metal-de-berlin', ['B Two', 'A One']), programme),
    true
  );
  assert.equal(
    sameGig(festival('metal-de-berlin', ['Other Act', 'A One']), programme),
    false
  );
});

test('only the same date, room, and headliner count as one gig', () => {
  assert.equal(sameGig(calendar, programme), true);
  assert.equal(
    sameGig(calendar, { ...programme, datetime: '2099-03-05T20:00:00+01:00' }),
    false
  );
  assert.equal(
    sameGig(calendar, { ...programme, lineup: ['Fictional Static'] }),
    false
  );
  assert.equal(
    sameGig(calendar, { ...programme, venue: { ...venue, city: 'London' } }),
    false
  );
  assert.equal(
    sameGig(programme, {
      ...programme,
      source: { ...programme.source, id: 'ticketmaster' },
      datetime: '2099-03-04T14:00:00+01:00',
    }),
    false
  );
});

test('the venue programme leads and the calendar only fills gaps', () => {
  for (const merged of [
    mergeGig(calendar, programme),
    mergeGig(programme, calendar),
  ]) {
    assert.equal(merged.datetime, programme.datetime);
    assert.equal(merged.status, 'sold_out');
    assert.equal(merged.url, programme.url);
    assert.deepEqual(merged.lineup, ['Mock Anvil', 'Paper Saints']);
    assert.deepEqual(merged.genres.toSorted(), ['Metal', 'Rock']);
  }
  assert.equal(mergeGig(calendar, programme).id, calendar.id);
});

test('repeated collections keep one saved row per gig in any source order', () => {
  const store = new ConcertStore(':memory:');
  try {
    assert.equal(store.upsertPublic([calendar]), 1);
    assert.equal(store.upsertPublic([programme]), 0);
    for (const order of [
      [programme, calendar],
      [calendar, programme],
    ])
      store.upsertPublic(order);
    const moved = { ...programme, datetime: '2099-03-09T20:00:00+01:00' };
    store.upsertPublic([moved]);
    const events = store.events(null, true);
    assert.equal(events.length, 1);
    assert.equal(events[0].id, calendar.id);
    assert.equal(events[0].datetime, moved.datetime);
    assert.equal(events[0].source.id, 'mock-hall-berlin');
  } finally {
    store.close();
  }
});
