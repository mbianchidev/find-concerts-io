const imageSources = require('./src/lib/image-sources.json');

const staticSite = process.env.NEXT_PUBLIC_STATIC_SITE === '1';
const build = staticSite ? 'static' : 'server';

async function headers() {
  return [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'X-Frame-Options', value: 'DENY' },
        {
          key: 'Permissions-Policy',
          value: 'camera=(), microphone=(), geolocation=(self)',
        },
      ],
    },
  ];
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || '',
  trailingSlash: true,
  // Files named *.server.* or *.static.* belong to only one of the two builds.
  pageExtensions: [`${build}.tsx`, `${build}.ts`, 'tsx', 'ts'],
  ...(staticSite ? { output: 'export' } : { headers }),
  serverExternalPackages: [
    'pino',
    'read-excel-file',
    'nodemailer',
    'web-push',
    '@sentry/node',
  ],
  images: {
    unoptimized: staticSite,
    maximumRedirects: 3,
    dangerouslyAllowLocalIP: false,
    remotePatterns: imageSources.imageHosts.map((hostname) => ({
      protocol: 'https',
      hostname,
    })),
  },
};

module.exports = nextConfig;
