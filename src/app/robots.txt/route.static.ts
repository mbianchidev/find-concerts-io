import { robotsResponse } from '@/server/crawlers';

export const dynamic = 'force-static';

export const GET = () => robotsResponse(['/saved']);
