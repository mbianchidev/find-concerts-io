import Link from 'next/link';
import type { Tour } from '@/types';
import { cityStock } from '@/lib/cities';
import { formatDate } from '@/lib/utils';

export default function TourCard({ tour }: { tour: Tour }) {
  return (
    <article className="tour-card">
      <div>
        <h2>{tour.artist}</h2>
        <p>
          {tour.event_count} gigs, {formatDate(tour.start_date, true)} to{' '}
          {formatDate(tour.end_date)}
        </p>
      </div>
      <ul>
        {tour.events.map((event) => (
          <li key={event.id}>
            <span>
              {event.datetime ? formatDate(event.datetime, true) : 'TBA'}
            </span>
            <span className="city-tag" data-stock={cityStock(event.venue.city)}>
              {event.venue.city}
            </span>
            <Link href={`/events/${encodeURIComponent(event.id)}`}>
              {event.venue.name}
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}
