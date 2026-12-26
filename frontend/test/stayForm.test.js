import { describe, expect, it } from 'vitest';
import {
  linkOf,
  nightsFor,
  statusChoices,
  stayBooking,
  stayEdit,
  stayFields,
  typedStay,
  usualCurrency,
  wrongContacts,
} from '../src/lib/stayForm.js';
import { idMaker } from './trips.setup.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY } from './trips.js';

const { d2, d3, d4, d5 } = DAY_IDS;
const { C } = STAY_IDS;
const [booked, twoNights, idea] = TRIP_BODY.stays;
const NOTHING = { changes: {}, unset: [] };
const EMPTY = {
  ...{ status: '', bookedFrom: '', bookedNights: '', checkInFrom: '', checkInUntil: '' },
  ...{ checkOutUntil: '', name: '', address: '', phone: '', website: '', price: '', currency: '' },
  note: '',
};

describe('the fields of a hotel', () => {
  it('show all that is known of it', () => {
    expect(stayFields(booked)).toEqual({
      status: 'booked',
      bookedFrom: '2027-06-03',
      bookedNights: '1',
      checkInFrom: '15:00',
      checkInUntil: '20:30',
      checkOutUntil: '11:00',
      name: 'Hotel at the Gate',
      address: 'Rue 1, Wissembourg',
      phone: '+33 0 00 00 00 00',
      website: 'https://hotel.example/booking',
      price: '96',
      currency: 'EUR',
      note: '',
    });
  });

  it('are empty where nothing is', () => {
    expect(stayFields({})).toEqual(EMPTY);
    expect(stayFields({ checkInFromMinute: 0, price: { amount: 0, currency: 'CHF' } })).toEqual({
      ...EMPTY,
      checkInFrom: '00:00',
      price: '0',
      currency: 'CHF',
    });
  });

  it.each([
    ['as they are', () => ({})],
    ['as they were', () => stayFields(booked)],
  ])('change nothing %s', (_label, typed) => {
    expect(stayEdit(booked, typed())).toEqual(NOTHING);
  });
});

describe('what is typed', () => {
  it('is stored as a trip keeps it', () => {
    const typed = {
      status: 'booked',
      bookedFrom: '2027-06-07',
      bookedNights: '2',
      checkInFrom: '15:30',
      checkInUntil: '00:15',
      checkOutUntil: '10:00',
      name: 'Lake House',
      address: 'Shore 1',
      phone: ' +49 0 \u00a01 ',
      website: 'lake.example',
      price: '88.5',
      currency: 'chf',
      note: 'Late dinner',
    };

    expect(stayEdit(idea, typed)).toEqual({
      changes: {
        status: 'booked',
        name: 'Lake House',
        address: 'Shore 1',
        note: 'Late dinner',
        bookedFrom: '2027-06-07',
        bookedNights: 2,
        checkInFromMinute: 930,
        checkInUntilMinute: 15,
        checkOutUntilMinute: 600,
        phone: '+49 0 1',
        website: 'https://lake.example',
        price: { amount: 88.5, currency: 'CHF' },
      },
      unset: [],
    });
  });

  it('is only what was changed', () => {
    expect(stayEdit(booked, { price: '99' })).toEqual({
      changes: { price: { amount: 99, currency: 'EUR' } },
      unset: [],
    });
  });

  it('takes away what was emptied', () => {
    const typed = {
      phone: '',
      website: '',
      price: '',
      checkInFrom: '',
      checkOutUntil: '',
      name: '',
    };
    const { changes, unset } = stayEdit(booked, typed);

    expect(changes).toStrictEqual({ name: '' });
    expect(unset.sort()).toEqual(
      ['checkInFromMinute', 'checkOutUntilMinute', 'phone', 'price', 'website'].sort(),
    );
  });

  it.each([
    ['no first night', { bookedFrom: '' }],
    ['no number of nights', { bookedNights: '' }],
  ])('is no booking with %s', (_label, typed) => {
    expect(stayEdit(booked, typed)).toEqual({ changes: {}, unset: ['bookedFrom', 'bookedNights'] });
  });

  it('has no nights once it is not booked', () => {
    expect(stayEdit(booked, { status: 'idea' })).toEqual({
      changes: { status: 'idea' },
      unset: ['bookedFrom', 'bookedNights'],
    });
    expect(stayEdit(booked, { status: 'toCancel' })).toEqual({
      changes: { status: 'toCancel' },
      unset: [],
    });
  });

  it('has a price in the usual currency if none is named', () => {
    expect(stayEdit(idea, { price: '80', currency: '' }).changes).toEqual({
      price: { amount: 80, currency: 'EUR' },
    });
    expect(stayEdit(idea, { price: '', currency: 'CHF' })).toEqual(NOTHING);
  });

  it('makes the hotel as it would be', () => {
    const { phone, ...withoutPhone } = booked;

    expect(phone).toBeDefined();
    expect(typedStay(booked, { phone: '', name: 'New' })).toEqual({ ...withoutPhone, name: 'New' });
    expect(typedStay(booked, {})).toEqual(booked);
  });
});

describe('the currency', () => {
  it('is the one of another hotel of the trip', () => {
    const swiss = { ...idea, price: { amount: 1, currency: 'CHF' } };

    expect(usualCurrency({ stays: [idea, swiss, booked] })).toBe('CHF');
    expect(usualCurrency({ stays: [idea] })).toBe('EUR');
    expect(usualCurrency({ stays: [] })).toBe('EUR');
  });
});

describe('phone and link', () => {
  const wrongPhone = (phone) => wrongContacts({ phone, website: '' }).phone;
  const wrongLink = (website) => wrongContacts({ phone: '', website }).website;

  it('may be left out', () => {
    expect(wrongContacts({ phone: ' ', website: ' ' })).toEqual({ phone: false, website: false });
  });

  it('take what a number is written with', () => {
    expect(['+33 (0)3 88-1/2.3', '112', ' 1'.repeat(15)].map(wrongPhone)).toEqual([
      ...[false, false, false],
    ]);
    expect(['12', 'call us', '0049 x 12', '1'.repeat(31), 'x112', '112x'].map(wrongPhone)).toEqual(
      Array(6).fill(true),
    );
  });

  it('take a link as it is typed, and open it safely', () => {
    expect(linkOf(' hotel.example/rooms ')).toBe('https://hotel.example/rooms');
    expect(linkOf('http://hotel.example')).toBe('https://hotel.example');
    expect(linkOf('HTTPS://hotel.example')).toBe('https://hotel.example');
    expect(linkOf('hotel.example/?to=http://x.example')).toBe(
      'https://hotel.example/?to=http://x.example',
    );
    expect(linkOf('')).toBe('');
  });

  it.each(['hotel', 'my hotel.example', 'user:word@hotel.example', 'javascript:alert(1)'])(
    'refuse %s as a link',
    (text) => {
      expect(wrongLink(text)).toBe(true);
      expect(linkOf(text)).toBe('');
    },
  );
});

describe('a booking', () => {
  const alternative = { ...idea, id: idMaker(7)(), alternativeTo: C };

  it('is compared with the nights of the trip', () => {
    expect(stayBooking(TRIP_BODY, booked)).toEqual({ kind: 'fits' });
    expect(stayBooking(TRIP_BODY, twoNights)).toEqual({
      kind: 'tooFewNights',
      booked: 2,
      needed: 3,
    });
  });

  it('of an alternative is compared with the nights it would take', () => {
    const inTime = { status: 'booked', bookedFrom: '2027-06-04', bookedNights: 3 };

    expect(stayBooking(TRIP_BODY, { ...alternative, ...inTime })).toEqual({ kind: 'fits' });
  });

  it('is for the nights at the hotel, or at the one it would take the place of', () => {
    const nights = [{ stayId: C, dayIds: [d2, d3, d4], arrives: '2027-06-04', nights: 3 }];

    expect(nightsFor(TRIP_BODY, twoNights)).toEqual(nights);
    expect(nightsFor(TRIP_BODY, alternative)).toEqual(nights);
    expect(nightsFor(TRIP_BODY, idea)[0].dayIds).toEqual([d5]);
  });

  it('is cancelled only where nobody sleeps', () => {
    const choices = (stay) => statusChoices(TRIP_BODY, stay);

    expect(choices(booked)).toEqual(['idea', 'booked']);
    expect(choices(alternative)).toEqual(['idea', 'booked']);
    expect(choices({ ...alternative, status: 'booked' })).toEqual(['idea', 'booked', 'toCancel']);
    expect(choices({ ...booked, status: 'toCancel' })).toEqual(['toCancel', 'cancelled']);
    expect(choices({ ...booked, status: 'cancelled' })).toEqual(['toCancel', 'cancelled']);
  });
});
