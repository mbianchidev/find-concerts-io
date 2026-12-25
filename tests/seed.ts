import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { ConcertStore } from '../src/server/store';
import { concert } from './fixtures';
import { venueKey } from '../src/lib/concerts';

const { values } = parseArgs({
  options: { browser: { type: 'string', default: 'chromium' } },
});
const browser = z.enum(['chromium', 'webkit']).parse(values.browser);
const store = new ConcertStore(
  resolve(browser === 'webkit' ? '.data/e2e-webkit.sqlite' : '.data/e2e.sqlite')
);
try {
  store.db.exec(
    'DELETE FROM users; DELETE FROM events; DELETE FROM venues; DELETE FROM jobs; DELETE FROM rate_limits; DELETE FROM metrics; DELETE FROM cache;'
  );
  const future = (offset: number) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + offset);
    return `${date.toISOString().slice(0, 10)}T19:00:00+00:00`;
  };
  const source = {
    ...concert().source,
    fetched_at: new Date().toISOString(),
  };
  const listings = [
    concert({
      id: 'source:synthetic-today',
      title: 'Synthetic Tonight',
      lineup: ['Synthetic Tonight'],
      genres: ['Metal'],
      datetime: future(0),
    }),
    concert({
      id: 'source:synthetic-past',
      title: 'Synthetic Archive Show',
      lineup: ['Synthetic Archive Band'],
      genres: ['Metal'],
      datetime: future(-5),
    }),
    concert({
      id: 'source:synthetic-metal',
      title: 'Synthetic Voltage',
      lineup: ['Synthetic Voltage', 'Mock Support'],
      genres: ['Metal'],
      datetime: future(30),
      venue: { ...concert().venue, latitude: '12.5', longitude: '-45.5' },
    }),
    concert({
      id: 'source:synthetic-punk',
      title: 'Synthetic Paper Signals',
      lineup: ['Synthetic Paper Signals'],
      genres: ['Punk'],
      datetime: future(35),
    }),
    concert({
      id: 'source:synthetic-rock',
      title: 'Synthetic Stereo Test',
      lineup: ['Synthetic Stereo Test'],
      genres: ['Rock'],
      datetime: future(40),
      venue: {
        name: 'Another Fictional Hall',
        city: 'Other Example City',
        region: '',
        country: 'Test Country',
        latitude: '',
        longitude: '',
      },
    }),
    concert({
      id: 'source:synthetic-similar',
      title: 'Synthetic Voltage / Second Night',
      lineup: ['Synthetic Voltage'],
      genres: ['Metal'],
      datetime: future(60),
    }),
  ];
  store.upsertPublic(
    listings.map((event) => ({
      ...event,
      source,
      url: `https://example.com/${event.id.split(':')[1]}`,
    }))
  );
  const quiet = {
    ...concert().venue,
    name: 'Quiet Fictional Hall',
    city: 'Quiet Example City',
  };
  store.upsertVenues([
    {
      ...quiet,
      id: venueKey(quiet),
      event_count: 0,
      genres: ['Metal'],
      source_url: 'https://calendar.example.test/quiet',
    },
  ]);
  console.log('Dedicated synthetic browser-test database ready.');
} finally {
  store.close();
}
