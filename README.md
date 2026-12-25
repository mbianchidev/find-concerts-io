# Find Concerts IO

Upcoming rock, metal, punk, and hardcore gigs in **Berlin, Amsterdam, London, and Milan**, collected from venue programmes and specialist calendars. Filter by place, dates, and venue, open venue maps, and keep your saved gigs and concert archive.

Public listing: [find-concerts.synctune.it](https://find-concerts.synctune.it)

Next.js, React, TypeScript, TanStack Query, and SQLite. One codebase gives two builds:

- **Hosted app** (`npm run build`): Node server with accounts, private imports, follows, and notifications.
- **Public site** (`npm run build:static`): static pages made from the collected gigs. No accounts; saves stay in the browser.

## Run locally

Use the Node version in `.nvmrc` (Node 22.13+ is required for SQLite).

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). Both `npm run dev` and `npm start` automatically start the background worker, with six-hour collection by default. Stop the server to stop both processes. For one collection run, use `npm run scrape`.

Private data lives in `.data/`, which is ignored by Git and Docker builds. Keep it outside disposable checkouts or export it before removing a worktree. Public registration never grants administrator access.

To try the public site with real gigs:

```bash
npm run scrape
npm run export:catalogue
npm run build:static
npx serve out
```

The first collection takes 20 minutes or more, because artist genres are looked up one per second. Later runs reuse them.

## Docs

- [Development, tests, and hosted deployment](docs/development.md)
- [Gig sources and genre rules](docs/sources.md)
- [Architecture and data boundaries](docs/architecture.md)
- [Saved shows, attendance statuses, and archive](docs/saved-concerts.md)
- [Private workbook imports](docs/imports.md)
- [API and optional integrations](docs/api.md)
- [Privacy defaults](docs/privacy.md)

Licensed under [Apache-2.0](LICENSE).
