// Trips as riders plan them. No Playwright here: functions/test/unit/e2eTripMockContract.test.js sends
// them to the real handlers, which refuse what no rider could have stored.
import { mockTrip, type MockTrip } from './collection-api';
import { FERRY_PORT, TIMED_PASS, type Place, type TripDay, type TripStay } from './trip-api';

/** A day: where it ends, over what, and what is particular about the day or its hotel. */
interface Stage {
  /** A place gets a hotel of its own; `stays` keeps the one of the night before. */
  to: Place | 'stays' | 'home' | 'open';
  via?: Place[];
  day?: Partial<TripDay>;
  hotel?: Partial<TripStay>;
}

// `group` is the trip and the kind of thing, `number` its place there.
export const idOf = (group: number, number: number) =>
  `${String(group).padStart(8, '0')}-0000-4000-8000-${String(number).padStart(12, '0')}`;

const place = (name: string, lat: number, lon: number): Place => ({ name, lat, lon });

const FRANKFURT = place('Frankfurt', 50.1109, 8.6821);
const WISSEMBOURG = place('Wissembourg', 49.037, 7.946);
const COLMAR = place('Colmar', 48.0794, 7.3585);
const HAUT_BARR = place('Château du Haut-Barr', 48.7246, 7.339);
const SAINTE_ODILE = place('Mont Sainte-Odile', 48.4373, 7.4049);
const GRAND_BALLON = place('Grand Ballon', 47.901, 7.098);
const TRIBERG = place('Triberg', 48.1307, 8.234);
const DUERKHEIM = place('Bad Dürkheim', 49.4618, 8.1724);

function buildTrip({
  group,
  stages,
  start = FRANKFURT,
  ...trip
}: { group: number; name: string; start?: Place; stages: Stage[] } & Partial<MockTrip>) {
  const stays: TripStay[] = [];
  const endOf = ({ to, hotel }: Stage, index: number): TripDay['end'] => {
    if (to === 'home') return { kind: 'start' };
    if (to === 'open') return { kind: 'open' };
    if (to !== 'stays') {
      stays.push({
        ...to,
        id: idOf(group + 2, index + 1),
        name: `Hotel ${to.name}`,
        address: `Main Street ${index + 1}, ${to.name}`,
        note: '',
        status: 'idea',
        ...hotel,
      });
    }
    return { kind: 'stay', stayId: stays[stays.length - 1].id };
  };
  const days = stages.map((stage, index) => ({
    id: idOf(group, index + 1),
    title: '',
    note: '',
    stops: (stage.via ?? []).map((stop, stopIndex) => ({
      ...stop,
      id: idOf(group + 1, index * 10 + stopIndex + 1),
    })),
    end: endOf(stage, index),
    ...stage.day,
  }));
  return mockTrip({
    id: idOf(group, 0),
    start,
    days,
    ...trip,
    stays: [...stays, ...(trip.stays ?? [])],
  });
}

const booked = (bookedFrom: string, bookedNights: number): Partial<TripStay> => ({
  status: 'booked',
  bookedFrom,
  bookedNights,
  checkInFromMinute: 900,
  checkInUntilMinute: 1260,
});

/** Three days in June 2090, a Friday to a Sunday: one hotel booked, the other an idea with an alternative. */
export const WEEKEND = buildTrip({
  group: 10,
  name: 'Vosges weekend',
  description: 'Over the crest and back.',
  startDate: '2090-06-02',
  updatedAt: '2026-07-03T00:00:00.000Z',
  stages: [
    {
      to: WISSEMBOURG,
      via: [DUERKHEIM],
      hotel: {
        ...booked('2090-06-02', 1),
        name: 'Hotel at the Gate',
        phone: '+33 0 00 00 00 00',
        website: 'https://gate.example/booking',
        price: { amount: 96, currency: 'EUR' },
      },
    },
    { to: COLMAR, via: [HAUT_BARR, SAINTE_ODILE], hotel: { name: 'Hotel on the Canal' } },
    { to: 'home', via: [TRIBERG] },
  ],
  stays: [
    {
      ...place('Pension Vineyard', 48.0651, 7.3402),
      id: idOf(12, 9),
      address: 'Wine Street 4, Colmar',
      note: 'Garage in the yard',
      status: 'idea',
      alternativeTo: idOf(12, 2),
    },
  ],
});

/** Twelve days without a date: a rest day and a loop at one hotel, an open night, a transfer day and more. */
export const TWELVE_DAYS = buildTrip({
  group: 20,
  name: 'Vosges, Jura and Black Forest',
  updatedAt: '2026-07-02T00:00:00.000Z',
  stages: [
    { to: WISSEMBOURG, via: [DUERKHEIM], day: { transfer: true } },
    { to: COLMAR, via: [HAUT_BARR, SAINTE_ODILE], hotel: { name: 'Hotel on the Canal' } },
    { to: 'stays' },
    { to: 'stays', via: [GRAND_BALLON], day: { title: 'The big loop', optional: true } },
    { to: place('Belfort', 47.638, 6.8628), via: [place('Ballon d’Alsace', 47.8221, 6.8453)] },
    { to: place('Pontarlier', 46.9041, 6.3552), via: [place('Maîche', 47.2519, 6.8013)] },
    { to: 'open' },
    { to: place('Neuchâtel', 46.99, 6.9293), day: { note: 'Fuel up before the border.' } },
    { to: place('Basel', 47.5596, 7.5886), via: [place('Balsthal', 47.3147, 7.6936)] },
    {
      to: place('Titisee', 47.902, 8.148),
      via: [place('Schauinsland', 47.9122, 7.8986)],
      day: { curvy: true, planB: { stops: [], motorwayKm: 20 } },
    },
    {
      to: place('Freudenstadt', 48.4637, 8.4111),
      via: [TRIBERG, place('Hornberg', 48.2106, 8.2313)],
    },
    { to: 'home', via: [place('Mummelsee', 48.5975, 8.2006)] },
  ],
  stays: [
    {
      ...place('Hotel Old Mill', 48.2494, 7.3439),
      id: idOf(22, 99),
      address: '',
      note: '',
      status: 'toCancel',
      bookedFrom: '2090-06-03',
      bookedNights: 1,
    },
  ],
  ideas: [
    { id: idOf(23, 1), name: 'Cheese cellar in Jura', note: 'Closed on Mondays' },
    { id: idOf(23, 2), name: 'Lac de Joux', note: '', lat: 46.6386, lon: 6.2859 },
  ],
});

const colmar: Place = { ...COLMAR, countryCode: 'FR', regionCodes: ['FR-68'] };

/**
 * Four days with a rest day at a hotel, on a tank that does not last a day, and with a list, costs and
 * papers. No date: a spec about holidays gives it one.
 */
export const PREPARED = buildTrip({
  group: 80,
  name: 'Vosges with a rest day',
  updatedAt: '2026-07-05T00:00:00.000Z',
  defaults: {
    departMinute: 540,
    breakMinutes: 20,
    motorwayKm: 20,
    curvy: false,
    longDayHours: 7,
    fuelRangeKm: 120,
  },
  stages: [
    {
      to: colmar,
      via: [
        { ...DUERKHEIM, countryCode: 'DE', regionCodes: ['DE-RP'] },
        { ...HAUT_BARR, countryCode: 'FR', regionCodes: ['FR-67'] },
      ],
      hotel: {
        name: 'Hotel on the Canal',
        phone: '+33 0 00 00 00 00',
        price: { amount: 288, currency: 'EUR' },
      },
    },
    { to: 'stays' },
    { to: 'stays', via: [GRAND_BALLON] },
    { to: 'home', via: [TRIBERG] },
  ],
  list: [
    { id: idOf(84, 1), text: 'Passport', group: 'Papers', done: true },
    { id: idOf(84, 2), text: 'Green card', group: 'Papers' },
    { id: idOf(84, 3), text: 'Chain spray', group: 'Bike' },
  ],
  costs: {
    people: 2,
    litresPer100Km: 5,
    pricePerLitre: { amount: 1.8, currency: 'EUR' },
    lines: [
      {
        id: idOf(85, 1),
        name: 'Toll',
        planned: { amount: 40, currency: 'CHF' },
        paid: { amount: 40, currency: 'CHF' },
      },
      {
        id: idOf(85, 2),
        name: 'Hotel on the Canal',
        stayId: idOf(82, 1),
        paid: { amount: 288, currency: 'EUR' },
      },
    ],
  },
  papers: [{ id: idOf(86, 1), name: 'Ferry ticket', url: 'https://tickets.example/1' }],
});

const ACROSS_THE_ALPS: Place[] = [
  place('Freiburg', 47.999, 7.8421),
  place('Interlaken', 46.6863, 7.8632),
  place('Andermatt', 46.6357, 8.594),
  place('Bellinzona', 46.1946, 9.0244),
  place('Chiavenna', 46.3206, 9.3984),
  place('Bormio', 46.4686, 10.3747),
  place('Meran', 46.6696, 11.1594),
  place('Corvara', 46.5505, 11.8737),
  place('Cortina d’Ampezzo', 46.5405, 12.1357),
  place('Lienz', 46.8294, 12.7688),
  place('Heiligenblut', 47.0398, 12.8431),
  place('Zell am See', 47.3235, 12.7969),
  place('Innsbruck', 47.2692, 11.4041),
];

/** Four weeks to the Dolomites and back, two nights at every other hotel; the dates cross a month's end. */
export const FOUR_WEEKS = buildTrip({
  group: 30,
  name: 'Four weeks in the Alps',
  startDate: '2090-06-12',
  updatedAt: '2026-07-01T00:00:00.000Z',
  stages: [
    ...ACROSS_THE_ALPS.flatMap((to, index): Stage[] => [
      { to, hotel: index % 3 === 0 ? { status: 'booked' } : {} },
      index % 2 === 0 ? { to: 'stays' } : { to: 'stays', via: [{ ...to, lat: to.lat + 0.2 }] },
    ]),
    { to: place('Kempten', 47.7286, 10.3158) },
    { to: 'home' },
  ],
});

const BORMIO = place('Bormio', 46.4686, 10.3747);

/** Two days in June 2090, the first over a pass that is not always open. */
export const OVER_A_PASS = buildTrip({
  group: 50,
  name: 'Over the Stelvio',
  start: BORMIO,
  startDate: '2090-06-02',
  updatedAt: '2026-07-04T00:00:00.000Z',
  stages: [{ to: place('Prato', 46.6186, 10.5903), via: [TIMED_PASS] }, { to: 'home' }],
});

/** Two days in June 2090, the first over a lake. */
export const OVER_A_LAKE = buildTrip({
  group: 60,
  name: 'Over the lake',
  start: BORMIO,
  startDate: '2090-06-02',
  updatedAt: '2026-07-05T00:00:00.000Z',
  stages: [{ to: place('Friedrichshafen', 47.6542, 9.4792), via: [FERRY_PORT] }, { to: 'home' }],
});

/** Over since long: its group is on top of the ridden tab. */
export const OVER = buildTrip({
  group: 40,
  name: 'Eifel in autumn',
  startDate: '2025-10-03',
  updatedAt: '2025-10-01T00:00:00.000Z',
  stages: [{ to: place('Monschau', 50.5545, 6.2406) }, { to: 'home' }],
});
