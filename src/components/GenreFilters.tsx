'use client';

import { GENRES } from '@/lib/concerts';

export default function GenreFilters({
  value,
  onChange,
}: {
  value?: string;
  onChange: (genre?: string) => void;
}) {
  return (
    <div className="chip-row" role="group" aria-label="Filter by genre">
      {[undefined, ...GENRES].map((genre) => (
        <button
          type="button"
          key={genre || 'all'}
          className="chip"
          aria-pressed={value === genre || (!value && !genre)}
          onClick={() => onChange(genre)}
        >
          {genre || 'All genres'}
        </button>
      ))}
    </div>
  );
}
