'use client';

import type { CitySummary } from '@/types';
import { cityStock } from '@/lib/cities';
import { formatDate } from '@/lib/utils';

export default function CityBoard({
  cities,
  loading,
  value,
  onChange,
}: {
  cities: CitySummary[];
  loading?: boolean;
  value?: string;
  onChange: (city?: string) => void;
}) {
  const selected = value && cityStock(value);
  return (
    <div className="city-board" role="group" aria-label="Choose a city">
      {cities.map(({ city, event_count, next }) => {
        const stock = cityStock(city);
        const pressed = selected === stock;
        return (
          <button
            key={city}
            type="button"
            className="city-poster"
            data-stock={stock}
            data-muted={!!selected && !pressed}
            aria-pressed={pressed}
            onClick={() => onChange(pressed ? undefined : city)}
          >
            <span className="city-name">{city}</span>
            <span className="city-count">
              {loading
                ? 'Loading gigs'
                : `${event_count} ${event_count === 1 ? 'gig' : 'gigs'}`}
            </span>
            <span className="city-next">
              {next ? (
                <>
                  Next up, {formatDate(next.datetime, true)}
                  <strong>{next.title}</strong>
                  {next.venue}
                </>
              ) : (
                !loading && 'Nothing listed yet'
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
