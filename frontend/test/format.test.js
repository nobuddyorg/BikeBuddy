import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cutText,
  formatBytes,
  formatClock,
  formatChange,
  formatCount,
  formatDate,
  formatDateRange,
  formatDay,
  formatDistance,
  formatElevation,
  formatDuration,
  formatPercent,
  formatSpeed,
  initials,
} from '../src/lib/format.js';

const EN = 'en-GB';
const DE = 'de-DE';

describe('formatDate', () => {
  it('formats an ISO date as D MMM YYYY', () => {
    expect(formatDate('2026-03-09T10:00:00Z', EN)).toBe('9 Mar 2026');
  });

  it('follows the given locale', () => {
    expect(formatDate('2026-03-09T10:00:00Z', DE)).toBe('9. März 2026');
  });

  it('returns an em dash for empty input', () => {
    expect(formatDate('', EN)).toBe('—');
    expect(formatDate(null, EN)).toBe('—');
  });
});

describe('the formats a list of rides needs for every row', () => {
  afterEach(() => vi.restoreAllMocks());

  it('are made once for a locale', () => {
    const [dates, numbers] = ['DateTimeFormat', 'NumberFormat'].map((name) => {
      const Format = Intl[name];
      return vi.spyOn(Intl, name).mockImplementation(function create(...options) {
        return new Format(...options);
      });
    });

    const rows = [12, 14].map((number) => [
      formatDate(`2026-03-${number}T10:00:00Z`, 'en-NZ'),
      formatDistance(number, 'en-NZ'),
    ]);

    expect(rows).toEqual([
      ['12 Mar 2026', '12 km'],
      ['14 Mar 2026', '14 km'],
    ]);
    expect(dates).toHaveBeenCalledTimes(1);
    expect(numbers).toHaveBeenCalledTimes(1);
  });
});

describe('formatDateRange', () => {
  // The spaces round the dash are thin ones in some versions of the locale data.
  const range = (from, to, locale) =>
    formatDateRange({ from, to }, locale).replace(/\s*–\s*/, ' – ');

  it('says only once what both days have in common', () => {
    expect(range('2026-06-12T10:00:00Z', '2026-06-18T10:00:00Z', EN)).toBe('12 – 18 Jun 2026');
    expect(range('2025-12-30T10:00:00Z', '2026-01-02T10:00:00Z', DE)).toBe(
      '30. Dez. 2025 – 2. Jan. 2026',
    );
  });

  it('is one date for one day', () => {
    expect(range('2026-06-12T08:00:00Z', '2026-06-12T10:00:00Z', EN)).toBe('12 Jun 2026');
  });
});

describe('formatCount', () => {
  it('groups digits the way the locale does', () => {
    expect(formatCount(12345, EN)).toBe('12,345');
    expect(formatCount(12345, DE)).toBe('12.345');
  });
});

describe('formatBytes', () => {
  const MEGABYTE = 1024 * 1024;

  it('shows megabytes, with a decimal only where there is one', () => {
    expect(formatBytes(0, EN)).toBe('0 MB');
    expect(formatBytes(250 * MEGABYTE, EN)).toBe('250 MB');
    expect(formatBytes(12.34 * MEGABYTE, EN)).toBe('12.3 MB');
    expect(formatBytes(1023 * MEGABYTE, EN)).toBe('1,023 MB');
  });

  it('shows gigabytes from one on', () => {
    expect(formatBytes(1024 * MEGABYTE, EN)).toBe('1 GB');
    expect(formatBytes(1.26 * 1024 * MEGABYTE, EN)).toBe('1.3 GB');
  });

  it('follows the locale', () => {
    expect(formatBytes(12.34 * MEGABYTE, DE)).toBe('12,3 MB');
    expect(formatBytes(5 * 1024 * MEGABYTE, 'fr-FR').replace(/\s/, ' ')).toBe('5 Go');
  });
});

describe('formatPercent', () => {
  it('turns a fraction into the locale’s percentage', () => {
    expect(formatPercent(0.75, EN)).toBe('75%');
    expect(formatPercent(0.75, DE)).toBe('75\u00a0%');
  });
});

describe('formatDistance', () => {
  it('shows one decimal below 10 km', () => {
    expect(formatDistance(4.25, EN)).toBe('4.3 km');
    expect(formatDistance(9.94, EN)).toBe('9.9 km');
  });

  it('rounds to whole km at 10 km and above', () => {
    expect(formatDistance(10, EN)).toBe('10 km');
    expect(formatDistance(42.6, EN)).toBe('43 km');
  });

  it('uses the locale’s decimal and group separators', () => {
    expect(formatDistance(4.25, DE)).toBe('4,3 km');
    expect(formatDistance(12345, DE)).toBe('12.345 km');
  });

  it('returns an em dash for non-numbers', () => {
    expect(formatDistance(undefined, EN)).toBe('—');
    expect(formatDistance('5', EN)).toBe('—');
  });
});

describe('formatElevation', () => {
  it('rounds to the nearest metre', () => {
    expect(formatElevation(340.6, EN)).toBe('341 m');
  });

  it('groups thousands the way the locale does', () => {
    expect(formatElevation(1340.4, DE)).toBe('1.340 m');
  });

  it('returns an em dash for null (unknown, not zero)', () => {
    expect(formatElevation(null, EN)).toBe('—');
  });
});

describe('formatDuration', () => {
  // Intl may put a no-break space between number and unit; only the words matter here.
  const duration = (seconds, locale) => formatDuration(seconds, locale).replace(/\s/gu, ' ');

  it('formats under an hour as minutes only', () => {
    expect(duration(45 * 60, EN)).toBe('45 mins');
  });

  it('formats an hour or more as hours and minutes', () => {
    expect(duration(2 * 3600 + 15 * 60, EN)).toBe('2 hrs 15 mins');
  });

  it('abbreviates both units alike and joins them without a comma (#783)', () => {
    expect(duration(3600 + 59 * 60, DE)).toBe('1 Std. 59 Min.');
    expect(duration(2 * 3600 + 15 * 60, 'fr-FR')).toBe('2 h 15 min');
  });

  it('rounds to the nearest minute', () => {
    expect(duration(90, EN)).toBe('2 mins'); // 1.5 min rounds up
  });

  it('returns an em dash for null (unknown, not zero)', () => {
    expect(formatDuration(null, EN)).toBe('—');
  });
});

describe('formatSpeed', () => {
  it('shows one decimal place', () => {
    expect(formatSpeed(21.46, EN)).toBe('21.5 km/h');
    expect(formatSpeed(21, EN)).toBe('21.0 km/h');
  });

  it('uses the locale’s decimal separator', () => {
    expect(formatSpeed(21.46, DE)).toBe('21,5 km/h');
  });

  it('returns an em dash for null (unknown, not zero)', () => {
    expect(formatSpeed(null, EN)).toBe('—');
  });
});

describe('initials', () => {
  it('uses first + last word of a display name', () => {
    expect(initials('Ada Lovelace')).toBe('AL');
  });

  it('uses the first letter for a single word', () => {
    expect(initials('Ada')).toBe('A');
  });

  it('falls back to the email local part', () => {
    expect(initials('ada.lovelace@example.com')).toBe('A');
  });

  it('returns ? when empty', () => {
    expect(initials('')).toBe('?');
    expect(initials('   ')).toBe('?');
  });
});

describe('cutText', () => {
  it('leaves a text that fits', () => {
    expect(cutText('Alps', 4)).toBe('Alps');
    expect(cutText('', 4)).toBe('');
  });

  it('cuts a longer one to the length', () => {
    expect(cutText('Dolomites', 4)).toBe('Dolo');
  });

  it.each(['🏍️', '🇫🇷', '👨‍👩‍👧', 'e\u0301'])('never cuts %s in half', (character) => {
    const text = `Alps${character}!`;
    const whole = 4 + character.length;

    expect(cutText(text, whole)).toBe(`Alps${character}`);
    for (let length = 4; length < whole; length++) expect(cutText(text, length)).toBe('Alps');
  });
});

describe('formatChange', () => {
  const kilometres = (km) => `${Math.round(km)} km`;

  it('says how much more or less it is', () => {
    expect(formatChange(5.4, kilometres)).toBe('+5 km');
    expect(formatChange(-12, kilometres)).toBe('−12 km');
  });

  it('has no sign where nothing is left of it', () => {
    expect(formatChange(0.4, kilometres)).toBe('0 km');
    expect(formatChange(-0.4, kilometres)).toBe('0 km');
  });
});

describe('times and days', () => {
  it('are written as on the spot, also after midnight', () => {
    expect([545, 0, 1439, 1440, 1505].map(formatClock)).toEqual([
      '09:05',
      '00:00',
      '23:59',
      '00:00',
      '01:05',
    ]);
    expect(formatDay('2027-06-04', 'en-GB')).toBe('Fri 4 Jun');
  });
});
