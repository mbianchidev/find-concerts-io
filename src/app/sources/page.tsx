'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useApp } from '@/components/AppProvider';
import { ErrorState, PageIntro } from '@/components/Ui';
import { apiData, useApiData } from '@/lib/api';
import { cityStock, TRACKED_CITIES } from '@/lib/cities';
import { sourceStatusSchema } from '@/lib/schema';

const sourcesSchema = z.array(sourceStatusSchema);
const jobsSchema = z.object({
  worker_online: z.boolean(),
  jobs: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      status: z.string(),
      attempts: z.number(),
      error: z.string().nullable(),
      created_at: z.string(),
      completed_at: z.string().nullable(),
    })
  ),
});

export default function SourcesPage() {
  const { user } = useApp();
  const client = useQueryClient();
  const sources = useApiData('/sources', sourcesSchema);
  const jobs = useQuery({
    queryKey: ['jobs', user?.id],
    queryFn: ({ signal }) => apiData('/jobs', jobsSchema, { signal }),
    enabled: user?.role === 'admin',
    refetchInterval: 10000,
  });
  const queue = useMutation({
    mutationFn: () =>
      apiData(
        '/jobs',
        z.object({ id: z.string(), status: z.string(), message: z.string() }),
        { method: 'POST', body: JSON.stringify({ type: 'scrape' }) }
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
  const cities = [
    ...new Set([
      ...TRACKED_CITIES,
      ...(sources.data?.map((source) => source.city) || []),
    ]),
  ];
  return (
    <main className="container" id="main" tabIndex={-1}>
      <PageIntro title="Where we get the gigs">
        <p>
          Venue programmes in Berlin, Amsterdam, London, and Milan, plus
          metal.de for Berlin and Metal Agenda for the Netherlands. Plenty of
          rooms are still missing, so check the venue&apos;s own listing too.
        </p>
      </PageIntro>
      <div className="account-grid">
        <section className="panel">
          <h2>Collection status</h2>
          <ErrorState
            error={sources.error}
            retry={() => void sources.refetch()}
          />
          {cities.map((city) => (
            <section className="source-city" key={city}>
              <h3>
                <span className="city-tag" data-stock={cityStock(city)}>
                  {city}
                </span>
              </h3>
              {sources.data
                ?.filter((source) => source.city === city)
                .map((source) => (
                  <div className="source-card" key={source.id}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {source.name}
                    </a>
                    <span>
                      {source.event_count}{' '}
                      {source.event_count === 1 ? 'gig' : 'gigs'}
                    </span>
                    <p>
                      {source.last_run
                        ? `Last collected ${new Date(source.last_run).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.`
                        : 'Not collected yet.'}
                    </p>
                    {source.error && (
                      <p className="source-error" role="status">
                        {source.error}
                      </p>
                    )}
                  </div>
                ))}
            </section>
          ))}
          <button
            className="button button-outline"
            onClick={() => void sources.refetch()}
          >
            Refresh status
          </button>
        </section>
        <aside className="panel">
          <h2>How collection works</h2>
          <p>
            Each run checks robots.txt first, reads only known venue and
            calendar websites, and waits at least 1.5 seconds between requests
            to the same site. If a site refuses, we stop there.
          </p>
          <p className="muted-note">
            Most venues do not label genres. When theirs is missing, we look up
            the billed artists on{' '}
            <a
              href="https://musicbrainz.org"
              target="_blank"
              rel="noopener noreferrer"
            >
              MusicBrainz
            </a>{' '}
            and keep the gig only if its community tags say rock, metal, punk,
            or hardcore. Unknown or ambiguous names are left out rather than
            guessed.
          </p>
          <p className="muted-note">
            A gig listed by both a calendar and its venue is shown once, with
            the venue&apos;s details. We keep facts and a link to the original
            listing, not artist biographies.
          </p>
        </aside>
      </div>
      {user?.role === 'admin' && (
        <section className="panel" style={{ marginTop: 30 }}>
          <h2>Collector administration</h2>
          <p>
            Background worker:{' '}
            {jobs.data?.worker_online ? 'online' : 'offline or not yet started'}
            . Run <code>npm run worker</code> on the server to process queued
            jobs.
          </p>
          <button
            className="button"
            disabled={queue.isPending || !jobs.data?.worker_online}
            onClick={() => queue.mutate()}
          >
            Queue venue collection
          </button>
          {queue.data && (
            <p className="success-panel" role="status">
              {queue.data.message}
            </p>
          )}
          <ErrorState error={jobs.error || queue.error} />
          {jobs.data && (
            <div className="table-wrap" tabIndex={0}>
              <table>
                <caption className="sr-only">
                  Recent collector and notification jobs
                </caption>
                <thead>
                  <tr>
                    <th>Kind</th>
                    <th>Status</th>
                    <th>Attempts</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.data.jobs.map((job) => (
                    <tr key={job.id}>
                      <td>{job.kind}</td>
                      <td>{job.status}</td>
                      <td>{job.attempts}</td>
                      <td>{job.error || 'None'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
