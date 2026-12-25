import { z } from 'zod';
import { artistKey } from '@/lib/concerts';
import { APP_USER_AGENT } from './http';
import { logger } from './logger';
import type { Event } from '@/types';
import type { ConcertStore } from './store';

const DAY_MS = 24 * 60 * 60 * 1000;
// About 17 minutes at one request per second, well inside a collection run.
const MAX_LOOKUPS = 900;
const LOOKUP_DELAY_MS = 1100;
const MAX_ATTEMPTS = 10;
const MAX_FAILURES = 3;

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
  private lookups = 0;
  private failures = 0;
  private heard = new Map<string, string[]>();
  readonly warnings = new Set<string>();

  constructor(
    private store: ConcertStore,
    private fetcher: typeof fetch = fetch,
    private delayMs = LOOKUP_DELAY_MS
  ) {}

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
    const known = await this.tagged(name);
    return known || this.heard.get(actKey(name)) || known;
  }

  private async tagged(name: string): Promise<string[] | null | undefined> {
    const key = `artist-genres:${artistKey(name)}`;
    const cached = this.store.db
      .prepare('SELECT payload FROM cache WHERE key = ? AND expires_at > ?')
      .get(key, Date.now());
    if (cached)
      return z
        .array(z.string())
        .nullable()
        .parse(JSON.parse(String(cached.payload)));
    if (this.failures >= MAX_FAILURES) return undefined;
    if (this.lookups >= MAX_LOOKUPS) {
      this.warnings.add(
        'The artist lookup budget was reached; remaining artists will be checked on a later collection.'
      );
      return undefined;
    }
    this.lookups++;
    let genres: string[] | null;
    try {
      genres = genresFromArtists(name, await this.search(name));
      this.failures = 0;
    } catch (error) {
      this.failures++;
      this.warnings.add(
        'Artist genres could not be checked on MusicBrainz; some shows may be missing until the next collection.'
      );
      logger.warn({ err: error }, 'Artist genre lookup failed');
      return undefined;
    }
    const ttl = (genres ? 60 : 7) * DAY_MS;
    this.store.db
      .prepare(
        'INSERT OR REPLACE INTO cache (key, payload, expires_at) VALUES (?, ?, ?)'
      )
      .run(key, JSON.stringify(genres), Date.now() + ttl);
    return genres;
  }

  private async search(name: string): Promise<ArtistMatch[]> {
    const phrase = name.replace(/["\\]/g, ' ').trim();
    const query = new URLSearchParams({
      query: `artist:"${phrase}" OR alias:"${phrase}"`,
      fmt: 'json',
      limit: '15',
    });
    for (let attempt = 1; ; attempt++) {
      const wait =
        this.lastRequest + this.delayMs * Math.min(attempt, 3) - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.lastRequest = Date.now();
      const response = await this.fetcher(
        `https://musicbrainz.org/ws/2/artist/?${query}`,
        {
          headers: { 'User-Agent': APP_USER_AGENT, Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        }
      );
      if (response.ok) return artistSearch.parse(await response.json()).artists;
      await response.body?.cancel();
      // 503 with a short Retry-After is routine load shedding, not a block.
      if (response.status !== 503 || attempt === MAX_ATTEMPTS)
        throw new Error(`MusicBrainz returned HTTP ${response.status}.`);
    }
  }
}
