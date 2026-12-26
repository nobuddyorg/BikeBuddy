// A small trip: from Trier over the Vosges, two nights at one hotel, one skipped day, and home.

export const countingIds = () => {
  let count = 0;
  return () => {
    count += 1;
    return `00000000-0000-4000-8000-${String(count).padStart(12, '0')}`;
  };
};

export const idAt = (number) => `11111111-1111-4111-8111-${String(number).padStart(12, '0')}`;

const [RIDE_OUT, REST, SKIPPED, RIDE_HOME, HOTEL, OTHER_HOTEL, LINE] = [1, 2, 3, 4, 5, 6, 7].map(
  idAt,
);
export const IDS = { RIDE_OUT, REST, SKIPPED, RIDE_HOME, HOTEL, OTHER_HOTEL, LINE };

export const TRIER = { name: 'Trier', lat: 49.757, lon: 6.641 };
const METZ = { name: 'Metz', lat: 49.12, lon: 6.177 };
const COLMAR = { name: 'Colmar', lat: 48.079, lon: 7.358 };

export const smallTrip = (changes = {}) => ({
  kind: 'trip',
  name: 'To the Vosges',
  description: 'With friends',
  startDate: '2027-06-04',
  start: TRIER,
  defaults: {
    departMinute: 540,
    breakMinutes: 15,
    motorwayKm: 0,
    curvy: true,
    longDayHours: 7,
  },
  days: [
    {
      id: RIDE_OUT,
      title: '',
      note: 'Bring a coat',
      stops: [
        { id: idAt(10), ...METZ, visitMinutes: 60 },
        { id: idAt(11), name: '', lat: 48.6, lon: 6.9, through: true },
      ],
      end: { kind: 'stay', stayId: HOTEL },
      avoid: [{ lat: 48.5, lon: 7 }],
      planB: { stops: [{ id: idAt(12), name: 'Nancy', lat: 48.69, lon: 6.18 }] },
    },
    { id: REST, title: 'Rest', note: '', stops: [], end: { kind: 'stay', stayId: HOTEL } },
    { id: SKIPPED, title: '', note: '', stops: [], end: { kind: 'open' }, skipped: true },
    {
      id: RIDE_HOME,
      title: '',
      note: '',
      stops: [],
      end: { kind: 'start' },
      lineId: LINE,
    },
  ],
  stays: [
    {
      id: HOTEL,
      ...COLMAR,
      name: 'Hotel Sonne',
      address: 'Beispielweg 1, Colmar',
      note: 'Ask for a garage',
      status: 'booked',
      bookedFrom: '2027-06-04',
      bookedNights: 2,
      phone: '+33 0 00 00',
      website: 'https://hotel.example/',
      price: { amount: 120, currency: 'EUR' },
      wakeUpAt: { name: 'Bakery', lat: 48.08, lon: 7.36 },
    },
    {
      id: OTHER_HOTEL,
      name: '',
      lat: 48.07,
      lon: 7.3,
      address: '',
      note: '',
      status: 'cancelled',
      alternativeTo: HOTEL,
    },
  ],
  ideas: [
    { id: idAt(20), name: 'Castle', note: 'Closed on Mondays', lat: 48.25, lon: 7.34 },
    { id: idAt(21), name: 'Buy a map', note: '' },
  ],
  calendarSequence: 3,
  ...changes,
});
