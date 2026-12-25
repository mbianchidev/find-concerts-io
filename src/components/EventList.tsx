'use client';

import type { Event, SavedConcertStatus } from '@/types';
import { localCalendarDate } from '@/lib/utils';
import EventCard from './EventCard';
import { EmptyState, LoadingGrid } from './Ui';

interface EventListProps {
  events: Event[];
  loading?: boolean;
  emptyMessage?: string;
  savedView?: boolean;
  onStatusSaved?: (status: SavedConcertStatus) => void;
}

/** Keeps the given order and gathers neighbours that share a date. */
function byDay(events: Event[]): { date: string; events: Event[] }[] {
  const days: { date: string; events: Event[] }[] = [];
  for (const event of events) {
    const date = event.datetime?.slice(0, 10) || '';
    const day = days.at(-1);
    if (day?.date === date) day.events.push(event);
    else days.push({ date, events: [event] });
  }
  return days;
}

function DayHeading({ date }: { date: string }) {
  if (!date) return <h3 className="day-heading">Date to be announced</h3>;
  const value = new Date(`${date}T12:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) =>
    value.toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
  return (
    <h3 className="day-heading">
      <time dateTime={date}>
        <span className="day-name">
          {date === localCalendarDate() ? 'Today' : part({ weekday: 'short' })}
        </span>{' '}
        <span className="day-number">{part({ day: 'numeric' })}</span>{' '}
        <span className="day-month">
          {part({ month: 'short', year: 'numeric' })}
        </span>
      </time>
    </h3>
  );
}

export default function EventList({
  events,
  loading = false,
  emptyMessage = 'Try another city, band, or genre. New gigs appear after the next collection.',
  savedView = false,
  onStatusSaved,
}: EventListProps) {
  if (loading) return <LoadingGrid />;
  if (!events.length)
    return (
      <EmptyState title="No gigs on this list">
        <p>{emptyMessage}</p>
      </EmptyState>
    );
  return (
    <div className="gig-list">
      {byDay(events).map((day, index) => (
        <section className="gig-day" key={`${day.date}:${index}`}>
          <DayHeading date={day.date} />
          <div>
            {day.events.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                savedView={savedView}
                onStatusSaved={onStatusSaved}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
