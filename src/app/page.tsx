'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { useApp } from '@/components/AppProvider';
import CityBoard from '@/components/CityBoard';
import EventList from '@/components/EventList';
import ConcertSort from '@/components/ConcertSort';
import GenreFilters from '@/components/GenreFilters';
import Icon from '@/components/Icon';
import SavedFilters from '@/components/SavedFilters';
import SearchBar from '@/components/SearchBar';
import { AccountGate, ErrorState, LoadingGrid, Pager } from '@/components/Ui';
import { useApiData, useApiPage } from '@/lib/api';
import { cityStock, TRACKED_CITIES } from '@/lib/cities';
import {
  citySummarySchema,
  eventSchema,
  searchFiltersSchema,
  sourceStatusSchema,
} from '@/lib/schema';
import { STATIC_SITE } from '@/lib/site';
import { formatDate, localCalendarDate } from '@/lib/utils';

const sourcesSchema = z.array(sourceStatusSchema);
const citiesSchema = z.array(citySummarySchema);

const VIEWS = [
  ['all', 'All gigs'],
  ['for-you', 'For you'],
  ['trending', 'Most saved'],
] as const;

function Discovery() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, ready } = useApp();
  const view = STATIC_SITE ? 'all' : params.get('view') || 'all';
  const filters = searchFiltersSchema.parse(Object.fromEntries(params));
  const { genre } = filters;
  const today = localCalendarDate();
  const query = new URLSearchParams({
    page: params.get('page') || '1',
    limit: '40',
    today,
  });
  Object.entries(filters).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  if (view === 'trending') query.set('view', 'trending');
  const endpoint = view === 'for-you' ? '/me/recommendations' : '/events';
  const results = useApiPage(
    `${endpoint}?${query}`,
    eventSchema,
    view === 'for-you' ? user?.id || 'signed-out' : 'public',
    view !== 'for-you' || (!!user && ready)
  );
  const sources = useApiData('/sources', sourcesSchema);
  const cities = useApiData(`/cities/tracked?today=${today}`, citiesSchema);
  const checked = sources.data
    ?.map((source) => source.last_run || '')
    .sort()
    .at(-1);

  const update = (values: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    Object.entries(values).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    router.replace(`/${next.size ? `?${next}` : ''}`, { scroll: false });
  };

  const total = results.data?.meta.total;
  return (
    <main
      id="main"
      tabIndex={-1}
      data-stock={filters.city && cityStock(filters.city)}
    >
      <div className="container">
        <div className="masthead">
          <h1>Rock and metal gigs</h1>
          <p>
            Read from venue programmes and metal calendars.
            {checked && ` Last checked ${formatDate(checked)}.`}
          </p>
        </div>
        <CityBoard
          cities={
            cities.data ||
            TRACKED_CITIES.map((city) => ({ city, event_count: 0 }))
          }
          loading={cities.isPending}
          value={filters.city}
          onChange={(city) =>
            update({ city, location: undefined, venue: undefined })
          }
        />
        <ErrorState error={cities.error} retry={() => void cities.refetch()} />
        <SearchBar
          key={JSON.stringify({ ...filters, genre: '', sort: '' })}
          initial={filters}
          venues={results.data?.meta.venues}
          venuesPending={results.isFetching}
          onSearch={(next) =>
            update({
              ...Object.fromEntries(
                Object.keys(filters).map((key) => [key, undefined])
              ),
              ...next,
              genre: Object.keys(next).length ? genre : undefined,
              sort: Object.keys(next).length ? filters.sort : undefined,
            })
          }
        >
          <GenreFilters
            value={genre}
            onChange={(next) => update({ genre: next })}
          />
        </SearchBar>
        <SavedFilters
          filters={filters}
          venueName={
            results.data?.meta.venues?.find(({ id }) => id === filters.venue)
              ?.name
          }
          onApply={(next) =>
            update({
              ...Object.fromEntries(
                Object.keys(filters).map((key) => [key, undefined])
              ),
              ...next,
            })
          }
        />
        <section
          className="listing-section"
          id="shows"
          aria-labelledby="shows-title"
        >
          <div className="section-heading">
            <div>
              <h2 id="shows-title">
                {view === 'for-you'
                  ? 'Gigs you might like'
                  : view === 'trending'
                    ? 'Gigs people saved'
                    : filters.period === 'past'
                      ? 'Past gigs'
                      : filters.period === 'today'
                        ? 'Gigs today'
                        : filters.city
                          ? `Gigs in ${filters.city}`
                          : 'All gigs'}
              </h2>
              <p className="result-count" role="status">
                {total !== undefined
                  ? `${total} ${total === 1 ? 'gig' : 'gigs'}`
                  : view === 'for-you' && !user
                    ? 'Sign in for gig recommendations.'
                    : 'Loading gigs...'}
              </p>
            </div>
            <div className="listing-controls">
              {filters.city && (
                <button
                  className="text-button"
                  onClick={() => update({ city: undefined, venue: undefined })}
                >
                  Show all cities
                </button>
              )}
              {!STATIC_SITE && (
                <div
                  className="filter-segments"
                  role="group"
                  aria-label="Concert view"
                >
                  {VIEWS.map(([value, label]) => (
                    <button
                      key={value}
                      aria-pressed={view === value}
                      onClick={() =>
                        update({ view: value === 'all' ? undefined : value })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <ConcertSort
                value={filters.sort}
                onChange={(sort) => update({ sort })}
                rankedLabel={
                  view === 'trending'
                    ? 'Most saved'
                    : view === 'for-you'
                      ? 'Recommended'
                      : undefined
                }
              />
            </div>
          </div>
          {view === 'for-you' && !user ? (
            <AccountGate>
              Sign in to get recommendations from your saved gigs and the bands
              and venues you follow.
            </AccountGate>
          ) : (
            <>
              <ErrorState
                error={results.error}
                retry={() => void results.refetch()}
              />
              {!results.error && (
                <EventList
                  events={results.data?.data || []}
                  loading={results.isPending}
                  emptyMessage={
                    view === 'for-you'
                      ? 'Save a gig or follow a band or venue to get recommendations.'
                      : view === 'trending'
                        ? 'Nobody has saved an upcoming gig here yet. All gigs shows every listing.'
                        : undefined
                  }
                />
              )}
              {results.data && (
                <Pager
                  page={results.data.meta.page}
                  total={results.data.meta.total}
                  hasNext={results.data.meta.has_next}
                  onChange={(page) => {
                    update({ page: String(page) });
                    document.getElementById('shows')?.scrollIntoView();
                  }}
                />
              )}
            </>
          )}
        </section>
        {!user && !STATIC_SITE && (
          <section className="scene-banner">
            <div>
              <h2>Keep your gigs in one place</h2>
              <p>
                Sign in to sync saves, follow bands and venues, or import your
                concert spreadsheet.
              </p>
            </div>
            <Link className="button" href="/account">
              Sign in <Icon name="arrow" />
            </Link>
          </section>
        )}
      </div>
    </main>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <main className="container" id="main">
          <LoadingGrid />
        </main>
      }
    >
      <Discovery />
    </Suspense>
  );
}
