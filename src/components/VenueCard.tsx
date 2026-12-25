'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { VenueData } from '@/types';
import { cityStock } from '@/lib/cities';
import { useApp } from './AppProvider';
import Icon from './Icon';

export default function VenueCard({ venue }: { venue: VenueData }) {
  const search = useSearchParams();
  const query = new URLSearchParams(search);
  query.delete('page');
  query.delete('location');
  if (venue.city) query.set('city', venue.city);
  else query.delete('city');
  query.set('venue', venue.id);
  const { saves, toggleSaved, ready, pending } = useApp();
  const followed = saves.some(
    (item) => item.type === 'venue' && item.id === venue.id
  );
  return (
    <article className="entity-card">
      <div>
        <h2>{venue.name}</h2>
        <p className="gig-place">
          {venue.city && (
            <span className="city-tag" data-stock={cityStock(venue.city)}>
              {venue.city}
            </span>
          )}
          <span>{venue.country}</span>
        </p>
      </div>
      <p>
        {venue.event_count
          ? `${venue.event_count} matching ${venue.event_count === 1 ? 'gig' : 'gigs'} collected`
          : 'No matching gigs collected yet.'}
      </p>
      <p className="entity-links">
        <Link href={`/?${query}#shows`} className="show-link">
          See the lineup
        </Link>
        {(venue.url || venue.source_url) && (
          <a
            className="show-link"
            href={venue.url || venue.source_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {venue.url ? 'Venue website' : 'Source calendar'}{' '}
            <Icon name="external" />
          </a>
        )}
      </p>
      <button
        className="button button-outline"
        disabled={!ready || pending}
        aria-pressed={followed}
        onClick={() => void toggleSaved('venue', venue.id)}
      >
        <Icon name={followed ? 'check' : 'bell'} />
        {followed ? 'Following venue' : 'Follow venue'}
      </button>
    </article>
  );
}
