'use client';

import { artistKey, GENRES, genreList } from '@/lib/concerts';

export default function GenreFilters({
  value,
  onChange,
}: {
  value?: string;
  onChange: (genre?: string) => void;
}) {
  const wanted = new Set(genreList(value).map(artistKey));
  const chosen = GENRES.filter((genre) => wanted.has(artistKey(genre)));
  return (
    <div className="chip-row" role="group" aria-label="Filter by genre">
      <button
        type="button"
        className="chip"
        aria-pressed={!wanted.size}
        onClick={() => onChange(undefined)}
      >
        All genres
      </button>
      {GENRES.map((genre) => {
        const pressed = chosen.includes(genre);
        return (
          <button
            type="button"
            key={genre}
            className="chip"
            aria-pressed={pressed}
            onClick={() =>
              onChange(
                GENRES.filter((entry) =>
                  entry === genre ? !pressed : chosen.includes(entry)
                ).join(',') || undefined
              )
            }
          >
            {genre}
          </button>
        );
      })}
    </div>
  );
}
