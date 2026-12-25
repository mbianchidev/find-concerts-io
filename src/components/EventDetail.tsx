import Image from 'next/image';
import Link from 'next/link';
import type { Event } from '@/types';
import { cityStock } from '@/lib/cities';
import { venueKey } from '@/lib/concerts';
import { formatDate, formatTime } from '@/lib/utils';
import { EventActions, SimilarEvents } from './EventActions';
import Icon from './Icon';
import VenueMap from './VenueMap';

const GENRE_BASIS = {
  description: "Genres come from the venue's event description.",
  calendar: "Genres follow the source calendar's own categories.",
  venue: "Genres come from the venue's own tags.",
  house:
    'Genres are what this club usually books; this act could not be checked.',
  artist: 'Genres come from MusicBrainz community tags for the billed artists.',
};

function structuredData(event: Event, origin: string): string {
  const status = {
    cancelled: 'EventCancelled',
    postponed: 'EventPostponed',
    scheduled: 'EventScheduled',
    sold_out: 'EventScheduled',
  }[event.status];
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'MusicEvent',
    name: event.title,
    startDate: event.datetime,
    ...(event.end_datetime ? { endDate: event.end_datetime } : {}),
    eventStatus: `https://schema.org/${status}`,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: event.venue.name,
      address: {
        '@type': 'PostalAddress',
        addressLocality: event.venue.city,
        addressRegion: event.venue.region,
        addressCountry: event.venue.country,
      },
    },
    performer: event.lineup.map((name) => ({ '@type': 'MusicGroup', name })),
    ...(event.image_url ? { image: [new URL(event.image_url, origin)] } : {}),
    url: event.url,
  }).replace(/</g, '\\u003c');
}

export default function EventDetail({
  event,
  origin,
}: {
  event: Event;
  origin: string;
}) {
  return (
    <main id="main" tabIndex={-1} data-stock={cityStock(event.venue.city)}>
      {!event.is_private && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: structuredData(event, origin) }}
        />
      )}
      <div className="detail-poster">
        <div className="container">
          <Link href={event.is_private ? '/import' : '/'} className="back-link">
            {event.is_private ? 'Back to private imports' : 'All gigs'}
          </Link>
          <h1>{event.title}</h1>
          <dl className="detail-facts">
            <div>
              <dt>Date</dt>
              <dd>
                {event.datetime
                  ? formatDate(event.datetime)
                  : event.date_label || 'To be announced'}
                {event.end_datetime && ` to ${formatDate(event.end_datetime)}`}
              </dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>
                {event.datetime
                  ? formatTime(event.datetime, event.date_only)
                  : 'Time to be announced'}
              </dd>
            </div>
            <div>
              <dt>Venue</dt>
              <dd>
                {[event.venue.name, event.venue.city, event.venue.country]
                  .filter(Boolean)
                  .join(', ') || 'To be announced'}
              </dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="container">
        <div
          className="detail-layout"
          data-picture={event.image_url ? true : undefined}
        >
          <div>
            <p className="event-tags">
              {event.is_private && (
                <span className="private-label">
                  <Icon name="lock" />
                  Private concert record
                </span>
              )}
              {event.status !== 'scheduled' && (
                <span className="status-tag">
                  {event.status.replace('_', ' ')}
                </span>
              )}
              {event.genres.map((genre) => (
                <span className="genre-tag" key={genre}>
                  {genre}
                </span>
              ))}
            </p>
            {event.description && (
              <p className="detail-description">{event.description}</p>
            )}
            <EventActions event={event} />
            {!event.is_private && (
              <p className="muted-note">
                Listed by{' '}
                <a
                  href={event.source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {event.source.name}
                </a>
                , last collected {formatDate(event.source.fetched_at)}.{' '}
                {GENRE_BASIS[event.source.genre_basis || 'description']} Confirm
                dates, accessibility, and tickets with the venue.
              </p>
            )}
          </div>
          {event.image_url && (
            <div className="detail-artwork">
              <Image
                src={event.image_url}
                alt={
                  event.image_kind === 'venue'
                    ? `${event.venue.name} venue`
                    : `Artwork for ${event.title}`
                }
                fill
                sizes="(max-width: 800px) 90vw, 40vw"
                priority
              />
            </div>
          )}
        </div>
        <VenueMap
          key={`${event.id}:${venueKey(event.venue)}`}
          eventId={event.id}
          venue={event.venue}
          isPrivate={event.is_private}
        />
        {event.import_details && (
          <section className="panel">
            <h2>Your original workbook fields</h2>
            <p>
              From {event.import_details.sheet}, row {event.import_details.row}.
              Locations, notes, prices, and attendance plans are preserved as
              written.
            </p>
            <dl className="definition-list">
              {Object.entries(event.import_details.fields).map(
                ([field, value]) => (
                  <div key={field} style={{ display: 'contents' }}>
                    <dt>{field}</dt>
                    <dd>{value === null ? 'Blank' : String(value)}</dd>
                  </div>
                )
              )}
            </dl>
          </section>
        )}
        {!event.is_private && <SimilarEvents id={event.id} />}
      </div>
    </main>
  );
}
