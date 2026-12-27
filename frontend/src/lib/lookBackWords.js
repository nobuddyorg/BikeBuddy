// @ts-check

import {
  formatCount,
  formatDay,
  formatDistance,
  formatDuration,
  formatElevation,
  formatPercent,
  formatSpeed,
} from './format.js';

/** @typedef {import('./lookBack.js').Part} Part */
/** @typedef {import('./lookBack.js').LookBack} LookBack */
/** @typedef {import('./lookBack.js').Figures} Figures */
/** @typedef {{ text: string, name?: string, isNote?: boolean }} Figure `name` where the number alone does not say what it is; `isNote` for a line about the others */
/** @typedef {'longest' | 'highest' | 'climb' | 'curves' | 'average'} RecordKind */

// More of them would take more room than the sums.
const MOST_NAMED = 3;

const isKnown = (/** @type {number | undefined} */ value) => value !== undefined;

/**
 * What the app says when a trip or a collection is looked back on.
 *
 * @param {{ t: (key: string, params?: object) => string, locale: string }} language
 */
export function lookBackWords({ t, locale }) {
  const distance = (/** @type {number | undefined} */ km) => formatDistance(km, locale);

  /** @type {Record<RecordKind, (value: number) => string>} */
  const RECORD_VALUES = {
    longest: distance,
    highest: (metres) => formatElevation(metres, locale),
    climb: (metres) => formatElevation(metres, locale),
    curves: (degrees) =>
      t('records.curveValue', { degrees: formatCount(Math.round(degrees), locale) }),
    average: (kmh) => formatSpeed(kmh, locale),
  };

  /** @param {Figures} figures @returns {Figure[]} */
  const riddenFigures = ({ km, climbMetres, highestMetres, movingSeconds }) => [
    ...(isKnown(km) ? [{ text: distance(km), name: t('detail.distance') }] : []),
    ...(isKnown(movingSeconds)
      ? [{ text: formatDuration(movingSeconds, locale), name: t('detail.movingTime') }]
      : []),
    ...(isKnown(climbMetres)
      ? [{ text: t('collection.climb', { height: formatElevation(climbMetres, locale) }) }]
      : []),
    ...(isKnown(highestMetres)
      ? [{ text: t('collection.highest', { height: formatElevation(highestMetres, locale) }) }]
      : []),
  ];

  /** "Day 3", "Tour 3", "2 rest days". @param {Pick<LookBack, 'kind'>} lookBack @param {Pick<Part, 'kind' | 'number' | 'count'>} part */
  const counted = ({ kind }, part) => {
    if (part.kind === 'rest') return t('trip.restDay', { count: part.count });
    return t(kind === 'trip' ? 'trip.day' : 'collection.tourNumber', { number: part.number });
  };

  /** "Day 3", as several days at one hotel have the same name; of a ride its name. @param {Pick<LookBack, 'kind'>} lookBack @param {Pick<Part, 'kind' | 'number' | 'count' | 'name'>} part */
  const listed = (lookBack, part) =>
    (lookBack.kind === 'collection' && part.name) || counted(lookBack, part);

  /** @param {Pick<LookBack, 'kind'>} lookBack @param {number} count */
  const countOf = ({ kind }, count) =>
    t(kind === 'trip' ? 'collection.days' : 'collection.tourCount', { count });

  /**
   * "Moving time without Day 6 · Elevation gain without Day 6", of the sums that are there and leave something out.
   *
   * @param {{
   *   kind: LookBack['kind'], parts: Pick<Part, 'id' | 'kind' | 'number' | 'count' | 'name'>[],
   *   totals: Pick<LookBack['totals'], 'movingSeconds' | 'climbMetres' | 'withoutTime' | 'withoutClimb'>,
   * }} lookBack
   * @returns {Figure[]}
   */
  const leftOut = ({ kind, parts, totals }) => {
    const { movingSeconds, climbMetres, withoutTime = [], withoutClimb = [] } = totals;
    const sentences = [
      { sum: 'detail.movingTime', value: movingSeconds, ids: withoutTime },
      { sum: 'detail.elevationGain', value: climbMetres, ids: withoutClimb },
    ]
      .filter(({ value, ids }) => isKnown(value) && ids.length > 0)
      .map(({ sum, ids }) => {
        const lacking = parts.filter(({ id }) => ids.includes(id));
        const names =
          ids.length > MOST_NAMED
            ? countOf({ kind }, ids.length)
            : lacking.map((part) => listed({ kind }, part)).join(', ');
        return t('lookBack.sumWithout', { sum: t(sum), names });
      });
    return sentences.length > 0 ? [{ text: sentences.join(' · '), isNote: true }] : [];
  };

  return {
    counted,
    listed,
    leftOut,

    /** Its name, else "Day 3". @param {LookBack} lookBack @param {Part} part */
    name: (lookBack, part) => part.name || counted(lookBack, part),

    /** "Fri 4 Jun", '' without a date. @param {Pick<Part, 'date'>} part */
    date: ({ date }) => (date ? formatDay(date, locale) : ''),

    /** Of what is only planned its length and that it is planned; of a day of rest nothing. @param {Part} part @returns {Figure[]} */
    figures({ kind, figures }) {
      if (kind === 'ridden') return riddenFigures(figures);
      if (kind === 'rest') return [];
      const { plannedKm } = figures;
      return [
        ...(isKnown(plannedKm) ? [{ text: distance(plannedKm), name: t('detail.distance') }] : []),
        { text: t('collection.rowPlanned') },
      ];
    },

    /** The sums of all that was ridden, and what they leave out. @param {LookBack} lookBack @returns {Figure[]} */
    totals: (lookBack) => [
      {
        text: t(lookBack.kind === 'trip' ? 'lookBack.riddenDays' : 'collection.tourCount', {
          count: lookBack.totals.ridden,
        }),
      },
      ...riddenFigures(lookBack.totals),
      ...leftOut(lookBack),
    ],

    /** "Longest day", in a collection "Longest ride". @param {Pick<LookBack, 'kind'>} lookBack @param {RecordKind} record */
    recordName({ kind }, record) {
      if (record !== 'longest') return t(`records.${record}`);
      return t(kind === 'trip' ? 'records.longestDay' : 'records.longestRide');
    },

    /** "212 km", "1,493 m", "140° of turning per km". @param {RecordKind} record @param {number} value */
    recordValue: (record, value) => RECORD_VALUES[record](value),

    /** "Between 98 m and 1,493 m". @param {{ lowest: number, highest: number }} heights */
    heights: ({ lowest, highest }) =>
      t('profile.range', {
        lowest: formatElevation(lowest, locale),
        highest: formatElevation(highest, locale),
      }),

    /** "Day 3 of 8 · Colmar – Triberg · 212 km", for a replay. @param {LookBack} lookBack @param {Part} part */
    replayed: ({ kind, parts }, part) =>
      [
        t(kind === 'trip' ? 'replay.day' : 'replay.ride', {
          number: part.number,
          count: parts.reduce((sum, { count }) => sum + count, 0),
        }),
        part.name,
        ...(isKnown(part.figures.km) ? [distance(part.figures.km)] : []),
      ]
        .filter(Boolean)
        .join(' · '),

    /** "That was it: 1,640 km". @param {LookBack} lookBack */
    replayEnd: ({ totals }) => t('replay.end', { distance: distance(totals.km ?? 0) }),

    /** "You usually need 8% longer than planned.", with what that is worked out from. @param {{ share: number, days: number }} pace `share`: 0.08 for 8 % longer */
    pace: ({ share, days }) =>
      [
        t(share > 0 ? 'pace.longer' : 'pace.shorter', {
          percent: formatPercent(Math.abs(share), locale),
        }),
        t('pace.source', { count: days }),
      ].join(' '),
  };
}
