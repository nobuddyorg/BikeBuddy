import { describe, it, expect } from 'vitest';

import { hoursIn } from '../src/lib/bookingTimes.js';
import { foldText } from '../src/lib/foldText.js';

/** As on a clock, to be read in a test. */
const clock = (minute) => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;
const read = (text) =>
  Object.fromEntries(
    Object.entries(hoursIn(foldText(text))).map(([key, minute]) => [key, clock(minute)]),
  );

describe('how a time is written', () => {
  it.each([
    ['15:00', '15:00'],
    ['7:05', '7:05'],
    ['15h30', '15:30'],
    ['15h', '15:00'],
    ['15 h', '15:00'],
    ['15 h 30', '15:30'],
    ['15 Uhr', '15:00'],
    ['15.30 Uhr', '15:30'],
    ['15 uur', '15:00'],
    ['15 hrs', '15:00'],
    ['15 hours', '15:00'],
    ['15 horas', '15:00'],
    ['15 heures', '15:00'],
    ['15 ore', '15:00'],
    ['3 pm', '15:00'],
    ['3 p.m.', '15:00'],
    ['3:15PM', '15:15'],
    ['3 am', '3:00'],
    ['3 a.m.', '3:00'],
    ['12 am', '0:00'],
    ['12:30 pm', '12:30'],
    ['15:00 pm', '15:00'],
    ['15:00 am', '15:00'],
    ['12 horas', '12:00'],
    ['15:59', '15:59'],
    ['15:00, 20 €', '15:00'],
    ['24:00', '0:00'],
    ['0:00', '0:00'],
    ['15: 30', '15:30'],
  ])('reads "%s"', (text, time) => {
    expect(read(text)).toEqual({ alone: time });
  });

  it.each([
    '15',
    '15.30',
    '25:00',
    '15:60',
    '115:00',
    '1.15:00',
    '1,15:00',
    '/15:00',
    ':15:00',
    '15:000',
    '15 people',
    '15:00x',
    '3 pmx',
    '15:00 €',
    '15:00€',
    '15:00 EUR',
    '15:00 CHF',
    '15:00 USD',
    '15:00 GBP',
    '15:00 $',
    '15:00 £',
    '15:00 %',
  ])('takes "%s" for no time', (text) => {
    expect(read(text)).toEqual({});
  });

  it.each(['noon', 'midday', 'mittags', 'mediodía', 'midi', 'mezzogiorno', 'meio-dia'])(
    'knows "%s"',
    (word) => {
      expect(read(`until ${word}, ${word}`)).toEqual({ until: '12:00', alone: '12:00' });
      expect(read(`x${word}`)).toEqual({});
    },
  );

  it.each([
    'midnight',
    'Mitternacht',
    'medianoche',
    'minuit',
    'mezzanotte',
    'middernacht',
    'meia-noite',
  ])('knows "%s"', (word) => {
    expect(read(`until ${word}, ${word}`)).toEqual({ until: '0:00', alone: '0:00' });
    expect(read(`x${word}`)).toEqual({});
  });
});

describe('two times', () => {
  it.each([
    '-',
    '–',
    '—',
    'to',
    'and',
    'und',
    'a',
    'a las',
    'y',
    'y las',
    'et',
    'à',
    'alle',
    'alle ore',
    'e le',
    'en',
    'às',
    'e as',
    'until',
    'till',
    'bis',
    'hasta',
    'hasta las',
    'fino alle',
    'tot',
    'até',
    'até às',
  ])('are joined by "%s"', (word) => {
    expect(read(`15:00 ${word} 20:30`)).toEqual({ from: '15:00', until: '20:30' });
  });

  it('need no word for "from", and only one of them has to be a time for sure', () => {
    expect(read('15:00-20:30')).toEqual({ from: '15:00', until: '20:30' });
    expect(read('15 - 20 Uhr')).toEqual({ from: '15:00', until: '20:00' });
    expect(read('15:00 - 20')).toEqual({ from: '15:00', until: '20:00' });
    expect(read('15.00 - 20.30')).toEqual({ from: '15:00', until: '20:30' });
    expect(read('15 - 20')).toEqual({});
    expect(read('15.00 - 20')).toEqual({});
    expect(read('15 - 20.00')).toEqual({});
  });

  it('take the half of the day that is written once', () => {
    expect(read('3 - 10 pm')).toEqual({ from: '15:00', until: '22:00' });
    expect(read('11 - 3 pm')).toEqual({ from: '11:00', until: '15:00' });
    expect(read('7 - 11 am')).toEqual({ from: '7:00', until: '11:00' });
    expect(read('3 pm - 10')).toEqual({ from: '15:00', until: '22:00' });
    expect(read('10 am - 2')).toEqual({ from: '10:00', until: '14:00' });
    expect(read('10 - 2 am')).toEqual({ from: '22:00', until: '2:00' });
    expect(read('10 pm - 2')).toEqual({ from: '22:00', until: '2:00' });
    expect(read('3 pm - 3')).toEqual({ from: '15:00', until: '3:00' });
    expect(read('10 pm - 3 pm')).toEqual({ from: '22:00', until: '15:00' });
    expect(read('11:00 - 6:00')).toEqual({ from: '11:00', until: '6:00' });
    expect(read('11 am - 10 pm')).toEqual({ from: '11:00', until: '22:00' });
    expect(read('1 pm - 12 am')).toEqual({ from: '13:00', until: '0:00' });
  });

  it('are none with other words between them', () => {
    expect(read('15:00 or 20:30')).toEqual({ alone: '15:00' });
    expect(read('15:00 - about 20:30')).toEqual({ alone: '15:00' });
    expect(read('15:00, lunch 12:00 - 14:00')).toEqual({ from: '12:00', until: '14:00' });
  });
});

describe('one time', () => {
  it.each([
    'from',
    'between',
    'after',
    'ab',
    'von',
    'zwischen',
    'desde',
    'desde las',
    'de',
    'a partir de las',
    'entre',
    'entre las',
    'à partir de',
    'dès',
    'dalle',
    'dalle ore',
    'dopo le',
    'tra le',
    'vanaf',
    'van',
    'tussen',
    'das',
    'entre as',
  ])('is the first with "%s" before it', (word) => {
    expect(read(`${word} 15:00`)).toEqual({ from: '15:00' });
  });

  it.each(['xab', 'xfrom', 'xbis', 'xuntil', 'von uns'])(
    'is neither with "%s" before it',
    (word) => {
      expect(read(`${word} 15:00`)).toEqual({ alone: '15:00' });
    },
  );

  it.each([
    'until',
    'till',
    'by',
    'before',
    'no later than',
    'bis',
    'spätestens',
    'hasta',
    'hasta las',
    "jusqu'à",
    'jusqu’à',
    'avant',
    'fino alle',
    'entro le',
    'tot',
    'uiterlijk',
    'até',
    'até às',
    'antes das',
  ])('is the last with "%s" before it', (word) => {
    expect(read(`${word} 11:00`)).toEqual({ until: '11:00' });
  });

  it.each(['a las', 'alle', 'às', 'at', 'um'])('is only a time with "%s" before it', (word) => {
    expect(read(`${word} 15:00`)).toEqual({ alone: '15:00' });
  });

  it('may be a mere number with minutes where a word says what it is', () => {
    expect(read('ab 15.30')).toEqual({ from: '15:30' });
    expect(read('ab 15')).toEqual({});
    expect(read('ab 2 people, from 16:00 on')).toEqual({ from: '16:00' });
    expect(read('ab15:00')).toEqual({ from: '15:00' });
  });

  it('is told apart from others in the same words', () => {
    expect(read('from 15:00, but the bar opens 18:00; until 22:00')).toEqual({
      from: '15:00',
      until: '22:00',
      alone: '18:00',
    });
    expect(read('from 15:00, from 16:00')).toEqual({ from: '15:00', alone: '16:00' });
  });
});
