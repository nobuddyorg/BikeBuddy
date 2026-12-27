// @ts-check

const UNKNOWN = '—';
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
// Below this, a distance keeps one decimal; a short ride's tenths matter.
const WHOLE_KILOMETRES_FROM = 10;
const BYTES_PER_KILOBYTE = 1024;

/** @type {Map<string, Intl.NumberFormat>} */
const unitFormats = new Map();
/** @type {Map<string, Intl.DateTimeFormat>} */
const dateFormats = new Map();

/**
 * Making one costs forty times as much as using it, and a list of rides needs it for every row.
 *
 * @template Format
 * @param {Map<string, Format>} formats @param {string} key @param {() => Format} create
 */
function keptFormat(formats, key, create) {
  const format = formats.get(key) ?? create();
  formats.set(key, format);
  return format;
}

/** @param {{ locale: string, unit: string, fractionDigits: number }} options */
const unitFormat = ({ locale, unit, fractionDigits }) =>
  keptFormat(
    unitFormats,
    [locale, unit, fractionDigits].join(),
    () =>
      new Intl.NumberFormat(locale, {
        style: 'unit',
        unit,
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      }),
  );

/** @type {Intl.DateTimeFormatOptions} */
const DATE_PARTS = { day: 'numeric', month: 'short', year: 'numeric' };

export function formatDate(iso, locale) {
  if (!iso) return UNKNOWN;
  const format = keptFormat(dateFormats, locale, () => new Intl.DateTimeFormat(locale, DATE_PARTS));
  return format.format(new Date(iso));
}

/** Says only once what both have in common. @param {{ from: string, to: string }} days */
export const formatDateRange = ({ from, to }, locale) =>
  new Intl.DateTimeFormat(locale, DATE_PARTS).formatRange(new Date(from), new Date(to));

/** The clock at the place, also past midnight. @param {number} minute */
export const formatClock = (minute) =>
  [Math.floor((minute % MINUTES_PER_DAY) / MINUTES_PER_HOUR), minute % MINUTES_PER_HOUR]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');

/** "Fri 4 Jun", for a day as text. @param {string} date @param {string} locale */
export const formatDay = (date, locale) =>
  new Date(date).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

export function formatCount(count, locale) {
  return new Intl.NumberFormat(locale).format(count);
}

/** "96.50 EUR", and "96 EUR" without cents. @param {{ amount: number, currency: string }} money @param {string} locale */
export function formatMoney({ amount, currency }, locale) {
  const minimumFractionDigits = Number.isInteger(amount) ? 0 : 2;
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits }).format(amount)} ${currency}`;
}

export function formatPercent(fraction, locale) {
  return new Intl.NumberFormat(locale, { style: 'percent' }).format(fraction);
}

export function formatDistance(kilometres, locale) {
  if (typeof kilometres !== 'number') return UNKNOWN;
  const fractionDigits = kilometres < WHOLE_KILOMETRES_FROM ? 1 : 0;
  return unitFormat({ locale, unit: 'kilometer', fractionDigits }).format(kilometres);
}

/** @type {Record<string, string>} */
const SIGNS = { 1: '+', '-1': '−' };

/**
 * How much more or less, as "+5 km" or "−12 min"; what rounds to nothing has no sign.
 *
 * @param {number} change @param {(size: number) => string} format of a number that is not negative
 */
export function formatChange(change, format) {
  const size = format(Math.abs(change));
  if (size === format(0)) return size;
  return `${SIGNS[Math.sign(change)]}${size}`;
}

// Not a number (e.g. a GPX with no <ele>) means unknown, which is not zero.
export function formatElevation(metres, locale) {
  if (typeof metres !== 'number') return UNKNOWN;
  return unitFormat({ locale, unit: 'meter', fractionDigits: 0 }).format(metres);
}

// Short units for both parts, joined by a space: narrow ones mix "1h" with "59 Min." in German, and
// a list format adds a comma there ("1h, 59 Min.").
export function formatDuration(seconds, locale) {
  if (typeof seconds !== 'number') return UNKNOWN;
  const totalMinutes = Math.round(seconds / SECONDS_PER_MINUTE);
  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  const format = (unit, value) => unitFormat({ locale, unit, fractionDigits: 0 }).format(value);
  if (hours === 0) return format('minute', minutes);
  return `${format('hour', hours)} ${format('minute', minutes)}`;
}

/** @param {number} bytes @param {string} locale */
export function formatBytes(bytes, locale) {
  const megabytes = bytes / BYTES_PER_KILOBYTE ** 2;
  const inGigabytes = megabytes >= BYTES_PER_KILOBYTE;
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: inGigabytes ? 'gigabyte' : 'megabyte',
    maximumFractionDigits: 1,
  }).format(inGigabytes ? megabytes / BYTES_PER_KILOBYTE : megabytes);
}

export function formatSpeed(kilometresPerHour, locale) {
  if (typeof kilometresPerHour !== 'number') return UNKNOWN;
  return unitFormat({ locale, unit: 'kilometer-per-hour', fractionDigits: 1 }).format(
    kilometresPerHour,
  );
}

export function initials(nameOrEmail) {
  const words = (nameOrEmail || '').split('@')[0].split(/\s/).filter(Boolean);
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? words[0][0] : words[0][0] + words[words.length - 1][0];
  return letters.toUpperCase();
}

const CHARACTERS = new Intl.Segmenter();

/** At most so many of what `String.length` counts, and no emoji in half. @param {string} text @param {number} length */
export function cutText(text, length) {
  // Taking a text apart costs more than its length says, and a GPX file has a million short ones.
  if (text.length <= length) return text;
  const cut = /** @type {Intl.SegmentData} */ (CHARACTERS.segment(text).containing(length));
  return text.slice(0, cut.index);
}
