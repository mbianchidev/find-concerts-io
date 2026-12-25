# Find Concerts IO

A modern, responsive web application for discovering music events worldwide. Built with Next.js, TypeScript, and Tailwind CSS.

## Features

- **Search & Filters**: Find events by location, artist, venue, date, and genre
- **Artists Page**: Browse and search artists with watchlist functionality
- **Venues Page**: Explore concert venues with location-based search and watchlist
- **Watchlist**: Save favorite artists and venues (stored in local storage)
- **Wishlist**: Mark events you're interested in attending (stored in local storage)
- **Interactive Map**: View event locations on an interactive map using Leaflet and OpenStreetMap
- **Event Details**: Detailed event pages with venue information and ticket links
- **Responsive Design**: Mobile-friendly interface with modern UI
- **No Authentication Required**: Public access for all users

## Getting Started

### Prerequisites

- Node.js 26.12.1 and npm for development and builds, pinned in `.nvmrc` and used by CI

Compatible older releases remain supported: Node.js 20.19+, 22.13+, and 24+ (see `engines.node` in `package.json`). The lint tooling determines these minimums. With nvm, run `nvm install` and `nvm use` before installing dependencies.

### Installation

1. Clone the repository:
```bash
git clone --branch static-demo https://github.com/synctune-music/find-concerts-io.git
cd find-concerts-io
```

2. Install dependencies:
```bash
npm ci
```

3. Run the development server:
```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser.

### Building for Production

```bash
npm run build
```

The application is configured for static export and can be deployed to GitHub Pages.

## Technology Stack

- **Frontend**: Next.js 16.4.3, React 19.3.1, TypeScript
- **Styling**: Tailwind CSS 4 with the CSS-first theme in `src/app/globals.css`, class detection scoped to `src/`, and `@tailwindcss/postcss`
- **Maps**: Leaflet with OpenStreetMap
- **Data**: Mock data based on Bandsintown API schema

## Project Structure

```
src/
├── app/                    # Next.js app router pages
├── components/             # Reusable React components
├── data/                   # Mock data and constants
├── lib/                    # Utility functions
└── types/                  # TypeScript type definitions
```

## API Reference

The application uses mock data based on the Bandsintown API schema defined in `bands-in-town.yaml`. The mock data includes events from popular artists across different venues worldwide.

## Deployment

This branch is the static demo at [find-concerts.synctune.it](https://find-concerts.synctune.it/). It uses sample data. The current app is on `main` and needs a Node server, so it can't run on GitHub Pages.

Pushes to `static-demo` build and deploy the demo, except changes limited to `README.md`, `LICENSE`, and `.github/copilot-instructions.md`.

To build it locally:

```bash
npm run build
```

The static files are written to `out`.

## License

Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) for details.