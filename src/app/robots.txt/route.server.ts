import { robotsResponse } from '@/server/crawlers';

export const dynamic = 'force-dynamic';

export const GET = () =>
  robotsResponse(['/api/', '/account', '/import', '/saved', '/privacy']);
