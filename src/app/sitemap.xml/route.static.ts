import { isUpcoming } from '@/lib/concerts';
import { sitemapResponse } from '@/server/crawlers';
import { builtCatalogue } from '@/server/static-catalogue';

export const dynamic = 'force-static';

export const GET = () =>
  sitemapResponse(builtCatalogue().events.filter((event) => isUpcoming(event)));
