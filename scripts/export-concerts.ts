import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  describeUpdate,
  formatConcerts,
  listConcerts,
  type ListedConcert,
} from '../src/server/concert-list';
import { builtCatalogue } from '../src/server/static-catalogue';

const LIST_PATH = resolve('data/concerts.json');

async function previousConcerts(): Promise<ListedConcert[]> {
  try {
    return JSON.parse(await readFile(LIST_PATH, 'utf8')) as ListedConcert[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function main() {
  const concerts = listConcerts(builtCatalogue());
  const { added, title } = describeUpdate(await previousConcerts(), concerts);
  await mkdir(dirname(LIST_PATH), { recursive: true });
  await writeFile(LIST_PATH, formatConcerts(concerts));
  if (process.env.GITHUB_OUTPUT)
    await appendFile(
      process.env.GITHUB_OUTPUT,
      `title=${title}\ntotal=${concerts.length}\n`
    );
  console.log(`Listed ${concerts.length} upcoming concerts, ${added} new.`);
}

void main().catch((error: unknown) => {
  console.error('Concert list export failed:', error);
  process.exitCode = 1;
});
