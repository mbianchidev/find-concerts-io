import type { Event } from '@/types';
import { appOrigin } from './config';

/** Next's own sitemap and robots files cannot differ between the two builds. */
export function sitemapResponse(events: Event[]): Response {
  const origin = appOrigin();
  const urls = [
    ...['', '/artists', '/venues', '/tours', '/sources'].map(
      (path) => `<url><loc>${origin}${path}/</loc></url>`
    ),
    ...events.map(
      (event) =>
        `<url><loc>${origin}/events/${encodeURIComponent(event.id)}/</loc><lastmod>${new Date(event.source.fetched_at).toISOString()}</lastmod></url>`
    ),
  ];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'content-type': 'application/xml' } }
  );
}

export function robotsResponse(disallow: string[]): Response {
  return new Response(
    [
      'User-Agent: *',
      'Allow: /',
      ...disallow.map((path) => `Disallow: ${path}`),
      '',
      `Sitemap: ${appOrigin()}/sitemap.xml`,
      '',
    ].join('\n'),
    { headers: { 'content-type': 'text/plain' } }
  );
}
