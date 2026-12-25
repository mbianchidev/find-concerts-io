import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeUpdate,
  formatConcerts,
  listConcerts,
} from '../src/server/concert-list';
import { publicCatalogue } from '../src/server/static-catalogue';
import { concert } from './fixtures';

const DAY = 86400000;
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const source = {
  ...concert().source,
  fetched_at: new Date().toISOString(),
};
const concerts = listConcerts(
  publicCatalogue(
    [
      concert({ id: 'source:later', datetime: inDays(30), source }),
      concert({ id: 'source:sooner', datetime: inDays(10), source }),
      concert({ id: 'source:past', datetime: inDays(-10), source }),
      concert({
        id: 'private:1',
        datetime: inDays(10),
        is_private: true,
        source,
      }),
    ],
    [],
    []
  )
);

test('the concert list holds public upcoming gigs in date order', () => {
  assert.deepEqual(
    concerts.map((listed) => listed.id),
    ['source:sooner', 'source:later']
  );
});

test('the concert list is valid JSON with one gig per line', () => {
  const text = formatConcerts(concerts);
  assert.deepEqual(JSON.parse(text), concerts);
  assert.equal(text.trimEnd().split('\n').length, concerts.length + 2);
  assert.deepEqual(JSON.parse(formatConcerts([])), []);
});

test('the pull request title counts new gigs and never quotes them', () => {
  assert.equal(describeUpdate([], concerts).title, 'Add 2 new concerts');
  assert.equal(
    describeUpdate([concerts[0]], concerts).title,
    'Add 1 new concert'
  );
  assert.equal(
    describeUpdate(concerts, concerts).title,
    'Update the concert list'
  );
});
