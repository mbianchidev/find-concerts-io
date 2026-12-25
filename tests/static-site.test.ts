import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import imageSources from '../src/lib/image-sources.json';
import { answerStatically } from '../src/lib/static-api';
import { weekendRange } from '../src/lib/utils';
import { publicCatalogue } from '../src/server/static-catalogue';
import { bundleImages } from '../src/server/static-images';
import type { CitySummary, Event, PageResult } from '../src/types';
import { concert } from './fixtures';

const now = new Date('2027-03-10T12:00:00Z');
const [imageHost] = imageSources.imageHosts;
const seen = (daysAgo: number) => ({
  ...concert().source,
  fetched_at: new Date(now.getTime() - daysAgo * 86400000).toISOString(),
});
const berlin = { ...concert().venue, name: 'Mock Cellar', city: 'Berlin' };

const catalogue = publicCatalogue(
  [
    concert({ id: 'source:metal', genres: ['Metal'], source: seen(1) }),
    concert({
      id: 'source:berlin',
      title: 'Fictional Riffs',
      lineup: ['Fictional Riffs'],
      genres: ['Rock'],
      venue: berlin,
      datetime: '2027-03-20',
      popularity: 9,
      source: seen(1),
    }),
    concert({
      id: 'source:unseen',
      datetime: '2027-05-01',
      source: seen(90),
    }),
    concert({
      id: 'source:recent-past',
      datetime: '2027-02-01',
      source: seen(37),
    }),
    concert({
      id: 'source:old-past',
      datetime: '2026-06-01',
      source: seen(280),
    }),
    concert({ id: 'private:1', is_private: true, source: seen(0) }),
  ],
  [],
  [],
  now
);
const ask = (path: string) => answerStatically(catalogue, path);

test('the public catalogue keeps every listed gig but private and long past ones', () => {
  assert.deepEqual(
    catalogue.events.map((event) => event.id),
    ['source:metal', 'source:berlin', 'source:unseen', 'source:recent-past']
  );
  assert.ok(catalogue.events.every((event) => event.popularity === 0));
});

test('the static site answers listing, city, and directory requests', () => {
  const listing = (query: string) =>
    (ask(`/events/?today=2027-03-10&${query}`) as PageResult<Event>).data.map(
      (event) => event.id
    );
  assert.deepEqual(listing(''), [
    'source:berlin',
    'source:metal',
    'source:unseen',
  ]);
  assert.deepEqual(listing('city=Berlin'), ['source:berlin']);
  assert.deepEqual(listing('genre=Metal'), ['source:metal']);
  assert.deepEqual(listing('genre=Metal,Rock'), [
    'source:berlin',
    'source:metal',
  ]);
  assert.deepEqual(listing('period=past'), ['source:recent-past']);
  assert.deepEqual(listing('ids=source%3Aberlin'), ['source:berlin']);
  const cities = (
    ask('/cities/tracked/?today=2027-03-10') as { data: CitySummary[] }
  ).data;
  assert.deepEqual(
    cities.map((entry) => entry.city),
    ['Berlin', 'Amsterdam', 'London', 'Milan']
  );
  assert.equal(cities[0].event_count, 1);
  assert.equal(cities[0].next?.title, 'Fictional Riffs');
  assert.equal(cities[1].event_count, 0);
  const venues = ask('/venues/?today=2027-03-10&period=all') as PageResult<{
    name: string;
  }>;
  assert.deepEqual(venues.data.map((venue) => venue.name).sort(), [
    'Fictional Room',
    'Mock Cellar',
  ]);
});

test('hosted-only features are explicit errors on the static site', () => {
  for (const path of ['/me/saved/', '/events/unknown/similar', '/missing'])
    assert.throws(() => ask(path), { code: 'NOT_AVAILABLE', status: 404 });
});

test('listing pictures are copied once and broken ones are left out', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gig-images-'));
  try {
    const picture = await sharp({
      create: { width: 1000, height: 500, channels: 3, background: '#123456' },
    })
      .jpeg()
      .toBuffer();
    const requests: string[] = [];
    const fetcher: typeof fetch = async (input) => {
      requests.push(String(input));
      return String(input).includes('broken')
        ? new Response('gone', { status: 404 })
        : new Response(new Uint8Array(picture));
    };
    const events = ['good', 'good', 'broken'].map((name, index) =>
      concert({
        id: `source:${index}`,
        image_url: `https://${imageHost}/${name}.jpg`,
        image_kind: 'event',
      })
    );
    const options = {
      cacheDir: join(root, 'cache'),
      outputDir: join(root, 'out'),
      publicPath: '/images/gigs',
      fetcher,
    };
    const first = await bundleImages(events, options);
    assert.equal(first.failed, 1);
    assert.match(
      first.events[0].image_url!,
      /^\/images\/gigs\/[0-9a-f]{24}\.webp$/
    );
    assert.equal(first.events[1].image_url, first.events[0].image_url);
    assert.equal(first.events[2].image_url, undefined);
    assert.equal(first.events[2].image_kind, undefined);
    const [file] = await readdir(options.outputDir);
    assert.equal(
      (await sharp(join(options.outputDir, file)).metadata()).width,
      720
    );
    requests.length = 0;
    await bundleImages(events, options);
    assert.deepEqual(requests, [`https://${imageHost}/broken.jpg`]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('this weekend runs from Friday, or from today once it has started', () => {
  const range = (day: number) => weekendRange(new Date(2027, 2, day, 12));
  assert.deepEqual(range(10), { from: '2027-03-12', to: '2027-03-14' });
  assert.deepEqual(range(13), { from: '2027-03-13', to: '2027-03-14' });
  assert.deepEqual(range(14), { from: '2027-03-14', to: '2027-03-14' });
});
