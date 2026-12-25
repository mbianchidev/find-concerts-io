import assert from 'node:assert/strict';
import test from 'node:test';
import { eventById, eventsById } from '../src/lib/catalogue';
import { withoutDuplicates } from '../src/server/duplicates';
import { ConcertStore } from '../src/server/store';
import type { Event } from '../src/types';
import { concert } from './fixtures';

const base = concert();

function listing(
  source: string,
  hall: string,
  title: string,
  changes: Partial<Event> & { fetched?: string } = {}
): Event {
  const { fetched = '2099-01-01T10:00:00.000Z', ...rest } = changes;
  return concert({
    id: `source:${source}:${title}`,
    title,
    datetime: '2099-03-04',
    date_only: true,
    venue: { ...base.venue, name: hall, city: 'Berlin' },
    lineup: [title],
    url: `https://example.com/${source}/${encodeURIComponent(title)}`,
    source: { ...base.source, id: source, name: source, fetched_at: fetched },
    ...rest,
  });
}

const titles = (...events: Event[]) =>
  withoutDuplicates(events).map(({ title }) => title);

test('one hall and day: longer billings, slips, and title-only names are one gig', () => {
  const own = (title: string) => listing('mock-hall', 'Mock Hall', title);
  const calendar = (title: string, lineup = [title]) =>
    listing('metal-de-berlin', 'Mock Hall Berlin', title, { lineup });
  for (const [first, second] of [
    [own('Mock Anvil and The Saints'), calendar('Mock Anvil')],
    [own('MOCK ANVILL'), calendar('Mock Anvil')],
    [own('Mock Anvil'), calendar('Mock Anvil - Four loud bands', [])],
    [own('Mock Hall presents: Mock Anvil (UK)'), calendar('Mock Anvil')],
  ])
    assert.deepEqual(titles(first, second), [first.title]);
  assert.equal(titles(own('Mock Anvil'), calendar('Paper Saints')).length, 2);
  assert.equal(titles(own('Mock'), calendar('Mock Anvil')).length, 2);
});

test('a show listed by two halls appears once, under the fresher or fuller listing', () => {
  const old = listing('hall-a', 'Hall A', 'Mock Anvil', {
    lineup: ['Mock Anvil', 'B', 'C'],
  });
  const current = listing('hall-b', 'Hall B', 'MOCK ANVIL', {
    fetched: '2099-01-02T10:00:00.000Z',
  });
  const [moved, ...none] = withoutDuplicates([old, current]);
  assert.equal(none.length, 0);
  assert.equal(moved.venue.name, 'Hall B');
  assert.deepEqual(moved.other_ids, [old.id]);

  const [fuller] = withoutDuplicates([
    {
      ...current,
      source: { ...current.source, fetched_at: old.source.fetched_at },
    },
    old,
  ]);
  assert.equal(fuller.venue.name, 'Hall A');

  const [own] = withoutDuplicates([
    listing('metal-de-berlin', 'Hall C', 'Mock Anvil', {
      fetched: '2099-01-03T10:00:00.000Z',
    }),
    old,
  ]);
  assert.equal(own.venue.name, 'Hall A');
});

test('different concerts are never merged', () => {
  const evening = { date_only: false, datetime: '2099-03-04T20:00:00+01:00' };
  const show = listing('hall-a', 'Hall A', 'Mock Anvil', evening);
  const other = (changes: Partial<Event>) =>
    titles(show, {
      ...listing('hall-b', 'Hall B', 'Mock Anvil', evening),
      ...changes,
    }).length;
  assert.equal(other({}), 1);
  assert.equal(other({ datetime: '2099-03-05T20:00:00+01:00' }), 2);
  assert.equal(other({ datetime: '2099-03-04T13:00:00+01:00' }), 2);
  assert.equal(other({ status: 'cancelled' }), 2);
  assert.equal(
    other({ venue: { ...show.venue, name: 'Hall B', city: 'London' } }),
    2
  );
  assert.equal(other({ title: 'Mock Anvils', lineup: ['Mock Anvils'] }), 2);
  assert.equal(
    titles(
      listing('hall-a', 'Hall A', 'Punk Party'),
      listing('hall-b', 'Hall B', 'Punk Party')
    ).length,
    2
  );
});

test('a matinee stays, and a calendar entry joins only one of the two shows', () => {
  const at = (hour: number) =>
    listing('hall-a', 'Hall A', 'Mock Anvil', {
      id: `source:${hour}`,
      url: `https://example.com/${hour}`,
      date_only: false,
      datetime: `2099-03-04T${hour}:00:00+01:00`,
    });
  const calendar = listing('metal-de-berlin', 'Hall A', 'Mock Anvil');
  assert.equal(withoutDuplicates([at(17), calendar, at(21)]).length, 2);
});

test('merging keeps the band list clean and does not depend on the order', () => {
  const own = listing(
    'hall-a',
    'Hall A',
    'Mock Anvil, Saint Paper & Tin Choir'
  );
  const calendar = listing('metal-de-berlin', 'Hall A', own.title, {
    lineup: ['mock anvil', 'saint paper', '-', 'Late Guest'],
  });
  const merged = withoutDuplicates([own, calendar]);
  assert.deepEqual(merged[0].lineup, [own.title, 'Late Guest']);
  assert.deepEqual(withoutDuplicates([calendar, own]), merged);
});

test('every listing stays stored, and saved ids still find the concert', () => {
  const store = new ConcertStore(':memory:');
  try {
    const first = listing('hall-a', 'Hall A', 'Mock Anvil', {
      lineup: ['Mock Anvil', 'B Two'],
    });
    const second = listing('hall-b', 'Hall B', 'Mock Anvil');
    store.upsertPublic([first, second]);
    const shown = store.events(null, true);
    assert.equal(shown.length, 1);
    assert.equal(store.listings(null).length, 2);
    assert.equal(eventById(shown, second.id)?.id, first.id);
    assert.deepEqual(
      eventsById(shown, second.id).map(({ id, venue }) => [id, venue.name]),
      [[second.id, 'Hall A']]
    );
    assert.equal(eventsById(shown, `${first.id},${second.id}`).length, 1);
  } finally {
    store.close();
  }
});
