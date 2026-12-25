'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { z } from 'zod';
import { useApiPage } from '@/lib/api';
import { searchFiltersSchema } from '@/lib/schema';
import { localCalendarDate } from '@/lib/utils';
import SavedFilters from './SavedFilters';
import SearchBar from './SearchBar';
import GenreFilters from './GenreFilters';
import { ErrorState, LoadingGrid, PageIntro, Pager } from './Ui';

interface DirectoryPageProps<T> {
  endpoint: string;
  schema: z.ZodType<T>;
  title: string;
  description: string;
  render: (items: T[]) => React.ReactNode;
}

function DirectoryContent<T>({
  endpoint,
  schema,
  title,
  description,
  render,
}: DirectoryPageProps<T>) {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const filters = searchFiltersSchema.parse(Object.fromEntries(search));
  const page = search.get('page') || '1';
  const params = new URLSearchParams({
    page,
    limit: '30',
    today: localCalendarDate(),
  });
  Object.entries(filters).forEach(([name, value]) => {
    if (typeof value === 'string' && value) params.set(name, value);
  });
  const results = useApiPage(`${endpoint}?${params}`, schema);
  const update = (values: Record<string, string | undefined>) => {
    const next = new URLSearchParams(search);
    next.delete('page');
    Object.entries(values).forEach(([name, value]) => {
      if (value) next.set(name, value);
      else next.delete(name);
    });
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, {
      scroll: false,
    });
  };
  return (
    <main className="container" id="main" tabIndex={-1}>
      <PageIntro title={title}>
        <p>{description}</p>
      </PageIntro>
      <SearchBar
        key={JSON.stringify({ ...filters, genre: '', sort: '' })}
        initial={filters}
        venues={results.data?.meta.venues}
        venuesPending={results.isFetching}
        onSearch={(next) => {
          update({
            ...Object.fromEntries(
              Object.keys(filters).map((key) => [key, undefined])
            ),
            ...next,
            genre: Object.keys(next).length ? filters.genre : undefined,
          });
        }}
      >
        <GenreFilters
          value={filters.genre}
          onChange={(genre) => update({ genre })}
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
      <section className="directory-results" aria-label={title}>
        <ErrorState
          error={results.error}
          retry={() => void results.refetch()}
        />
        {results.isPending ? (
          <LoadingGrid />
        ) : (
          results.data && (
            <>
              <p className="result-count" role="status">
                {results.data.meta.total}{' '}
                {results.data.meta.total === 1 ? 'result' : 'results'}
              </p>
              <div className="directory-results">
                {render(results.data.data)}
              </div>
              <Pager
                page={results.data.meta.page}
                total={results.data.meta.total}
                hasNext={results.data.meta.has_next}
                onChange={(value) => update({ page: String(value) })}
              />
            </>
          )
        )}
      </section>
    </main>
  );
}

export default function DirectoryPage<T>(props: DirectoryPageProps<T>) {
  return (
    <Suspense
      fallback={
        <main className="container" id="main">
          <LoadingGrid />
        </main>
      }
    >
      <DirectoryContent {...props} />
    </Suspense>
  );
}
