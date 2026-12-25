'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { Event, SavedConcertStatus } from '@/types';
import { cityStock } from '@/lib/cities';
import { artistKey } from '@/lib/concerts';
import { useApp } from './AppProvider';
import Icon from './Icon';
import ConcertStatusSelect from './ConcertStatusSelect';

const SHOWN_ACTS = 5;

/** Billed acts that the title does not already name. */
function supportActs(event: Event): string[] {
  const title = artistKey(event.title);
  return event.lineup.filter((name) => !title.includes(artistKey(name)));
}

export default function EventCard({
  event,
  savedView = false,
  onStatusSaved,
}: {
  event: Event;
  savedView?: boolean;
  onStatusSaved?: (status: SavedConcertStatus) => void;
}) {
  const { saves, toggleSaved, ready, pending } = useApp();
  const saved = saves.some(
    (item) => item.type === 'event' && item.id === event.id
  );
  const acts = supportActs(event);
  const timed =
    event.datetime && !event.date_only && event.datetime.length > 10;
  return (
    <article className="event-card" data-status={event.status}>
      <p className="gig-time">
        {timed ? (
          event.datetime?.slice(11, 16)
        ) : (
          <span className="gig-time-open">
            {event.datetime ? 'Time TBA' : event.date_label || 'Date TBA'}
          </span>
        )}
      </p>
      <div className="gig-main">
        <h4>
          <Link href={`/events/${encodeURIComponent(event.id)}`}>
            {event.title}
          </Link>
        </h4>
        {acts.length > 0 && (
          <p className="gig-acts">
            with {acts.slice(0, SHOWN_ACTS).join(', ')}
            {acts.length > SHOWN_ACTS &&
              ` and ${acts.length - SHOWN_ACTS} more`}
          </p>
        )}
        <p className="gig-place">
          {event.venue.city && (
            <span className="city-tag" data-stock={cityStock(event.venue.city)}>
              {event.venue.city}
            </span>
          )}
          <span>{event.venue.name || 'Venue to be announced'}</span>
        </p>
        <p className="event-tags">
          {event.status !== 'scheduled' && (
            <span className="status-tag">{event.status.replace('_', ' ')}</span>
          )}
          {event.is_private && (
            <span className="private-label">
              <Icon name="lock" />
              Private import
            </span>
          )}
          {event.import_details?.status && (
            <span>{event.import_details.status}</span>
          )}
          {event.genres.map((genre) => (
            <span className="genre-tag" key={genre}>
              {genre}
            </span>
          ))}
        </p>
        {event.reason && <p className="muted-note">{event.reason}</p>}
        {savedView && (
          <ConcertStatusSelect
            eventId={event.id}
            title={event.title}
            onStatusSaved={onStatusSaved}
          />
        )}
      </div>
      {event.image_url && (
        <div className="gig-picture">
          <Image src={event.image_url} alt="" fill sizes="140px" />
        </div>
      )}
      <button
        className={`save-button ${saved ? 'is-saved' : ''}`}
        aria-label={`${saved ? 'Unsave' : 'Save'} ${event.title}`}
        aria-pressed={saved}
        disabled={!ready || pending}
        onClick={() => void toggleSaved('event', event.id)}
      >
        <Icon name="bookmark" fill={saved ? 'currentColor' : 'none'} />
      </button>
    </article>
  );
}
