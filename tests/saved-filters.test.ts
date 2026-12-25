import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyChoice,
  filterChoice,
  isEmptyChoice,
  sameChoice,
  savedFiltersSchema,
  suggestName,
  withFilter,
} from '../src/lib/saved-filters';
import { weekendRange } from '../src/lib/utils';

const weekend = weekendRange();

test('default and empty filters are nothing to save', () => {
  assert.ok(isEmptyChoice(filterChoice({})));
  assert.ok(
    isEmptyChoice(
      filterChoice({ city: '', period: 'upcoming', sort: 'date_asc' })
    )
  );
  assert.ok(!isEmptyChoice(filterChoice({ period: 'past' })));
});

test('a saved weekend moves along instead of keeping old dates', () => {
  const choice = filterChoice({
    city: 'Example City',
    date_from: weekend.from,
    date_to: weekend.to,
    period: 'all',
  });
  assert.deepEqual(choice, {
    filters: { city: 'Example City' },
    weekend: true,
  });
  assert.deepEqual(applyChoice(choice), {
    city: 'Example City',
    date_from: weekend.from,
    date_to: weekend.to,
    period: 'all',
  });
});

test('a stored filter still matches the same choice after reading it back', () => {
  const choice = filterChoice({
    genre: 'Metal,Hardcore punk',
    period: 'upcoming',
    city: 'Example City',
  });
  const [stored] = savedFiltersSchema.parse(
    JSON.parse(JSON.stringify([{ name: 'Loud', ...choice }]))
  );
  assert.ok(sameChoice(stored, choice));
  assert.ok(!sameChoice(stored, filterChoice({ city: 'Example City' })));
});

test('suggested names say what is filtered', () => {
  const name = (filters: Parameters<typeof filterChoice>[0]) =>
    suggestName(filterChoice(filters));
  assert.equal(
    name({ city: 'Example City', genre: 'Metal,Hardcore punk' }),
    'Example City, Metal + Hardcore punk'
  );
  assert.equal(
    name({ date_from: '2099-02-05', date_to: '2099-02-07', period: 'all' }),
    '5 Feb to 7 Feb'
  );
  assert.equal(name({ period: 'past' }), 'past gigs');
  assert.equal(name({ artist: 'x'.repeat(100) }).length, 60);
});

test('saving under a used name replaces that filter', () => {
  const loud = { name: 'Loud', ...filterChoice({ genre: 'Metal' }) };
  const punk = { name: ' loud', ...filterChoice({ genre: 'Punk' }) };
  const other = { name: 'Other', ...filterChoice({ genre: 'Rock' }) };
  assert.deepEqual(withFilter([loud, other], punk), [punk, other]);
  assert.deepEqual(withFilter([loud], other), [loud, other]);
});
