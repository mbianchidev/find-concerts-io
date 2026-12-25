'use client';

import {
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import type { SearchFilters } from '@/types';
import {
  applyChoice,
  filterChoice,
  isEmptyChoice,
  MAX_NAME_LENGTH,
  MAX_SAVED_FILTERS,
  sameChoice,
  sameName,
  SAVED_FILTERS_KEY,
  savedFiltersSchema,
  suggestName,
  withFilter,
  type SavedFilter,
} from '@/lib/saved-filters';
import Icon from './Icon';

const CHANGED = 'concerts-filters-changed';

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(CHANGED, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(CHANGED, listener);
  };
}

function snapshot(): string {
  try {
    return localStorage.getItem(SAVED_FILTERS_KEY) || '[]';
  } catch {
    return '!unreadable-storage';
  }
}

export default function SavedFilters({
  filters,
  venueName,
  onApply,
}: {
  filters: SearchFilters;
  venueName?: string;
  onApply: (filters: SearchFilters) => void;
}) {
  const id = useId();
  const section = useRef<HTMLElement>(null);
  const [name, setName] = useState<string>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const stored = useSyncExternalStore(subscribe, snapshot, () => '[]');
  const saved = useMemo<SavedFilter[] | undefined>(() => {
    try {
      return savedFiltersSchema.parse(JSON.parse(stored));
    } catch (cause) {
      console.error('Saved filters could not be read', cause);
      return undefined;
    }
  }, [stored]);
  const choice = filterChoice(filters);
  const known = saved?.some((entry) => sameChoice(entry, choice));
  const canSave = !!saved && !known && !isEmptyChoice(choice);

  if (!saved?.length && !canSave && saved) return null;

  const store = (next: SavedFilter[], done: string) => {
    try {
      localStorage.setItem(SAVED_FILTERS_KEY, JSON.stringify(next));
    } catch (cause) {
      console.error('Saved filters could not be stored', cause);
      setError(
        'The change was not saved. Allow browser storage for this site and try again.'
      );
      return;
    }
    setError('');
    setMessage(done);
    setName(undefined);
    // The button that had the focus is gone after this change.
    section.current?.focus();
    window.dispatchEvent(new Event(CHANGED));
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const label = name?.trim();
    if (!label || !saved) return;
    const next = withFilter(saved, { name: label, ...choice });
    if (next.length > MAX_SAVED_FILTERS) {
      setError(
        `You can keep ${MAX_SAVED_FILTERS} saved filters. Remove one first.`
      );
      return;
    }
    store(next, `Saved "${label}".`);
  };
  const replaces = !!name && saved?.some((entry) => sameName(entry.name, name));

  return (
    <section
      className="saved-filters"
      aria-labelledby={`${id}-title`}
      ref={section}
      tabIndex={-1}
    >
      <h2 id={`${id}-title`}>Saved filters</h2>
      {!saved && (
        <p role="alert">
          Your saved filters could not be read, so they were left alone. Check
          that this site may use browser storage.
        </p>
      )}
      {!!saved?.length && (
        <ul>
          {saved.map((entry) => (
            <li key={entry.name}>
              <button
                type="button"
                className="chip"
                aria-pressed={sameChoice(entry, choice)}
                onClick={() => onApply(applyChoice(entry))}
              >
                {entry.name}
              </button>
              <button
                type="button"
                className="chip saved-filter-remove"
                aria-label={`Remove saved filter ${entry.name}`}
                onClick={() =>
                  store(
                    saved.filter((other) => other !== entry),
                    `Removed "${entry.name}".`
                  )
                }
              >
                <Icon name="close" width={16} height={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {canSave && name === undefined && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setMessage('');
            setError('');
            setName(suggestName(choice, venueName));
          }}
        >
          Save these filters
        </button>
      )}
      {canSave && name !== undefined && (
        <form
          onSubmit={save}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            setName(undefined);
            section.current?.focus();
          }}
        >
          <label htmlFor={`${id}-name`}>Name</label>
          <input
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={MAX_NAME_LENGTH}
            required
            autoFocus
            onFocus={(event) => event.target.select()}
          />
          <button className="button" type="submit">
            {replaces ? 'Replace' : 'Save'}
          </button>
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setName(undefined);
              section.current?.focus();
            }}
          >
            Cancel
          </button>
        </form>
      )}
      <p className="sr-only" role="status">
        {message}
      </p>
      {error && (
        <p className="saved-filters-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
