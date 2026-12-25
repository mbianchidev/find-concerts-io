import { parseConcertDate } from './imports';

// English, German, Dutch, and Italian, in the short and long forms venues print.
const MONTHS = [
  'jan|januar|januari|january|gen|gennaio',
  'feb|februar|februari|february|febbraio',
  'mar|mär|mrz|märz|mrt|maart|march|marzo',
  'apr|april|aprile',
  'mai|mei|may|mag|maggio',
  'jun|juni|june|giu|giugno',
  'jul|juli|july|lug|luglio',
  'aug|august|augustus|ago|agosto',
  'sep|sept|september|set|settembre',
  'okt|oktober|oct|october|ott|ottobre',
  'nov|november|novembre',
  'dez|dezember|dec|december|dic|dicembre',
].map((names) => new RegExp(`^(?:${names})$`, 'i'));

// Sunday first, matching Date.getUTCDay().
const WEEKDAYS = [
  /^(?:sun|sonntag|so$|zo|dom)/i,
  /^(?:mon|mo$|ma$|maandag|lun)/i,
  /^(?:tue|di$|die|din|mar)/i,
  /^(?:wed|mi$|mit|wo|mer)/i,
  /^(?:thu|don|do$|gio)/i,
  /^(?:fr|vr|ven)/i,
  /^(?:sat|sa$|sam|za|sab)/i,
];

/** A yearless entry this far ahead is a finished show the venue left online. */
const MAX_YEARLESS_DAYS = 330;
const DAY_MS = 24 * 60 * 60 * 1000;

const day = (year: number, month: number, date: number) =>
  parseConcertDate(
    [year, String(month).padStart(2, '0'), String(date).padStart(2, '0')].join(
      '-'
    )
  ).datetime;

const monthNumber = (name: string) =>
  MONTHS.findIndex((names) => names.test(name)) + 1;

function resolveYear(
  month: number,
  date: number,
  written: string | undefined,
  before: string,
  now: Date
): string | null {
  const thisYear = now.getUTCFullYear();
  if (written) {
    const year = Number(written) + (written.length === 2 ? 2000 : 0);
    // "16 Jan 20 Uhr" names an hour, not a year.
    if (written.length === 4 || Math.abs(year - thisYear) <= 3)
      return day(year, month, date);
  }
  const word = /(\p{L}{2,})\P{L}*$/u.exec(before)?.[1] || '';
  const weekday = WEEKDAYS.findIndex((names) => names.test(word));
  const today = now.toISOString().slice(0, 10);
  for (const year of [thisYear, thisYear + 1]) {
    const value = day(year, month, date);
    if (!value || value < today) continue;
    if (weekday >= 0) {
      if (new Date(`${value}T12:00:00Z`).getUTCDay() === weekday) return value;
      continue;
    }
    return Date.parse(value) - now.getTime() <= MAX_YEARLESS_DAYS * DAY_MS
      ? value
      : null;
  }
  return null;
}

/**
 * Reads the first date in a programme line. Without a year, the weekday has to
 * confirm it; without either, only the coming months are accepted.
 */
export function programmeDate(value: string, now: Date): string | null {
  const iso =
    /(?<!\d)(20\d{2})([-/]?)(\d{2})\2(\d{2})(?=\D|\d{4}(?!\d)|$)/.exec(value);
  if (iso) {
    const date = day(Number(iso[1]), Number(iso[3]), Number(iso[4]));
    if (date) return date;
  }
  const numeric = /(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/.exec(
    value
  );
  if (numeric)
    return resolveYear(
      Number(numeric[2]),
      Number(numeric[1]),
      numeric[3],
      value.slice(0, numeric.index),
      now
    );
  for (const match of value.matchAll(
    /(?<!\d)(\d{1,2})(?:\s*(?:st|nd|rd|th)\b)?(?:\s*(?:&|\+|and|en|und|e|-|–)\s*\d{1,2}(?:\s*(?:st|nd|rd|th)\b)?)?[\s.,]*(\p{L}{3,})\.?,?(?:\s*'?(\d{4}|\d{2})(?![\d:.]))?/giu
  )) {
    const month = monthNumber(match[2]);
    if (month)
      return resolveYear(
        month,
        Number(match[1]),
        match[3],
        value.slice(0, match.index),
        now
      );
  }
  for (const match of value.matchAll(
    /(\p{L}{3,})\.?\s+(\d{1,2})(?:\s*(?:st|nd|rd|th)\b)?(?!\d)(?:,?\s*(20\d{2}))?/giu
  )) {
    const month = monthNumber(match[1]);
    if (month)
      return resolveYear(
        month,
        Number(match[2]),
        match[3],
        value.slice(0, match.index),
        now
      );
  }
  const short = /(?<![\d.])(\d{1,2})\s*\.\s*(\d{1,2})(?!\d)/.exec(value);
  return short
    ? resolveYear(
        Number(short[2]),
        Number(short[1]),
        undefined,
        value.slice(0, short.index),
        now
      )
    : null;
}

const CLOCK =
  '(?<![\\d.:/])(\\d{1,2})(?:[:.](\\d{2})(?![.\\d])\\s*(am|pm)?|\\s*(am|pm|h|uhr|uur)\\b)';
const START = '(?:beginn?|starts?|show|inizio|aanvang)';

/** Prefers the published start over doors; a lone time is taken as it is. */
export function programmeTime(value: string): string | undefined {
  const match = [
    new RegExp(`\\b${START}\\b\\D{0,12}?${CLOCK}`, 'i'),
    new RegExp(`${CLOCK}\\s*${START}\\b`, 'i'),
    new RegExp(CLOCK, 'i'),
  ]
    .map((pattern) => pattern.exec(value))
    .find(Boolean);
  if (!match) return undefined;
  const half = (match[3] || match[4] || '').toLowerCase();
  const minutes = match[2] || '00';
  let hour = Number(match[1]);
  if (/^[ap]m$/.test(half)) {
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (half === 'pm' ? 12 : 0);
  } else if (/^[5-9]$/.test(match[1])) {
    // "Doors 7.15" means the evening.
    hour += 12;
  }
  if (hour > 23 || Number(minutes) > 59) return undefined;
  // Midnight is the placeholder programme systems store for "no time yet".
  return hour || Number(minutes)
    ? `${String(hour).padStart(2, '0')}:${minutes}`
    : undefined;
}

/** Turns an instant into the calendar day and clock time at the venue. */
export function venueClock(
  instant: string,
  timeZone: string
): { date: string; time: string } | null {
  const moment = new Date(instant);
  if (!Number.isFinite(moment.getTime())) return null;
  const [date, time] = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(moment)
    .split(' ');
  return { date, time };
}
