'use strict';

const {
  dayRouteId,
  dayRouteIn,
  newDayRouteDocument,
  toFullRoute,
  toRouteSummary,
} = require('./dayRoute');
const { DAY_ROUTE, TRIP_ID } = require('../../test/fixtures/trips');

const STORED = newDayRouteDocument({
  userId: 'u1',
  collectionId: TRIP_ID,
  fingerprint: 'abc',
  route: DAY_ROUTE,
  createdAt: new Date('2027-01-01T10:00:00.000Z'),
});
const { points, ...FIGURES } = DAY_ROUTE;

describe('the stored route of a day', () => {
  it('is named after its trip and its fingerprint', () => {
    expect(dayRouteId({ collectionId: TRIP_ID, fingerprint: 'abc' })).toBe(`${TRIP_ID}_abc`);
    expect(STORED).toStrictEqual({
      id: `${TRIP_ID}_abc`,
      userId: 'u1',
      schemaVersion: 1,
      collectionId: TRIP_ID,
      fingerprint: 'abc',
      ...DAY_ROUTE,
      createdAt: '2027-01-01T10:00:00.000Z',
    });
  });

  it('is answered without its owner, with or without its points', () => {
    const stored = { ...STORED, _etag: '"1"' };

    expect(toRouteSummary(stored)).toStrictEqual({ routeId: 'abc', ...FIGURES });
    expect(toFullRoute(stored)).toStrictEqual({ routeId: 'abc', ...FIGURES, points });
    expect(dayRouteIn(stored)).toStrictEqual(DAY_ROUTE);
  });

  it('leaves out what was not known, as of a line of the rider', () => {
    const line = { ...STORED, isLine: true, climbMetres: undefined, motorwayKm: undefined };

    const summary = toRouteSummary(line);

    expect(summary.isLine).toBe(true);
    expect(Object.keys(summary)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/climbMetres|motorwayKm/)]),
    );
  });
});
