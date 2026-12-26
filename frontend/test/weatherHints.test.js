import { describe, expect, it } from 'vitest';
import { weatherHints } from '../src/lib/weatherHints.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY } from './trips.js';
import { applied, outline } from './trips.setup.js';
import { known, RAIN, rainBetween, unbooked } from './weather.setup.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const DRY = () => ({});

const onDates = (dates, values) => (moment) => (dates.includes(moment.date) ? values : {});
const allDay = (...dates) => onDates(dates, RAIN);
const hintsOf = (kind, all) => weatherHints(all).filter((hint) => hint.kind === kind);

describe('a dry trip', () => {
  it('has nothing worth a look', () => {
    expect(weatherHints(known(DRY))).toEqual([]);
    expect(weatherHints(known(DRY, { trip: unbooked() }))).toEqual([]);
  });

  it('has nothing either as long as no forecast or date is known', () => {
    const rain = known(allDay('2027-06-03'), { trip: unbooked() });
    expect(weatherHints({ ...rain, forecast: new Map() })).toEqual([]);
    const undated = { ...unbooked(), startDate: undefined };
    expect(weatherHints(known(DRY, { trip: undated }))).toEqual([]);
  });
});

describe('a danger', () => {
  it('leads to the day, with what is dangerous', () => {
    const storm = onDates(['2027-06-04'], { wind_gusts_10m: 90, visibility: 10 });

    expect(weatherHints(known(storm))).toEqual([
      { kind: 'storm', dayId: d2, dialog: 'showDay', values: { gusts: 90 } },
    ]);
  });

  it.each([
    ['storm', { wind_gusts_10m: 70 }],
    ['thunderstorm', { weather_code: 95 }],
    ['ice', { weather_code: 71 }],
    ['slippery', { temperature_2m: 0 }],
  ])('is %s', (kind, values) => {
    const routeOf = (route) => ({ ...route, profile: [[0, 900]] });
    const all = known(onDates(['2027-06-04'], values), { routeOf });
    expect(weatherHints(all)).toMatchObject([{ kind, dayId: d2 }]);
  });

  it('is frost where no pass is known', () => {
    expect(weatherHints(known(onDates(['2027-06-04'], { temperature_2m: 0 })))).toMatchObject([
      { kind: 'frost', dayId: d2, values: { minute: 540 } },
    ]);
  });

  it('has its time or its temperature', () => {
    const thunder = ({ date, hour }) =>
      date === '2027-06-04' && hour === 11 ? { weather_code: 95 } : {};
    expect(hintsOf('thunderstorm', known(thunder))).toMatchObject([{ values: { minute: 600 } }]);
    const routeOf = (route) => ({ ...route, profile: [[0, 900]] });
    const cold = onDates(['2027-06-04'], { temperature_2m: 1 });
    expect(weatherHints(known(cold, { routeOf }))).toEqual([
      { kind: 'slippery', dayId: d2, dialog: 'showDay', values: { temperature: 1 } },
    ]);
  });

  it('is none of a day that is over, under way, or more than a week ahead', () => {
    const storm = () => ({ wind_gusts_10m: 90 });
    const daysOf = (changes) => hintsOf('storm', known(storm, changes)).map(({ dayId }) => dayId);

    expect(daysOf()).toEqual([d1, d2, d4, d5, d6]);
    expect(daysOf({ from: '2027-05-28' })).toEqual([d1, d2]);
    expect(daysOf({ from: '2027-06-04', nowMinute: 539 })).toEqual([d2, d4, d5, d6]);
    expect(daysOf({ from: '2027-06-04', nowMinute: 540 })).toEqual([d4, d5, d6]);
  });
});

describe('rain that another start spares', () => {
  it('changes the departure of that day', () => {
    const all = known(rainBetween({ from: 0, to: 11, dates: ['2027-06-04'] }));
    const [hint, ...others] = weatherHints(all);

    expect(others).toEqual([]);
    expect(hint).toMatchObject({
      ...{ kind: 'rain', dayId: d2 },
      values: { spells: [{ fromMinute: 540, toMinute: 660 }] },
    });
    expect(applied(TRIP_BODY, hint.operation).days[1].departMinute).toBe(660);
  });

  it('is not mentioned where no start is better', () => {
    expect(weatherHints(known(allDay('2027-06-04')))).toEqual([]);
  });
});

describe('a drier start date', () => {
  const wetStart = allDay('2027-06-02', '2027-06-03');

  it('moves the trip', () => {
    // Without the last two days, the whole trip can be a few days later.
    const trip = { ...unbooked(), days: TRIP_BODY.days.slice(0, 4) };
    const [hint, ...others] = weatherHints(known(wetStart, { trip }));

    expect(others).toEqual([]);
    expect(hint).toMatchObject({ kind: 'dryStart', values: { date: '2027-06-04', count: 1 } });
    expect(applied(trip, hint.operation).startDate).toBe('2027-06-04');
  });

  const short = { ...unbooked(), days: TRIP_BODY.days.slice(0, 2) };
  const count = (weather, changes) =>
    hintsOf('dryStart', known(weather, { trip: short, ...changes })).length;

  it('is no use once a hotel is booked', () => {
    expect(count(wetStart)).toBe(1);
    const stays = short.stays.map((stay) =>
      stay.id === STAY_IDS.T ? { ...stay, status: 'booked' } : stay,
    );
    expect(count(wetStart, { trip: { ...short, stays } })).toBe(0);
  });

  it('waits until all routes are there', () => {
    const all = known(wetStart, { trip: short });
    const withoutLast = new Map([...all.routes].slice(0, 1));

    expect(hintsOf('dryStart', { ...all, routes: withoutLast })).toEqual([]);

    const withLoop = { ...unbooked(), days: TRIP_BODY.days.slice(0, 4) };
    const four = known(wetStart, { trip: withLoop });
    const withoutLoop = new Map([...four.routes].filter(([dayId]) => dayId !== d4));
    expect(hintsOf('dryStart', four)).toHaveLength(1);
    expect(hintsOf('dryStart', { ...four, routes: withoutLoop })).toEqual([]);
  });

  it('is none for who has left', () => {
    const wetToday = { from: '2027-06-03' };
    expect(count(wetStart, { ...wetToday, nowMinute: 539 })).toBe(1);
    expect(count(wetStart, { ...wetToday, nowMinute: 540 })).toBe(0);
  });

  it('does not lead into a storm', () => {
    const weather = (moment) =>
      moment.date === '2027-06-02' || moment.date > '2027-06-04'
        ? { wind_gusts_10m: 90 }
        : wetStart(moment);
    expect(count(weather)).toBe(0);
  });

  it('may have a day that leads nowhere yet', () => {
    const days = [...short.days, { ...TRIP_BODY.days[2], end: { kind: 'open' } }];
    expect(count(wetStart, { trip: { ...short, days } })).toBe(1);
  });
});

describe('a drier order at one place', () => {
  // Rest on 5 June, the loop on the 6th.
  const wetLoop = allDay('2027-06-06');

  it('rests on the wet day, also with a booking', () => {
    const [hint, ...others] = weatherHints(known(wetLoop));

    expect(others).toEqual([]);
    expect(hint).toEqual({
      ...{ kind: 'dryOrder', dayId: d3 },
      operation: { kind: 'orderDays', dayIds: [d1, d2, d4, d3, d5, d6], ends: [] },
    });
    const trip = applied(TRIP_BODY, hint.operation);
    expect(trip.days.map(({ id }) => id)).toEqual([d1, d2, d4, d3, d5, d6]);
    expect(outline(trip)).toHaveLength(6);
    expect(weatherHints(known(wetLoop, { trip }))).toEqual([]);
  });

  it('keeps a skipped day where it is', () => {
    const skipped = { ...TRIP_BODY.days[2], id: '00000009-0000-4000-8000-000000000001' };
    const days = TRIP_BODY.days.toSpliced(3, 0, { ...skipped, skipped: true });
    const [hint] = hintsOf('dryOrder', known(wetLoop, { trip: { ...TRIP_BODY, days } }));

    expect(hint.operation.dayIds).toEqual([d1, d2, d4, skipped.id, d3, d5, d6]);
  });

  it('never moves the day the place is reached, nor one that is over', () => {
    expect(hintsOf('dryOrder', known(allDay('2027-06-04', '2027-06-06')))).toHaveLength(1);
    expect(
      hintsOf('dryOrder', known(wetLoop, { from: '2027-06-05', nowMinute: 539 })),
    ).toHaveLength(1);
    expect(hintsOf('dryOrder', known(wetLoop, { from: '2027-06-05', nowMinute: 540 }))).toEqual([]);
  });

  it('is not known more than a week ahead', () => {
    expect(hintsOf('dryOrder', known(wetLoop, { from: '2027-05-30' }))).toHaveLength(1);
    expect(hintsOf('dryOrder', known(wetLoop, { from: '2027-05-29' }))).toEqual([]);
  });

  it('is none where the other day is no better, stormy or not known', () => {
    const both = allDay('2027-06-05', '2027-06-06');
    const storm = (moment) =>
      moment.date === '2027-06-05' ? { wind_gusts_10m: 90 } : wetLoop(moment);
    const nothing = (moment) =>
      moment.date === '2027-06-05' ? { temperature_2m: null } : wetLoop(moment);

    for (const weather of [both, storm, nothing]) {
      expect(hintsOf('dryOrder', known(weather))).toEqual([]);
    }
  });

  it('needs to know no more of the plan than that it is wet', () => {
    const wetThenUnknown = ({ date, hour }) => {
      if (date !== '2027-06-06') return {};
      return hour <= 10 ? RAIN : { precipitation: null };
    };
    expect(hintsOf('dryOrder', known(wetThenUnknown))).toHaveLength(1);
  });

  it('is none where the plan itself is not known', () => {
    const nothing = onDates(['2027-06-06'], { temperature_2m: null });
    expect(hintsOf('dryOrder', known(nothing))).toEqual([]);
    const all = known(wetLoop);
    const routes = new Map([...all.routes].filter(([dayId]) => dayId !== d4));
    expect(hintsOf('dryOrder', { ...all, routes })).toEqual([]);
  });
});
