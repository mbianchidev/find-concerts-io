import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ArtistGenres,
  classifyGenres,
  genresFromArtists,
} from '../src/server/genres';
import { ConcertStore } from '../src/server/store';

const tags = (...entries: [string, number][]) =>
  entries.map(([name, count]) => ({ name, count }));

test('similar words from other scenes are not treated as rock or metal', () => {
  assert.deepEqual(classifyGenres('pop rock'), []);
  assert.deepEqual(classifyGenres('hardcore techno, happy hardcore'), []);
  assert.deepEqual(classifyGenres('alternative rock'), ['Rock']);
  assert.deepEqual(classifyGenres('sludge'), ['Metal']);
});

test('artist genres follow the community votes on the matching artist', () => {
  assert.deepEqual(
    genresFromArtists('MØCK ANVIL', [
      {
        name: 'Mock Anvil',
        tags: tags(['doom metal', 8], ['hard rock', 1], ['swedish', 9]),
      },
      { name: 'Mock Anvil Tribute', tags: tags(['pop', 20]) },
    ]),
    ['Metal']
  );
  assert.deepEqual(
    genresFromArtists('Fictional Crooner', [
      { name: 'Fictional Crooner', tags: tags(['pop', 9], ['rock', 1]) },
    ]),
    []
  );
});

test('ambiguous and unknown names are never guessed', () => {
  assert.equal(genresFromArtists('Nobody Yet', []), null);
  assert.equal(
    genresFromArtists('Echo', [
      { name: 'Echo', tags: tags(['punk', 3]) },
      { name: 'Echo', tags: tags(['jazz', 2]) },
    ]),
    null
  );
  assert.equal(
    genresFromArtists('Echo', [
      { name: 'Echo', disambiguation: 'punk band' },
      { name: 'Echo', disambiguation: 'house producer' },
    ]),
    null
  );
  assert.deepEqual(
    genresFromArtists('Solo Static', [
      { name: 'Solo Static', disambiguation: 'Italian punk band' },
    ]),
    ['Punk']
  );
});

test('artist lookups retry load shedding, cache results, and report outages', async () => {
  const store = new ConcertStore(':memory:');
  let calls = 0;
  const flaky: typeof fetch = async (_, options) => {
    calls++;
    assert.match(
      new Headers(options?.headers).get('user-agent') || '',
      /FindConcertsIO/
    );
    if (calls === 2) throw new TypeError('fetch failed');
    return calls === 1
      ? new Response('busy', { status: 503 })
      : Response.json({
          artists: [{ name: 'Mock Anvil', tags: tags(['thrash metal', 4]) }],
        });
  };
  try {
    const genres = new ArtistGenres(store, flaky, 0);
    assert.deepEqual(await genres.lookup('Mock Anvil'), ['Metal']);
    assert.deepEqual(await genres.lookup('mock  anvil'), ['Metal']);
    assert.equal(calls, 3);

    let failures = 0;
    const offline = new ArtistGenres(
      store,
      async () => {
        failures++;
        return new Response('no', { status: 500 });
      },
      0
    );
    for (const name of ['One', 'Two', 'Three', 'Four'])
      assert.equal(await offline.lookup(name), undefined);
    assert.equal(failures, 3);
    offline.warnings.clear();
    assert.equal(await offline.lookup('Five'), undefined);
    assert.equal(offline.warnings.size, 1);
  } finally {
    store.close();
  }
});

test('several acts share a request unless the result page is cut off', async () => {
  const store = new ConcertStore(':memory:');
  const asked: number[] = [];
  const fetcher: typeof fetch = async (input) => {
    const query = new URL(String(input)).searchParams.get('query') || '';
    const names = [...query.matchAll(/artist:"([^"]+)"/g)].map(
      ([, name]) => name
    );
    asked.push(names.length);
    return Response.json({
      count: names.length > 2 ? 500 : names.length,
      artists: names.map((name) => ({ name, tags: tags(['punk', 3]) })),
    });
  };
  try {
    const genres = new ArtistGenres(store, fetcher, 0);
    await genres.prepare(['Mock Anvil', 'Paper Saints', 'Solo', 'mock anvil']);
    assert.deepEqual(asked, [2]);
    assert.deepEqual(await genres.lookup('Paper Saints'), ['Punk']);
    assert.deepEqual(asked, [2]);
    await genres.prepare(['Tin Choir', 'Glass Riot', 'Mild Panic', 'Dry Ink']);
    assert.deepEqual(asked, [2, 4, 2, 2]);

    const spent = new ArtistGenres(store, fetcher, 0, 0);
    await spent.prepare(['Late Arrival', 'Later Still']);
    assert.equal(await spent.lookup('Late Arrival'), undefined);
    assert.equal(asked.length, 4);
    assert.equal(spent.warnings.size, 1);
  } finally {
    store.close();
  }
});
