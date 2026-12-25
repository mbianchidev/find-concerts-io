'use client';

import Link from 'next/link';
import type { Event } from '@/types';
import { artistKey } from '@/lib/concerts';
import { apiUrl, useApiPage } from '@/lib/api';
import { calendarFile, googleCalendarUrl } from '@/lib/calendar';
import { eventSchema } from '@/lib/schema';
import { STATIC_SITE } from '@/lib/site';
import { useApp } from './AppProvider';
import EventList from './EventList';
import Icon from './Icon';
import { AccountGate, ErrorState } from './Ui';
import ConcertStatusSelect from './ConcertStatusSelect';

export function PrivateContent({
  ownerId,
  children,
}: {
  ownerId: string;
  children: React.ReactNode;
}) {
  const { user, ready } = useApp();
  if (!ready)
    return (
      <p className="container muted-note" role="status">
        Checking private account access...
      </p>
    );
  if (user?.id !== ownerId)
    return (
      <div className="container">
        <AccountGate>
          Sign in to the account that owns this concert.
        </AccountGate>
      </div>
    );
  return children;
}

function downloadCalendar(event: Event) {
  const url = URL.createObjectURL(
    new Blob([calendarFile(event)], { type: 'text/calendar;charset=utf-8' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'concert.ics';
  link.click();
  URL.revokeObjectURL(url);
}

export function EventActions({ event }: { event: Event }) {
  const { saves, toggleSaved, ready, pending } = useApp();
  const saved = saves.some(
    (item) => item.type === 'event' && item.id === event.id
  );
  return (
    <>
      <div className="detail-actions">
        <button
          className="button"
          disabled={!ready || pending}
          aria-pressed={saved}
          onClick={() => void toggleSaved('event', event.id)}
        >
          <Icon name={saved ? 'check' : 'bookmark'} />
          {saved ? 'Saved' : 'Save this gig'}
        </button>
        {event.url && (
          <a
            className="button button-outline"
            href={event.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Tickets and listing
            <Icon name="external" />
          </a>
        )}
      </div>
      {saved && (
        <div className="detail-saved-status">
          <ConcertStatusSelect eventId={event.id} title={event.title} />
        </div>
      )}
      {event.datetime && (
        <div className="detail-actions">
          {STATIC_SITE ? (
            <button
              className="button button-outline"
              onClick={() => downloadCalendar(event)}
            >
              <Icon name="calendar" />
              Download .ics
            </button>
          ) : (
            <a
              className="button button-outline"
              href={apiUrl(`/events/${encodeURIComponent(event.id)}/calendar`)}
            >
              <Icon name="calendar" />
              Download .ics
            </a>
          )}
          <a
            className="button button-outline"
            href={googleCalendarUrl(event)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Google Calendar
            <Icon name="external" />
          </a>
        </div>
      )}
      {event.is_private && (
        <p className="muted-note">
          Calendar exports contain the concert, date, and location, never your
          private attendance plans or notes.
        </p>
      )}
      {!event.is_private && (
        <div className="detail-acts">
          {event.lineup.map((name) => {
            const id = artistKey(name);
            const followed = saves.some(
              (item) => item.type === 'artist' && item.id === id
            );
            return (
              <button
                key={id}
                className="button button-outline"
                aria-pressed={followed}
                disabled={!ready || pending}
                onClick={() => void toggleSaved('artist', id)}
              >
                <Icon name={followed ? 'check' : 'bell'} />
                {followed ? 'Following' : 'Follow'} {name}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

export function SimilarEvents({ id }: { id: string }) {
  const { user } = useApp();
  const results = useApiPage(
    `/events/${encodeURIComponent(id)}/similar?limit=5`,
    eventSchema,
    user?.id || 'public'
  );
  return (
    <section className="listing-section" aria-labelledby="similar-shows">
      <div className="section-heading">
        <h2 id="similar-shows">More gigs like this</h2>
        <Link className="show-link" href="/">
          All gigs <Icon name="arrow" />
        </Link>
      </div>
      <ErrorState error={results.error} retry={() => void results.refetch()} />
      <EventList
        events={results.data?.data || []}
        loading={results.isPending}
        emptyMessage="No other upcoming gigs share these bands or genres yet."
      />
    </section>
  );
}
