import assert from 'node:assert/strict';
import test from 'node:test';
import { exportGigs, importGigs } from '../src/server/local-gigs';
import { ConcertStore } from '../src/server/store';
import { concert } from './fixtures';

const seen = (fetched_at: string) => ({ ...concert().source, fetched_at });
const gig = (id: string, overrides = {}) =>
  concert({
    id: `source:${id}`,
    title: `Mock ${id}`,
    lineup: [`Mock ${id}`],
    url: `https://example.com/${id}`,
    datetime: '2099-04-03T19:00:00+02:00',
    source: seen('2099-01-02T00:00:00Z'),
    ...overrides,
  });

function between(run: (local: ConcertStore, remote: ConcertStore) => void) {
  const [local, remote] = [
    new ConcertStore(':memory:'),
    new ConcertStore(':memory:'),
  ];
  try {
    run(local, remote);
  } finally {
    local.close();
    remote.close();
  }
}

test('gigs collected on one computer reach the other, one per line', () =>
  between((local, remote) => {
    local.upsertPublic([gig('one'), gig('two')]);
    const { count, text } = exportGigs(local);
    assert.equal(count, 2);
    assert.equal(text.trimEnd().split('\n').length, 4);
    assert.deepEqual(importGigs(remote, text), { read: 2, used: 2, added: 2 });
    assert.deepEqual(importGigs(remote, text), { read: 2, used: 0, added: 0 });
    assert.equal(remote.events(null).length, 2);
  }));

test('a gig seen more recently keeps its own details', () =>
  between((local, remote) => {
    local.upsertPublic([gig('one'), gig('two', { status: 'sold_out' })]);
    remote.upsertPublic([
      gig('one', {
        status: 'cancelled',
        source: seen('2099-01-03T00:00:00Z'),
      }),
      gig('two', { source: seen('2099-01-01T00:00:00Z') }),
    ]);
    assert.equal(importGigs(remote, exportGigs(local).text).used, 1);
    assert.equal(remote.event('source:one')?.status, 'cancelled');
    assert.equal(remote.event('source:two')?.status, 'sold_out');
  }));

test('past gigs are left out and a damaged file changes nothing', () =>
  between((_, remote) => {
    const past = gig('old', { datetime: '2020-01-01' });
    assert.equal(importGigs(remote, JSON.stringify([past])).used, 0);
    assert.throws(() => importGigs(remote, JSON.stringify([{ id: 'x' }])));
    assert.throws(() => importGigs(remote, '['));
    assert.equal(remote.events(null, true).length, 0);
  }));
