import { PageIntro } from '@/components/Ui';

export const metadata = {
  title: 'Privacy and data',
  robots: { index: false, follow: true },
};

export default function PrivacyPage() {
  return (
    <main className="container" id="main" tabIndex={-1}>
      <PageIntro title="Privacy and data">
        <p>
          This is a plain list of gigs. It has no accounts, no analytics, and no
          cookies.
        </p>
      </PageIntro>
      <div className="panel prose">
        <h2>What stays in your browser</h2>
        <p>
          Gigs you save, bands and venues you follow, saved filters, and your
          light or dark choice are kept in this browser&apos;s local storage.
          They are never sent anywhere. Clearing site data removes them.
        </p>
        <h2>What other services see</h2>
        <p>
          The site is hosted on GitHub Pages, which receives your IP address and
          normal request information. Fonts and gig pictures are served from the
          same place, so opening a listing does not contact the venue.
        </p>
        <p>
          A venue map loads from OpenStreetMap only when you ask for it. Links
          to venues, calendars, and maps open those websites, and their own
          privacy rules apply there.
        </p>
        <h2>Corrections</h2>
        <p>
          Listings come from public venue programmes and gig calendars. If one
          is wrong or should not be here,{' '}
          <a
            href="https://github.com/synctune-music/find-concerts-io/issues"
            target="_blank"
            rel="noopener noreferrer"
          >
            open an issue on GitHub
          </a>
          .
        </p>
      </div>
    </main>
  );
}
