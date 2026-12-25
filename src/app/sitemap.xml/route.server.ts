import { sitemapResponse } from '@/server/crawlers';
import { getStore } from '@/server/store';

export const dynamic = 'force-dynamic';

export const GET = () => sitemapResponse(getStore().events(null));
