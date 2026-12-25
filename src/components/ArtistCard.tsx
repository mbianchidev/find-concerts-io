'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { Artist } from '@/types';
import { useApp } from './AppProvider';
import Icon from './Icon';

export default function ArtistCard({ artist }: { artist: Artist }) {
  const search = useSearchParams();
  const query = new URLSearchParams(search);
  query.delete('page');
  query.set('artist', artist.name);
  const { saves, toggleSaved, ready, pending } = useApp();
  const followed = saves.some(
    (item) => item.type === 'artist' && item.id === artist.id
  );
  return (
    <article className="entity-card">
      <h2>{artist.name}</h2>
      <p className="event-tags">
        {artist.genres.map((genre) => (
          <span className="genre-tag" key={genre}>
            {genre}
          </span>
        ))}
      </p>
      <p>
        <Link href={`/?${query}#shows`} className="show-link">
          {artist.upcoming_event_count}{' '}
          {artist.upcoming_event_count === 1 ? 'gig' : 'gigs'}
          <span className="sr-only"> by {artist.name}</span>{' '}
          <Icon name="arrow" />
        </Link>
      </p>
      <button
        className="button button-outline"
        disabled={!ready || pending}
        aria-pressed={followed}
        aria-label={`${followed ? 'Following' : 'Follow artist'} ${artist.name}`}
        onClick={() => void toggleSaved('artist', artist.id)}
      >
        <Icon name={followed ? 'check' : 'bell'} />
        {followed ? 'Following' : 'Follow artist'}
      </button>
    </article>
  );
}
