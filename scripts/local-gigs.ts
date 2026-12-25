import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { loadEnvConfig } from '@next/env';

const PATH = resolve('data/local-gigs.json');

async function main() {
  loadEnvConfig(process.cwd());
  const action = process.argv[2];
  if (action !== 'export' && action !== 'import')
    throw new Error('Use `local-gigs.ts export` or `local-gigs.ts import`.');
  if (action === 'import' && !existsSync(PATH)) {
    console.log('There are no locally collected gigs to add.');
    return;
  }
  const { getStore } = await import('../src/server/store');
  const { exportGigs, importGigs } = await import('../src/server/local-gigs');
  const store = getStore();
  try {
    if (action === 'export') {
      const { count, text } = exportGigs(store);
      if (!count)
        throw new Error(
          'No upcoming gigs are stored, so the file was not changed. Run `npm run scrape` first.'
        );
      await mkdir(dirname(PATH), { recursive: true });
      await writeFile(PATH, text);
      console.log(`Wrote ${count} upcoming gigs to ${PATH}.`);
    } else {
      const result = importGigs(store, await readFile(PATH, 'utf8'));
      console.log(
        `Read ${result.read} locally collected gigs: ${result.used} newer than the stored ones, ${result.added} of them not known yet.`
      );
    }
  } finally {
    store.close();
  }
}

void main().catch((error: unknown) => {
  console.error('Locally collected gigs could not be processed:', error);
  process.exitCode = 1;
});
