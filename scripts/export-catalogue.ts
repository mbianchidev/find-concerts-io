import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadEnvConfig } from '@next/env';

async function main() {
  loadEnvConfig(process.cwd());
  const { getStore } = await import('../src/server/store');
  const { sourceStatuses } = await import('../src/server/scraper');
  const { bundleImages } = await import('../src/server/static-images');
  const { CATALOGUE_PATH, publicCatalogue, upcomingCount } =
    await import('../src/server/static-catalogue');
  const store = getStore();
  try {
    const catalogue = publicCatalogue(
      store.events(null, true),
      store.venues([]),
      sourceStatuses(store)
    );
    const upcoming = upcomingCount(catalogue);
    if (!upcoming)
      throw new Error(
        'No upcoming gigs are stored, so nothing was exported. Run `npm run scrape` and check /sources.'
      );
    const { events, failed } = await bundleImages(catalogue.events, {
      cacheDir: resolve('.data/images'),
      outputDir: resolve('public/images/gigs'),
      publicPath: `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/images/gigs`,
    });
    await writeFile(CATALOGUE_PATH, JSON.stringify({ ...catalogue, events }));
    console.log(
      `Exported ${upcoming} upcoming gigs (${events.length} in total, ${failed} pictures left out).`
    );
  } finally {
    store.close();
  }
}

void main().catch((error: unknown) => {
  console.error('Catalogue export failed:', error);
  process.exitCode = 1;
});
