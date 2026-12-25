import { artistKey } from './concerts';

export const TRACKED_CITIES = [
  'Berlin',
  'Amsterdam',
  'London',
  'Milan',
] as const;
export type TrackedCity = (typeof TRACKED_CITIES)[number];

/** Each tracked city prints on its own poster stock; other places stay plain. */
export function cityStock(city: string): string | undefined {
  const key = artistKey(city);
  return TRACKED_CITIES.some((name) => artistKey(name) === key)
    ? key
    : undefined;
}
