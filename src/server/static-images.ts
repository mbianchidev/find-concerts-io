import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import sharp from 'sharp';
import type { Event } from '@/types';
import { AppError } from './errors';
import { APP_USER_AGENT, readLimitedBody } from './http';
import { supportedImage } from './images';
import { logger } from './logger';

const MAX_BYTES = 12 * 1024 * 1024;
const WIDTH = 720;
const HOST_DELAY_MS = 250;

async function thumbnail(url: string, fetcher: typeof fetch): Promise<Buffer> {
  const response = await fetcher(url, {
    headers: { 'user-agent': APP_USER_AGENT, accept: 'image/*' },
    signal: AbortSignal.timeout(20000),
  });
  const finalUrl = response.url || url;
  if (!response.ok || !supportedImage(finalUrl, finalUrl)) {
    await response.body?.cancel();
    throw new Error(
      `Image request ended at ${finalUrl} with HTTP ${response.status}.`
    );
  }
  const bytes = await readLimitedBody(
    response.body,
    MAX_BYTES,
    new AppError(502, 'IMAGE_TOO_LARGE', 'The image exceeded the size limit.')
  );
  return sharp(bytes)
    .rotate()
    .resize({ width: WIDTH, withoutEnlargement: true })
    .webp({ quality: 68 })
    .toBuffer();
}

/**
 * Stores small copies of listing pictures so visitors never contact venue
 * websites. Each host is read one image at a time; a failed picture is dropped.
 */
export async function bundleImages(
  events: Event[],
  options: {
    cacheDir: string;
    outputDir: string;
    publicPath: string;
    fetcher?: typeof fetch;
  }
): Promise<{ events: Event[]; failed: number }> {
  const { cacheDir, outputDir, publicPath, fetcher = fetch } = options;
  await mkdir(cacheDir, { recursive: true });
  await rm(outputDir, { recursive: true, force: true });
  await mkdir(outputDir, { recursive: true });
  const cached = new Set(await readdir(cacheDir));
  const files = new Map<string, string>();
  const hosts = new Map<string, string[]>();
  for (const url of new Set(events.flatMap((event) => event.image_url || []))) {
    const host = new URL(url).host;
    hosts.set(host, [...(hosts.get(host) || []), url]);
  }
  let failed = 0;
  await Promise.all(
    [...hosts.values()].map(async (urls) => {
      let requested = false;
      for (const url of urls) {
        const name = `${createHash('sha256').update(url).digest('hex').slice(0, 24)}.webp`;
        try {
          if (!cached.has(name)) {
            if (requested) await pause(HOST_DELAY_MS);
            requested = true;
            await writeFile(
              join(cacheDir, name),
              await thumbnail(url, fetcher)
            );
          }
          await copyFile(join(cacheDir, name), join(outputDir, name));
          files.set(url, name);
        } catch (error) {
          failed++;
          logger.warn({ url, err: error }, 'Listing picture was left out');
        }
      }
    })
  );
  const used = new Set(files.values());
  if (!failed)
    await Promise.all(
      [...cached]
        .filter((name) => !used.has(name))
        .map((name) => rm(join(cacheDir, name)))
    );
  return {
    failed,
    events: events.map((event) => {
      const file = event.image_url && files.get(event.image_url);
      return {
        ...event,
        image_url: file ? `${publicPath}/${file}` : undefined,
        image_kind: file ? event.image_kind : undefined,
      };
    }),
  };
}
