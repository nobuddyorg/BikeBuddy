'use strict';

const {
  LIMITS_ID,
  limitsChangeSchema,
  isReadable,
  newLimits,
  admissionRefusal,
  withRider,
  withoutRider,
  withMoreSpace,
  withAdminSeen,
  withKnownRiders,
  revisionOf,
  toLimitsResponse,
} = require('./riderLimits');
const { MEBIBYTE, limitsItem } = require('../../test/fakes/riderStores');

const NOW = new Date('2026-03-01T12:00:00.000Z');
const minutesAgo = (minutes) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const place = (id, joinedAt = '2026-01-01T00:00:00.000Z') => ({ id, joinedAt, moreSpace: false });
const idsOf = (limits) => limits.riders.map(({ id }) => id);

test('the id of the limits is no app user id the deletion job accepts, nor any token subject', () => {
  // functions/scripts/lib/deletionJob.js, APP_USER_ID_PATTERN; Entra's subjects are base64url.
  expect(LIMITS_ID).not.toMatch(/^[\w-]{1,128}$/);
});

describe('newLimits', () => {
  it('gives everybody with a document a place, more than the limit too', () => {
    const users = Array.from({ length: 21 }, (_, index) => ({
      id: `u${index}`,
      name: 'Never copied',
      createdAt: minutesAgo(index),
    }));

    const limits = newLimits({ users, now: NOW });

    expect(limits).toEqual({
      id: 'service.limits',
      schemaVersion: 1,
      riderLimit: 20,
      spaceLimitBytes: 250 * MEBIBYTE,
      paused: false,
      adminSeen: false,
      riders: users.map(({ id, createdAt }) => place(id, createdAt)),
    });
    expect(isReadable(limits)).toBe(true);
  });

  it('counts a document without a date as joining now', () => {
    expect(newLimits({ users: [{ id: 'u1' }], now: NOW }).riders).toEqual([
      place('u1', NOW.toISOString()),
    ]);
  });
});

describe('isReadable', () => {
  it.each([
    ['the smallest limits', { riderLimit: 1, spaceLimitBytes: 50 * MEBIBYTE }],
    ['the largest limits', { riderLimit: 100, spaceLimitBytes: 5120 * MEBIBYTE, paused: true }],
    ['no riders', { riders: [] }],
  ])('takes %s', (_label, changes) => {
    expect(isReadable(limitsItem(changes))).toBe(true);
  });

  // A typo in the database's own editor is held to the same bounds as the admin page.
  it.each([
    ['no rider', { riderLimit: 0 }],
    ['more than 100 riders', { riderLimit: 101 }],
    ['half a rider', { riderLimit: 1.5 }],
    ['a limit as text', { riderLimit: '20' }],
    ['less than 50 MB', { spaceLimitBytes: 50 * MEBIBYTE - 1 }],
    ['more than 5 GB', { spaceLimitBytes: 5120 * MEBIBYTE + 1 }],
    ['half a byte', { spaceLimitBytes: 60 * MEBIBYTE + 0.5 }],
    ['a pause as text', { paused: 'yes' }],
    ['no word on the admin', { adminSeen: undefined }],
    ['no list of riders', { riders: undefined }],
    ['a rider without an id', { riders: [{ joinedAt: 'x', moreSpace: false }] }],
    ['a rider without a date', { riders: [{ id: 'u1', moreSpace: false }] }],
    ['a rider without the switch', { riders: [{ id: 'u1', joinedAt: 'x' }] }],
  ])('refuses %s', (_label, changes) => {
    expect(isReadable(limitsItem(changes))).toBe(false);
  });
});

describe('admissionRefusal', () => {
  const OPEN = limitsItem({ riderIds: ['u1', 'u2'], riderLimit: 3 });

  it('lets a new rider take the last place', () => {
    expect(admissionRefusal(OPEN, 'new')).toBe('');
  });

  it.each([
    ['ridersFull', { ...OPEN, riderLimit: 2 }],
    ['ridersFull', { ...OPEN, riderLimit: 1 }],
    ['ridersPaused', { ...OPEN, paused: true }],
    ['ridersPaused', { ...OPEN, paused: true, riderLimit: 1 }],
  ])('answers errors.%s to a new rider, never to one with a place', (key, limits) => {
    expect(admissionRefusal(limits, 'new')).toBe(`errors.${key}`);
    expect(admissionRefusal(limits, 'u1')).toBe('');
  });
});

describe('changes to the list', () => {
  const LIMITS = limitsItem({ riderIds: ['u1', 'u2'] });

  it('adds a rider once, without more space', () => {
    const added = withRider(LIMITS, { id: 'u3', joinedAt: minutesAgo(0) });

    expect(added).toEqual({ ...LIMITS, riders: [...LIMITS.riders, place('u3', minutesAgo(0))] });
    expect(withRider(added, { id: 'u3', joinedAt: 'later' })).toBe(added);
  });

  it('takes a rider off, and nobody for an id that is not on it', () => {
    expect(withoutRider(LIMITS, 'u1')).toEqual({ ...LIMITS, riders: [place('u2')] });
    expect(withoutRider(LIMITS, 'u3')).toBe(LIMITS);
  });

  it("switches one rider's space, and nobody's for an id that is not on it", () => {
    expect(withMoreSpace(LIMITS, { riderId: 'u2', moreSpace: true })).toEqual({
      ...LIMITS,
      riders: [place('u1'), { ...place('u2'), moreSpace: true }],
    });
    expect(withMoreSpace(LIMITS, { riderId: 'u3', moreSpace: true })).toBe(LIMITS);
  });

  it('notes the admin once', () => {
    const seen = withAdminSeen({ ...LIMITS, adminSeen: false });

    expect(seen).toEqual({ ...LIMITS, adminSeen: true });
    expect(withAdminSeen(seen)).toBe(seen);
  });
});

describe('withKnownRiders', () => {
  const known = (...ids) => ({
    users: [{ id: LIMITS_ID }, ...ids.map((id) => ({ id, createdAt: minutesAgo(5) }))],
    now: NOW,
  });

  it('changes nothing where the list is right', () => {
    const limits = limitsItem({ riderIds: ['u1', 'u2'] });

    expect(withKnownRiders(limits, known('u2', 'u1'))).toBe(limits);
  });

  it('adds whoever is missing, past the limit too, and keeps what was switched', () => {
    const limits = limitsItem({ riderLimit: 1, riders: [{ ...place('u1'), moreSpace: true }] });

    expect(withKnownRiders(limits, known('u1', 'u2')).riders).toEqual([
      { ...place('u1'), moreSpace: true },
      place('u2', minutesAgo(5)),
    ]);
  });

  it('drops a place without a document after an hour, not before', () => {
    const riders = [
      place('signing-up', minutesAgo(60)),
      place('gone', minutesAgo(60.001)),
      place('undated', 'never'),
      place('u1', minutesAgo(600)),
    ];

    expect(idsOf(withKnownRiders(limitsItem({ riders }), known('u1')))).toEqual([
      'signing-up',
      'u1',
    ]);
  });
});

describe('what the admin page reads and sends', () => {
  const LIMITS = limitsItem({ riderIds: ['u1'] });

  it('answers the limits alone, with their revision', () => {
    expect(toLimitsResponse(LIMITS)).toStrictEqual({
      riderLimit: 20,
      spaceLimitBytes: 250 * MEBIBYTE,
      paused: false,
      revision: revisionOf(LIMITS),
    });
  });

  it('gives every change of a limit a new revision, and a sign-up none', () => {
    const changed = [
      LIMITS,
      { ...LIMITS, riderLimit: 21 },
      { ...LIMITS, spaceLimitBytes: 300 * MEBIBYTE },
      { ...LIMITS, paused: true },
      // Joined without a separator, this one would read like the first.
      { ...LIMITS, riderLimit: 202, spaceLimitBytes: 62144000 },
    ].map(revisionOf);

    expect(new Set(changed).size).toBe(5);
    expect(revisionOf(withRider(LIMITS, { id: 'u2', joinedAt: minutesAgo(0) }))).toBe(changed[0]);
  });

  const accepts = (change) => limitsChangeSchema.safeParse(change).success;

  it.each([
    ['one limit', { riderLimit: 5 }],
    ['the pause alone', { paused: false }],
    ['all three', { riderLimit: 100, spaceLimitBytes: 50 * MEBIBYTE, paused: true }],
  ])('takes %s', (_label, change) => {
    expect(accepts({ ...change, revision: 'r' })).toBe(true);
    expect(accepts(change)).toBe(false);
  });

  it.each([
    ['nothing to change', {}],
    ['101 riders', { riderLimit: 101 }],
    ['more than 5 GB', { spaceLimitBytes: 5120 * MEBIBYTE + 1 }],
    ['a pause that is no switch', { paused: null }],
  ])('refuses %s', (_label, change) => {
    expect(accepts({ ...change, revision: 'r' })).toBe(false);
  });

  it('drops any other field, the list of riders above all', () => {
    const sent = { paused: true, revision: 'r', riders: [], adminSeen: false };

    expect(limitsChangeSchema.parse(sent)).toEqual({ paused: true, revision: 'r' });
  });
});
