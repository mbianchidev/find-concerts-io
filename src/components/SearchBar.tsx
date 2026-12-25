'use client';

import { useId, useState } from 'react';
import { z } from 'zod';
import type { SearchFilters, VenueFacet } from '@/types';
import { useApiData } from '@/lib/api';
import { artistKey } from '@/lib/concerts';
import { weekendRange } from '@/lib/utils';
import Icon from './Icon';
import { ErrorState } from './Ui';

const citiesSchema = z.array(z.string());

type Period = NonNullable<SearchFilters['period']>;

export default function SearchBar({
  onSearch,
  initial = {},
  citiesPath = '/cities',
  scope = 'public',
  venues = [],
  venuesPending = false,
  defaultPeriod = 'upcoming',
  children,
}: {
  onSearch: (filters: SearchFilters) => void;
  initial?: SearchFilters;
  citiesPath?: '/cities' | '/me/cities';
  scope?: string;
  venues?: VenueFacet[];
  venuesPending?: boolean;
  defaultPeriod?: Period;
  children?: React.ReactNode;
}) {
  const id = useId();
  const [place, setPlace] = useState(initial.city || initial.location || '');
  const [artist, setArtist] = useState(initial.artist || '');
  const [from, setFrom] = useState(initial.date_from || initial.date || '');
  const [to, setTo] = useState(initial.date_to || initial.date || '');
  const [period, setPeriod] = useState<Period>(
    initial.period ||
      (initial.date || initial.date_from || initial.date_to
        ? 'all'
        : defaultPeriod)
  );
  const [venue, setVenue] = useState(initial.venue || '');
  const cities = useApiData(citiesPath, citiesSchema, scope);

  const search = (
    dates: { from: string; to: string; period: Period } = { from, to, period }
  ) => {
    const city =
      cities.data?.find((value) => artistKey(value) === artistKey(place)) ||
      (initial.city && artistKey(initial.city) === artistKey(place)
        ? initial.city
        : undefined);
    onSearch({
      city: city || undefined,
      location: city ? undefined : place.trim() || undefined,
      artist: artist.trim() || undefined,
      date_from: dates.from || undefined,
      date_to: dates.to || undefined,
      period: dates.period,
      venue: venue || undefined,
    });
  };
  const weekend = weekendRange();
  const isWeekend = from === weekend.from && to === weekend.to;
  const presets = [
    { label: 'Upcoming', from: '', to: '', period: 'upcoming' },
    { label: 'Today', from: '', to: '', period: 'today' },
    { label: 'This weekend', ...weekend, period: 'all' },
    { label: 'All dates', from: '', to: '', period: 'all' },
    { label: 'Past', from: '', to: '', period: 'past' },
  ] as const;

  return (
    <>
      <form
        className="search-bar"
        role="search"
        aria-label="Find concerts"
        onSubmit={(event) => {
          event.preventDefault();
          search();
        }}
      >
        <div className="search-line">
          <div className="search-field">
            <label htmlFor={`${id}-artist`}>Who</label>
            <input
              id={`${id}-artist`}
              value={artist}
              onChange={(event) => setArtist(event.target.value)}
              placeholder="Band or support act"
              maxLength={250}
            />
          </div>
          <div className="search-field">
            <label htmlFor={`${id}-place`}>Where</label>
            <input
              id={`${id}-place`}
              list={`${id}-cities`}
              value={place}
              onChange={(event) => setPlace(event.target.value)}
              placeholder="City or venue"
              maxLength={250}
              disabled={cities.isPending}
            />
            <datalist id={`${id}-cities`}>
              {cities.data?.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          </div>
          <button className="button search-submit" type="submit">
            <Icon name="search" />
            Find gigs
          </button>
          <button
            className="search-clear text-button"
            type="button"
            onClick={() => {
              setPlace('');
              setArtist('');
              setFrom('');
              setTo('');
              setPeriod(defaultPeriod);
              setVenue('');
              onSearch({});
            }}
          >
            Clear
          </button>
        </div>
        <div className="filter-row">
          <div className="chip-row" role="group" aria-label="Concert dates">
            {presets.map((preset) => {
              const ranged = !!preset.from;
              return (
                <button
                  type="button"
                  className="chip"
                  key={preset.label}
                  aria-pressed={
                    ranged
                      ? isWeekend
                      : !from && !to && period === preset.period
                  }
                  onClick={() => {
                    setFrom(preset.from);
                    setTo(preset.to);
                    setPeriod(preset.period);
                    search(preset);
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          {children}
        </div>
        <details
          className="advanced-filters"
          open={
            initial.venue || ((from || to) && !isWeekend) ? true : undefined
          }
        >
          <summary>Exact dates and venue</summary>
          <div className="advanced-options">
            <label htmlFor={`${id}-from`}>
              From
              <input
                id={`${id}-from`}
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setPeriod('all');
                }}
              />
            </label>
            <label htmlFor={`${id}-to`}>
              To
              <input
                id={`${id}-to`}
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => {
                  setTo(event.target.value);
                  setPeriod('all');
                }}
              />
            </label>
            <div>
              <label htmlFor={`${id}-venue`}>Venue</label>
              <select
                id={`${id}-venue`}
                value={venue}
                disabled={venuesPending}
                onChange={(event) => setVenue(event.target.value)}
                aria-describedby={`${id}-venue-help`}
              >
                <option value="">
                  {venuesPending ? 'Loading venues...' : 'All matching venues'}
                </option>
                {venue && !venues.some((item) => item.id === venue) && (
                  <option value={venue} disabled>
                    {venuesPending
                      ? 'Loading selected venue...'
                      : 'Selected venue has no matching gigs'}
                  </option>
                )}
                {venues.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.city ? ` / ${item.city}` : ''} ({item.event_count})
                  </option>
                ))}
              </select>
              <p className="form-help" id={`${id}-venue-help`}>
                Counts cover every gig matching the applied filters. Press Find
                gigs to apply.
              </p>
            </div>
          </div>
        </details>
      </form>
      <ErrorState error={cities.error} retry={() => void cities.refetch()} />
    </>
  );
}
