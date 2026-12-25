'use client';

import { useEffect } from 'react';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Concert page failed', {
      digest: error.digest,
      name: error.name,
    });
  }, [error]);
  return (
    <main className="container" id="main" tabIndex={-1}>
      <div className="page-intro">
        <h1>This page did not load</h1>
        <p className="intro-copy">
          Try again. If it keeps failing, the server logs have the details.
        </p>
        <button className="button" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
