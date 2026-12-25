import { z } from 'zod';
import { artistKey } from '@/lib/concerts';
import { APP_USER_AGENT } from './http';
import { logger } from './logger';
import type { Event } from '@/types';
import type { ConcertStore } from './store';

const DAY_MS = 24 * 60 * 60 * 1000;
// MusicBrainz often sheds load, so time is capped rather than requests. What is
// left is looked up on the next collection.
const LOOKUP_BUDGET_MS = 40 * 60 * 1000;
const BATCH_SIZE = 10;
const LOOKUP_DELAY_MS = 1100;
const MAX_ATTEMPTS = 10;
const MAX_FAILURES = 3;
const LOOKUP_FAILED =
  'Artist genres could not be checked on MusicBrainz; some shows may be missing until the next collection.';

export function classifyGenres(text: string): string[] {
  const content = text
    .replace(/Metal Hammer|Rock Sound|Punknews/gi, '')
    // Same words, different scenes.
    .replace(/\bpop[\s/-]*rock\b|\brock[\s/-]*pop\b/gi, '')
    .replace(
      /\b(?:happy|gabber|uk|melodic techno)[\s-]+hardcore\b|\bhardcore[\s-]+(?:techno|rap|hip[\s-]?hop|gabber|breaks?|edm)\b/gi,
      ''
    );
  const matches: [string, RegExp][] = [
    [
      'Metal',
      /\b(?:metal|metalfest|metalcore|deathcore|thrash|djent|doom|sludge|blackened|grindcore|deathjazz|nwobhm)\b/i,
    ],
    [
      'Hardcore punk',
      /\b(?:hardcore|metalcore|deathcore|mathcore|powerviolence|screamo)\b/i,
    ],
    ['Rock', /\b(?:rock|grunge|shoegaze|psych-rock|rockabilly)\b/i],
    ['Punk', /\b(?:punk|ska|skacore|emo)\b/i],
  ];
  return matches
    .filter(([, pattern]) => pattern.test(content))
    .map(([genre]) => genre);
}

const artistSearch = z.object({
  count: z.number().optional(),
  artists: z.array(
    z.object({
      name: z.string(),
      aliases: z.array(z.object({ name: z.string() })).optional(),
      disambiguation: z.string().optional(),
      tags: z
        .array(z.object({ name: z.string(), count: z.number() }))
        .optional(),
    })
  ),
});

type ArtistMatch = z.infer<typeof artistSearch>['artists'][number];

// Tags that say where or how, not what the band plays.
const NEUTRAL_TAG =
  /^(?:(?:north |south )?(?:american|african|korean)|usa?|uk|british|english|scottish|welsh|irish|german|deutsch|dutch|italian|italiano|french|swedish|norwegian|finnish|danish|belgian|spanish|polish|greek|austrian|swiss|canadian|australian|japanese|european|seen live|soundtrack|male vocalists?|female vocalists?|band|\d{2,4}s?|.*\brecords)$/i;

/** Compares stage names across accents, stylized letters, and punctuation. */
export function actKey(name: string): string {
  const folded = artistKey(name)
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '');
  return folded.replace(/[^\p{L}\p{N}]+/gu, '') || folded;
}

/**
 * Returns supported genres, an empty list for artists known for other music,
 * or null when the name is unknown or shared by comparably known artists.
 */
export function genresFromArtists(
  name: string,
  artists: ArtistMatch[]
): string[] | null {
  const key = actKey(name);
  const ranked = artists
    .filter(
      (artist) =>
        actKey(artist.name) === key ||
        artist.aliases?.some((alias) => actKey(alias.name) === key)
    )
    .map((artist) => {
      const tags = (artist.tags || []).filter(
        (tag) => tag.count > 0 && !NEUTRAL_TAG.test(tag.name)
      );
      return {
        artist,
        tags,
        votes: tags.reduce((sum, tag) => sum + tag.count, 0),
      };
    })
    .sort((a, b) => b.votes - a.votes);
  const best = ranked[0];
  if (!best) return null;
  if (!best.votes) {
    // Untagged namesakes only agree when each one plays supported music.
    const described = ranked.map(({ artist }) =>
      classifyGenres(artist.disambiguation || '')
    );
    return described.every((genres) => genres.length) ? described[0] : null;
  }
  if (ranked[1] && ranked[1].votes * 3 > best.votes) return null;

  const weights = new Map<string, number>();
  let matching = 0;
  for (const tag of best.tags) {
    const genres = classifyGenres(tag.name);
    if (genres.length) matching += tag.count;
    for (const genre of genres)
      weights.set(genre, (weights.get(genre) || 0) + tag.count);
  }
  if (matching / best.votes < 0.35) return [];
  const strongest = Math.max(...weights.values());
  return [...weights]
    .filter(([, weight]) => weight >= strongest * 0.3)
    .map(([genre]) => genre);
}

/** Looks up public artist tags on MusicBrainz, one request per second. */
export class ArtistGenres {
  private lastRequest = 0;
  private readonly deadline: number;
  private failures = 0;
  private heard = new Map<string, string[]>();
  readonly warnings = new Set<string>();

  constructor(
    private store: ConcertStore,
    private fetcher: typeof fetch = fetch,
    private delayMs = LOOKUP_DELAY_MS,
    budgetMs = LOOKUP_BUDGET_MS
  ) {
    this.deadline = Date.now() + budgetMs;
  }

  /**
   * Bands tour. Genres that a venue or calendar states for an act in one city
   * identify the same act in the next, even when MusicBrainz does not know it.
   */
  learn(events: Event[]): void {
    for (const event of events) {
      if (!/^(?:venue|calendar)$/.test(event.source.genre_basis || ''))
        continue;
      for (const name of event.lineup) {
        const key = actKey(name);
        // Short names are shared by too many acts to carry over.
        if (key.length > 3 && !this.heard.has(key))
          this.heard.set(key, event.genres);
      }
    }
  }

  /** Resolves to undefined when the artist could not be checked this time. */
  async lookup(name: string): Promise<string[] | null | undefined> {
    const cached = this.cached(name);
    if (cached) return cached;
    const heard = this.heard.get(actKey(name));
    if (heard || cached === null) return heard || null;
    return (await this.fetchGenres([name])) ? this.cached(name) : undefined;
  }

  /**
   * Looks up several acts per request. One-word names match too many artists to
   * share a result page, so they wait for their own lookup.
   */
  async prepare(names: string[]): Promise<void> {
    const pending = new Map<string, string>();
    for (const name of names) {
      const key = actKey(name);
      if (
        /\S\s+\S/.test(name) &&
        !this.heard.has(key) &&
        this.cached(name) === undefined
      )
        pending.set(artistKey(name), name);
    }
    const queue = [...pending.values()];
    while (queue.length)
      if (!(await this.fetchGenres(queue.splice(0, BATCH_SIZE)))) return;
  }

  private cached(name: string): string[] | null | undefined {
    const row = this.store.db
      .prepare('SELECT payload FROM cache WHERE key = ? AND expires_at > ?')
      .get(`artist-genres:${artistKey(name)}`, Date.now());
    return (
      row &&
      z
        .array(z.string())
        .nullable()
        .parse(JSON.parse(String(row.payload)))
    );
  }

  /** Caches the genres of each act, or returns false when that failed. */
  private async fetchGenres(names: string[]): Promise<boolean> {
    if (this.failures >= MAX_FAILURES) {
      this.warnings.add(LOOKUP_FAILED);
      return false;
    }
    if (Date.now() >= this.deadline) {
      this.warnings.add(
        'The artist lookup time was used up; remaining artists will be checked on a later collection.'
      );
      return false;
    }
    let result: z.infer<typeof artistSearch>;
    try {
      result = await this.search(names);
      this.failures = 0;
    } catch (error) {
      this.failures++;
      this.warnings.add(LOOKUP_FAILED);
      logger.warn({ err: error }, 'Artist genre lookup failed');
      return false;
    }
    if (names.length > 1 && (result.count || 0) > result.artists.length) {
      // The page was cut off, so a namesake could be missing.
      const half = Math.ceil(names.length / 2);
      return (
        (await this.fetchGenres(names.slice(0, half))) &&
        this.fetchGenres(names.slice(half))
      );
    }
    for (const name of names) {
      const genres = genresFromArtists(name, result.artists);
      this.store.db
        .prepare(
          'INSERT OR REPLACE INTO cache (key, payload, expires_at) VALUES (?, ?, ?)'
        )
        .run(
          `artist-genres:${artistKey(name)}`,
          JSON.stringify(genres),
          Date.now() + (genres ? 60 : 7) * DAY_MS
        );
    }
    return true;
  }

  private async search(names: string[]): Promise<z.infer<typeof artistSearch>> {
    const phrases = names.map((name) => name.replace(/["\\]/g, ' ').trim());
    const query = new URLSearchParams({
      query: phrases
        .map((phrase) => `artist:"${phrase}" OR alias:"${phrase}"`)
        .join(' OR '),
      fmt: 'json',
      limit: names.length > 1 ? '100' : '15',
    });
    for (let attempt = 1; ; attempt++) {
      const wait =
        this.lastRequest + this.delayMs * Math.min(attempt, 3) - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.lastRequest = Date.now();
      const request = this.fetcher(
        `https://musicbrainz.org/ws/2/artist/?${query}`,
        {
          headers: { 'User-Agent': APP_USER_AGENT, Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        }
      );
      let response: Response;
      try {
        response = await request;
      } catch (error) {
        // Dropped connections are as routine as load shedding.
        if (attempt === MAX_ATTEMPTS) throw error;
        continue;
      }
      if (response.ok) return artistSearch.parse(await response.json());
      await response.body?.cancel();
      // 503 with a short Retry-After is routine load shedding, not a block.
      if (response.status !== 503 || attempt === MAX_ATTEMPTS)
        throw new Error(`MusicBrainz returned HTTP ${response.status}.`);
    }
  }
}
