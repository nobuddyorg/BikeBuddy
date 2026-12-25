import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { readBooking } from '../src/lib/bookingText.js';
import { takesLessThan } from './duration.js';

const TODAY = '2026-12-25';
const read = (text) => readBooking(text, { today: TODAY });
const foundIn = (text) => read(text).found;

const ENGLISH_MAIL = `Your booking is confirmed

Hotel am Beispielsee
Check-in
Fri, Jun 4
3:00 PM - 10 PM
Checkout
Sun, Jun 6
11:00 AM

Address: Beispielweg 1, 12345 Musterstadt
Phone: +49 0000 / 123-45
Manage it at https://booking.example/r/1.
Free cancellation until 1 June 2027 18:00`;

describe('readBooking', () => {
  it('reads a whole confirmation', () => {
    expect(read(ENGLISH_MAIL)).toEqual({
      found: {
        name: 'Hotel am Beispielsee',
        address: 'Beispielweg 1, 12345 Musterstadt',
        phone: '+49 0000 / 123-45',
        website: 'https://booking.example/r/1',
        bookedFrom: '2027-06-04',
        bookedNights: 2,
        checkInFromMinute: 900,
        checkInUntilMinute: 1320,
        checkOutUntilMinute: 660,
      },
      unclear: {},
      isShortened: false,
    });
  });

  it.each([
    [
      'en',
      'Check-in Friday, 4 June 2027 (15:00 - 20:30). Check-out Sunday, 6 June 2027 until 11:00',
    ],
    [
      'de',
      'Anreise: Fr., 4. Juni 2027, ab 15 Uhr bis 20.30 Uhr. Abreise: So., 6. Juni 2027, bis 11 Uhr',
    ],
    [
      'es',
      'Entrada: viernes, 4 de junio de 2027, desde las 15:00 hasta las 20:30. Salida: domingo, 6 de junio de 2027, hasta las 11:00',
    ],
    [
      'fr',
      'Arrivée vendredi 4 juin 2027 de 15h00 à 20h30\nDépart dimanche 6 juin 2027 avant 11h00',
    ],
    [
      'it',
      'Arrivo: venerdì 4 giugno 2027, dalle 15:00 alle 20:30. Partenza: domenica 6 giugno 2027, entro le 11:00',
    ],
    [
      'nl',
      'Inchecken: vrijdag 4 juni 2027, van 15.00 tot 20.30 uur. Uitchecken: zondag 6 juni 2027, tot 11.00 uur',
    ],
    [
      'pt',
      'Chegada: sexta-feira, 4 de junho de 2027, das 15h00 às 20h30. Partida: domingo, 6 de junho de 2027, até às 11h00',
    ],
  ])('reads arrival and departure in %s', (_, text) => {
    expect(read(text)).toEqual({
      found: {
        bookedFrom: '2027-06-04',
        bookedNights: 2,
        checkInFromMinute: 900,
        checkInUntilMinute: 1230,
        checkOutUntilMinute: 660,
      },
      unclear: {},
      isShortened: false,
    });
  });

  it.each([
    ['Check-in dalle 14:00 alle 22:00', 840, 1320],
    ['Inchecken vanaf 15.00 tot 23.00 uur', 900, 1380],
    ['Entrada: a partir de las 16:00', 960, undefined],
    ['Entrada: a partir das 16h', 960, undefined],
    ['Check-in: 14:00', 840, undefined],
    ['Check-in bis 21 Uhr', undefined, 1260],
  ])('reads the hours in "%s"', (text, from, until) => {
    const { checkInFromMinute, checkInUntilMinute } = foundIn(text);
    expect([checkInFromMinute, checkInUntilMinute]).toEqual([from, until]);
  });

  it('takes a time of leaving as the latest one, however it is said', () => {
    expect(foundIn('Check-out: 7:00 - 11:00').checkOutUntilMinute).toBe(660);
    expect(foundIn('Check-out 10:30').checkOutUntilMinute).toBe(630);
    expect(foundIn('Check-out from 8:00').checkOutUntilMinute).toBe(480);
  });

  it('finds nothing in a recipe or in no text', () => {
    const recipe =
      'Mix 200 g of flour with 2 eggs, add 2.50 dl of milk and bake it for 30 minutes at 180 degrees.';
    for (const text of [recipe, '']) {
      expect(read(text)).toStrictEqual({ found: {}, unclear: {}, isShortened: false });
    }
  });

  describe('what a time or date is about', () => {
    it.each([
      'check-in',
      'Checkin',
      'Check in',
      'Arrival',
      'Anreise',
      'Ankunft',
      'Einchecken',
      'Entrada',
      'Llegada',
      'Arrivée',
      'Arrivo',
      'Inchecken',
      'Aankomst',
      'Chegada',
    ])('"%s" is arriving', (word) => {
      expect(foundIn(`${word} 15:00`)).toEqual({ checkInFromMinute: 900 });
    });

    it.each([
      'Check-out',
      'Checkout',
      'Check out',
      'Departure',
      'Abreise',
      'Auschecken',
      'Salida',
      'Départ',
      'Partenza',
      'Uitchecken',
      'Vertrek',
      'Saída',
      'Partida',
    ])('"%s" is leaving', (word) => {
      expect(foundIn(`${word} 11:00`)).toEqual({ checkOutUntilMinute: 660 });
    });

    it.each([
      'cancel',
      'cancellation',
      'Storno',
      'Stornierung',
      'stornieren',
      'cancelación',
      'annulation',
      'annuler',
      'cancellazione',
      'annullamento',
      'annulering',
      'annuleren',
      'cancelamento',
      'Price',
      'Preis',
      'precio',
      'prix',
      'prezzo',
      'prijs',
      'preço',
      'Total',
      'Gesamt',
      'totale',
      'totaal',
      'Breakfast',
      'Frühstück',
      'desayuno',
      'petit-déjeuner',
      'colazione',
      'ontbijt',
      'pequeno-almoço',
      'Reception',
      'Rezeption',
      'recepción',
      'receptie',
      'receção',
    ])('"%s" is neither', (word) => {
      expect(foundIn(`Check-in, ${word} 15:00 on 4 June 2027`)).toEqual({});
    });

    it('does not find a word within a longer one', () => {
      expect(foundIn('Entradas 15:00, Precheckin 15:00')).toEqual({});
    });

    it('looks no farther than what is said about it', () => {
      const dated = (count) => foundIn(`Check-in${' .'.repeat(count)} 4 June 2027`);
      expect(dated(75)).toEqual({ bookedFrom: '2027-06-04' });
      expect(dated(76)).toEqual({});
      expect(foundIn('4 June 2027 check-in')).toEqual({});
      const far = (count) => `Check-in ${'x'.repeat(count)} 15:00`;
      expect(foundIn(far(140))).toEqual({ checkInFromMinute: 900 });
      expect(foundIn(far(160))).toEqual({});
    });

    it('takes what is said first, and adds what only a later line says', () => {
      const text = 'Check-in from 15:00\nCheck-in from 16:00 until 21:00';
      expect(foundIn(text)).toEqual({ checkInFromMinute: 900, checkInUntilMinute: 1260 });
    });

    it('takes no date for a time', () => {
      expect(foundIn('Check-in from 04.06.27')).toEqual({ bookedFrom: '2027-06-04' });
      const text =
        'Booked 1 June 2027, paid 2 June 2027 at the desk. Check-in 15:00. Check-out 11:00';
      expect(foundIn(text)).toMatchObject({ checkInFromMinute: 900, checkOutUntilMinute: 660 });
      expect(foundIn('Check-in 04.06.2027')).toEqual({ bookedFrom: '2027-06-04' });
      expect(foundIn('Check-in 2027-06-04')).toEqual({ bookedFrom: '2027-06-04' });
    });
  });

  describe('nights', () => {
    it.each([
      '2 nights',
      '2 Nächte',
      '2 noches',
      '2 nuits',
      '2 notti',
      '2 nachten',
      '2 noites',
      'Nights: 2',
      'Anzahl Nächte: 2',
    ])('counts "%s"', (text) => {
      expect(foundIn(`Check-in 04.06.2027, ${text}`)).toEqual({
        bookedFrom: '2027-06-04',
        bookedNights: 2,
      });
    });

    it.each(['1 night', '1 Nacht', '1 noche', '1 nuit', '1 notte', '1 noite'])(
      'counts "%s"',
      (text) => {
        expect(foundIn(`Check-in 04.06.2027, ${text}`).bookedNights).toBe(1);
      },
    );

    it('counts no part of another number, and no more than a trip keeps', () => {
      const nightsIn = (text) => foundIn(`Check-in 04.06.2027, ${text}`).bookedNights;
      expect(nightsIn('112 nights')).toBeUndefined();
      expect(nightsIn('1.5 nights')).toBeUndefined();
      expect(nightsIn('Nights: 123')).toBeUndefined();
      expect(nightsIn('0 nights')).toBeUndefined();
      expect(nightsIn('42 nights')).toBe(42);
      expect(nightsIn('43 nights')).toBeUndefined();
      expect(nightsIn('43 nights or 2 nights')).toBe(2);
    });

    it('reckons back from the day of leaving', () => {
      expect(foundIn('2 nights, check-out 6 June 2027')).toEqual({
        bookedFrom: '2027-06-04',
        bookedNights: 2,
      });
    });

    it('says nothing about a day of leaving alone', () => {
      expect(foundIn('Check-out 6 June 2027')).toEqual({});
    });

    it('believes the dates, and names a number that says otherwise', () => {
      const text = 'Check-in 4 June 2027, check-out 7 June 2027, 2 nights';
      expect(read(text)).toMatchObject({
        found: { bookedFrom: '2027-06-04', bookedNights: 3 },
        unclear: { bookedNights: 2 },
      });
      expect(read('Check-in 4 June 2027, check-out 7 June 2027').unclear).toStrictEqual({});
      expect(read(`${text}, no refund within 3 nights of arrival`).unclear).toEqual({});
    });

    it('reads two dates side by side without a word, as in a table', () => {
      const table = 'Check-in     Check-out\n4 June 2027   7 June 2027';
      expect(foundIn(table)).toEqual({ bookedFrom: '2027-06-04', bookedNights: 3 });
      expect(foundIn('Your stay: 4 June 2027 - 7 June 2027')).toEqual({
        bookedFrom: '2027-06-04',
        bookedNights: 3,
      });
      expect(foundIn('Vom 4. bis 7. Juni 2027').bookedNights).toBe(3);
    });

    it('believes the words before dates that only stand side by side', () => {
      const text =
        'Booked 1 June 2027, paid 2 June 2027. Check-in 4 June 2027. Check-out 7 June 2027';
      expect(foundIn(text)).toEqual({ bookedFrom: '2027-06-04', bookedNights: 3 });
    });

    it('believes a word before one date, whatever stands beside it', () => {
      const nights = { bookedFrom: '2027-08-14', bookedNights: 3 };
      expect(foundIn('Booked on 3 May 2027. Arrival 14 August 2027, 3 nights')).toEqual(nights);
      expect(foundIn('Booked on 3 May 2027. Check-out 17 August 2027, 3 nights')).toEqual(nights);
      expect(foundIn('Booked on 1 August 2027. Arrival 14 August 2027, 3 nights')).toEqual(nights);
      expect(foundIn('Arrival 14 August 2027 to 17 August 2027')).toEqual(nights);
      expect(foundIn('14 August 2027, leaving: departure 17 August 2027')).toEqual(nights);
      expect(
        foundIn('Arrival 14 August 2027, 15 August 2027 is a holiday, departure 17 August 2027'),
      ).toEqual(nights);
      expect(foundIn('Paid 3 May 2027 for 14 August 2027 - 17 August 2027')).toEqual(nights);
    });

    it.each([
      'Check-in / Check-out: 14.08.2027 - 17.08.2027',
      'Check-in and check-out 14.08.2027 - 17.08.2027',
      'An-/Abreise: 14.08.2027 - 17.08.2027',
      'An- und Abreise 14.08. bis 17.08.2027',
    ])('knows a heading over both days: "%s"', (text) => {
      expect(foundIn(`${text}, 3 nights`)).toEqual({ bookedFrom: '2027-08-14', bookedNights: 3 });
    });

    it('takes no time below a heading over both, which could be of either', () => {
      const table = 'Check-in Check-out\n15:00 - 22:00 until 11:00';
      expect(foundIn(table)).toEqual({});
      expect(foundIn(`${table}\nCheck-out until 10:00`)).toEqual({ checkOutUntilMinute: 600 });
    });

    it('does not join dates that stand far from each other', () => {
      const apart = (count) => `4 June 2027${'.'.repeat(count)}7 June 2027`;
      expect(foundIn(apart(60))).toEqual({ bookedFrom: '2027-06-04', bookedNights: 3 });
      expect(foundIn(apart(61))).toEqual({});
    });

    it('drops a day of leaving that cannot be', () => {
      expect(foundIn('Check-in 4 June 2027, check-out 4 June 2027')).toEqual({
        bookedFrom: '2027-06-04',
      });
      expect(foundIn('Check-in 4 June 2027, check-out 17 July 2027')).toEqual({
        bookedFrom: '2027-06-04',
      });
    });
  });

  describe('dates in numbers', () => {
    it('reads the day first', () => {
      expect(read('Check-in 04/06/2027, 2 noches')).toEqual({
        found: { bookedFrom: '2027-06-04', bookedNights: 2 },
        unclear: {},
        isShortened: false,
      });
    });

    it.each(['the', 'your', 'from', 'until', 'night', 'nights', 'arrival', 'departure', 'phone'])(
      'offers the month first in English, as with "%s"',
      (word) => {
        expect(read(`Check-in 04/06/2027 ${word}`)).toMatchObject({
          found: { bookedFrom: '2027-06-04' },
          unclear: { bookedFrom: '2027-04-06' },
        });
      },
    );

    it('knows English also by "address" and "booking"', () => {
      expect(read('Booking: check-in 04/06/2027').unclear).toEqual({ bookedFrom: '2027-04-06' });
      expect(read('No address. Check-in 04/06/2027').unclear).toEqual({ bookedFrom: '2027-04-06' });
    });

    it('is sure where only one way makes a stay', () => {
      const stay = (from, to) => read(`Check-in ${from}, check-out ${to}. See you at the hotel`);
      expect(stay('04/06/2027', '06/06/2027')).toEqual({
        found: { bookedFrom: '2027-06-04', bookedNights: 2 },
        unclear: {},
        isShortened: false,
      });
      expect(stay('06/04/2027', '06/06/2027')).toEqual({
        found: { bookedFrom: '2027-06-04', bookedNights: 2 },
        unclear: {},
        isShortened: false,
      });
      expect(stay('06/25/2027', '06/27/2027')).toEqual({
        found: { bookedFrom: '2027-06-25', bookedNights: 2 },
        unclear: {},
        isShortened: false,
      });
    });

    it('lets the number of nights decide, or else asks', () => {
      const text = 'Check-in 01/02/2027, check-out 02/03/2027. The hotel';
      expect(read(text)).toMatchObject({
        found: { bookedFrom: '2027-02-01', bookedNights: 29 },
        unclear: { bookedFrom: '2027-01-02', bookedNights: 32 },
      });
      expect(read(`${text}: 32 nights`)).toMatchObject({
        found: { bookedFrom: '2027-01-02', bookedNights: 32 },
      });
      expect(read(`${text}: 32 nights`).unclear).toEqual({});
      expect(read(`${text}: 5 nights`)).toMatchObject({
        found: { bookedFrom: '2027-02-01', bookedNights: 29 },
        unclear: { bookedFrom: '2027-01-02', bookedNights: 32 },
      });
    });
  });

  describe('any text at all', () => {
    it('says when a text was too long to be read to its end', () => {
      const mail = 'Check-in 15:00';
      const read20000 = read(mail.padStart(20_000));
      expect(read20000).toMatchObject({ found: { checkInFromMinute: 900 }, isShortened: false });
      expect(read(`${mail}, check-out 11:00`.padStart(20_016))).toEqual({
        found: { checkInFromMinute: 900 },
        unclear: {},
        isShortened: true,
      });
    });

    // Lines, spaces and accents as mail programs write them.
    it('does not mind how the text is written', () => {
      expect(foundIn('ARRIVE\u0301E\u00A0:\r\n 4\u00A0 JUIN  2027\r\n15H00')).toEqual({
        bookedFrom: '2027-06-04',
        checkInFromMinute: 900,
      });
    });

    it('answers only what a trip can keep, whatever it is given', () => {
      const pieces = fc.constantFrom(
        'check-in ',
        'check-out ',
        '2 nights ',
        'from ',
        'until ',
        ' - ',
        '15:00',
        '24.00 uhr ',
        '4 june ',
        '31.12.2099 ',
        '05/06/27',
        'tel. +49 1',
        '0 ()/.-',
        'https://a.example/',
        'address:',
        'hotel ',
        '\n',
        '3 pm ',
      );
      const text = fc.array(fc.oneof(pieces, fc.string({ unit: 'binary' })), { maxLength: 40 });
      const isMinute = (minute) =>
        minute === undefined || (Number.isInteger(minute) && minute >= 0 && minute < 1440);
      fc.assert(
        fc.property(text, (parts) => {
          const found = foundIn(parts.join(''));
          expect(isMinute(found.checkInFromMinute)).toBe(true);
          expect(isMinute(found.checkInUntilMinute)).toBe(true);
          expect(isMinute(found.checkOutUntilMinute)).toBe(true);
          expect(found.phone ?? '+00').toMatch(/^[+0-9 ()/.-]{3,30}$/);
          expect(found.bookedFrom ?? TODAY).toMatch(/^2\d\d\d-\d\d-\d\d$/);
          expect((found.name ?? '').length).toBeLessThanOrEqual(200);
          expect((found.address ?? '').length).toBeLessThanOrEqual(200);
        }),
      );
    });

    it('stays fast whatever is repeated', () => {
      const piece = fc.oneof(
        fc.string({ minLength: 1, maxLength: 12 }),
        fc.constantFrom(
          '1 ',
          '12:00 to ',
          'check-in 1 ',
          '4 june - ',
          'phone +',
          'https://',
          'a\n',
          'hotel ',
          '1.1.',
          '(',
          'address:',
          'nights 1 ',
        ),
      );
      fc.assert(
        fc.property(piece, (repeated) => {
          const text = repeated.repeat(100_000);
          expect(takesLessThan(500, () => read(text))).toBe(true);
        }),
        { numRuns: 60 },
      );
    });
  });
});
