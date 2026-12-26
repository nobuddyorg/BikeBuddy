import { describe, it, expect } from 'vitest';

import { datesIn } from '../src/lib/bookingDates.js';
import { foldText } from '../src/lib/foldText.js';

const readings = (text, today = '2026-12-25') =>
  datesIn(foldText(text), today).map(({ dayFirst, monthFirst }) => [dayFirst, monthFirst]);
const dates = (text, today) =>
  readings(text, today).map(([dayFirst, monthFirst]) => {
    expect(monthFirst).toBe(dayFirst);
    return dayFirst;
  });

const MONTH_NAMES = {
  en: 'January February March April May June July August September October November December',
  'en, short': 'Jan Feb Mar Apr May Jun Jul Aug Sept Oct Nov Dec',
  de: 'Januar Februar März April Mai Juni Juli August September Oktober November Dezember',
  'de, short': 'Jan Feb Mär Apr Mai Jun Jul Aug Sep Okt Nov Dez',
  'de, Austria': 'Jänner Feber März April Mai Juni Juli August September Oktober November Dezember',
  es: 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre',
  'es, short': 'ene feb mar abr may jun jul ago sept oct nov dic',
  fr: 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre',
  'fr, short': 'janv févr mars avr mai juin juil août sept oct nov déc',
  it: 'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre',
  'it, short': 'gen feb mar apr mag giu lug ago set ott nov dic',
  nl: 'januari februari maart april mei juni juli augustus september oktober november december',
  'nl, short': 'jan feb mrt apr mei jun jul aug sep okt nov dec',
  pt: 'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro',
  'pt, short': 'jan fev mar abr mai jun jul ago set out nov dez',
};

/** Of dates in numbers, with the day before the month. */
const dayFirst = (text) => readings(text).map(([date]) => date);

describe('datesIn', () => {
  it.each(Object.entries(MONTH_NAMES))('knows the months in %s', (_, names) => {
    names.split(' ').forEach((name, index) => {
      const month = String(index + 1).padStart(2, '0');
      expect(dates(`on 4 ${name} 2027.`)).toEqual([`2027-${month}-04`]);
    });
  });

  it.each(['en', 'en, short'])('reads the month first in %s', (key) => {
    MONTH_NAMES[key].split(' ').forEach((name, index) => {
      const month = String(index + 1).padStart(2, '0');
      expect(dates(`on ${name} 4, 2027.`)).toEqual([`2027-${month}-04`]);
    });
  });

  it.each([
    '4 June 2027',
    '4. Juni 2027',
    '4th of June 2027',
    '4 de junio de 2027',
    '4 de junio del 2027',
    '4 June, 2027',
    '04 jun. 2027',
    '4June2027',
    '04th June 2027',
    '4º de junho de 2027',
    'June 4th, 2027',
    'Jun. 4 2027',
    '2027-06-04',
    '2027-06-04T15:00',
  ])('reads "%s"', (text) => {
    expect(dates(text)).toEqual(['2027-06-04']);
  });

  it('knows the ends of numbers', () => {
    expect(dates('1er juin 2027')).toEqual(['2027-06-01']);
    expect(dates('1st June 2027, 2nd June 2027, 3rd June 2027')).toEqual([
      '2027-06-01',
      '2027-06-02',
      '2027-06-03',
    ]);
  });

  it('reads numbers both ways, where there is such a day', () => {
    expect(readings('04/06/2027 04.06.27 4-6-2027')).toEqual(
      Array(3).fill(['2027-06-04', '2027-04-06']),
    );
    expect(readings('25/06/2027')).toEqual([['2027-06-25', '']]);
    expect(readings('06/25/2027')).toEqual([['', '2027-06-25']]);
    expect(readings('45/45/2027 4 June 2027')).toEqual([['2027-06-04', '2027-06-04']]);
  });

  it('takes no other numbers for a date', () => {
    for (const text of [
      '04/06.2027',
      '104/06/2027',
      '4/6/202',
      '4/6/20271',
      'a4/6/2027',
      '2027-06-041',
    ]) {
      expect(readings(text)).toEqual([]);
    }
    expect(dates('4 Junebug 2027, 4 junk 2027, 31 June 2027')).toEqual([]);
  });

  it('takes the next such day where no year is written', () => {
    expect(dates('4 June', '2027-06-03')).toEqual(['2027-06-04']);
    expect(dates('4 June', '2027-06-04')).toEqual(['2027-06-04']);
    expect(dates('4 June', '2027-06-05')).toEqual(['2028-06-04']);
    expect(dates('June 4', '2027-06-05')).toEqual(['2028-06-04']);
    expect(dates('29 February', '2027-01-01')).toEqual(['2028-02-29']);
  });

  it('keeps a year that is written, also one gone by', () => {
    expect(dates('4 June 2025, June 5, 2025')).toEqual(['2025-06-04', '2025-06-05']);
  });

  it.each([
    '4 - 7 June 2027',
    '4-7 June 2027',
    '4–7 June 2027',
    '4 to 7 June 2027',
    '4. bis 7. Juni 2027',
    '4 a 7 de junio de 2027',
    '4 al 7 de junio de 2027',
    '4 au 7 juin 2027',
    '4 até 7 de junho de 2027',
    '4 tot 7 juni 2027',
  ])('reads both days of "%s"', (text) => {
    expect(dates(text)).toEqual(['2027-06-04', '2027-06-07']);
  });

  it('reads two days without a year', () => {
    expect(dates('4 to 7 June', '2027-01-01')).toEqual(['2027-06-04', '2027-06-07']);
  });

  it.each([
    '14.8. - 17.8.2027',
    '14.08. bis 17.08.2027',
    '14.08. bis zum 17.08.27',
    '14. bis zum 17. August 2027',
    '14/08 au 17/08/2027',
    '14/8 al 17/8/2027',
    '14-08 tot 17-08-2027',
    'Sa. 14.08. – Di. 17.08.2027',
    'Sat 14/08 to Tue, 17/08/2027',
  ])('reads both days of "%s", whose year is written once', (text) => {
    expect(dayFirst(text)).toEqual(['2027-08-14', '2027-08-17']);
  });

  it('reads such numbers both ways too', () => {
    const [first] = datesIn('05/06 to 06/06/2027', '2027-01-01');
    expect(first).toMatchObject({ dayFirst: '2027-06-05', monthFirst: '2027-05-06' });
    expect(datesIn('08/14 to 08/17/2027', '2027-01-01')[0]).toMatchObject({
      dayFirst: '',
      monthFirst: '2027-08-14',
    });
  });

  it('takes two numbers for no date where no such day is near', () => {
    expect(dayFirst('4.5. bis 6.7.2027')).toEqual(['2027-07-06']);
    expect(dayFirst('4.5. bis 17/08/2027')).toEqual(['2027-08-17']);
    expect(dayFirst('31.6. bis 2.7.2027')).toEqual(['2027-07-02']);
    expect(dayFirst('4.5. bis 32.13.2027')).toEqual([]);
  });

  it('takes the year of the date that follows, not of today', () => {
    const written = ['30 June', '2 July 2028'];
    expect(dates(written.join(' - '), '2027-01-01')).toEqual(['2028-06-30', '2028-07-02']);
    expect(dates(written.join(', check-out '), '2028-07-01')).toEqual(['2028-06-30', '2028-07-02']);
    expect(dates('30 December - 2 January 2028', '2027-12-31')).toEqual([
      '2027-12-30',
      '2028-01-02',
    ]);
    // On the way: the booking is not for the year to come.
    expect(dates('14 August to 17 August', '2027-08-15')).toEqual(['2027-08-14', '2027-08-17']);
    expect(readings('August 10, 08/14/2027', '2027-08-12')[0][0]).toBe('2027-08-10');
  });

  it('takes the next such day where the date that follows is of something else', () => {
    expect(dates('4 June, paid 3 June 2027', '2027-06-01')).toEqual(['2027-06-04', '2027-06-03']);
    expect(dates('20 May, 1 July 2028', '2027-01-01')).toEqual(['2028-05-20', '2028-07-01']);
    expect(dates('19 May, 1 July 2028', '2027-01-01')).toEqual(['2027-05-19', '2028-07-01']);
    expect(dates('1 July, 1 July 2028', '2027-01-01')).toEqual(['2028-07-01', '2028-07-01']);
  });

  it('tells where each stands', () => {
    const text = 'from 4 June 2027 on';
    const [{ index, end }] = datesIn(foldText(text), '2026-12-25');
    expect(text.slice(index, end)).toBe('4 June 2027');
  });
});
