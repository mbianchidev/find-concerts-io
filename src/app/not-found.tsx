import Link from 'next/link';
import { STATIC_SITE } from '@/lib/site';

export default function NotFound() {
  return (
    <main className="container" id="main" tabIndex={-1}>
      <div className="page-intro">
        <h1>This gig is not here</h1>
        <p className="intro-copy">
          {STATIC_SITE
            ? 'It may have been moved, cancelled, or taken off the venue programme.'
            : 'It may no longer be available, or you may need to sign in to the account that owns it.'}
        </p>
        <div className="detail-actions">
          <Link className="button" href="/">
            See all gigs
          </Link>
          {!STATIC_SITE && (
            <Link className="button button-outline" href="/account">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
