'use strict';

const {
  UPLOADS_PER_HOUR,
  mapLoadLimits,
  exportLimits,
  ROUTE_PLAN_LIMITS,
  PLACE_LOOKUP_LIMITS,
  FULL_UPLOAD_BYTES,
  SMALL_UPLOAD_BYTES,
  ROLE_CHECK_LIMITS,
  TooManyRequestsError,
  requestLimits,
  createRateLimiter,
  uploadRateLimits,
  uploadByteLimits,
  collectionSaveLimits,
  refuseOverRate,
} = require('./rateLimit');

const T0 = Date.parse('2026-09-26T10:00:00Z');

describe('createRateLimiter', () => {
  it('allows a full bucket in a burst, then refuses with the wait for the next token', () => {
    const limiter = createRateLimiter({ capacity: 3, refillIntervalMs: 10_000 });

    expect([1, 2, 3].map(() => limiter.take('u1', { nowMs: T0 }))).toEqual([
      { allowed: true },
      { allowed: true },
      { allowed: true },
    ]);
    expect(limiter.take('u1', { nowMs: T0 })).toEqual({ allowed: false, retryAfterSeconds: 10 });
  });

  it('refills one token per interval, and the wait shrinks as it does', () => {
    const limiter = createRateLimiter({ capacity: 1, refillIntervalMs: 10_000 });
    limiter.take('u1', { nowMs: T0 });

    expect(limiter.take('u1', { nowMs: T0 + 4_000 })).toEqual({
      allowed: false,
      retryAfterSeconds: 6,
    });
    expect(limiter.take('u1', { nowMs: T0 + 9_999 })).toEqual({
      allowed: false,
      retryAfterSeconds: 1,
    });
    expect(limiter.take('u1', { nowMs: T0 + 10_000 })).toEqual({ allowed: true });
  });

  it('never refills past its capacity', () => {
    const limiter = createRateLimiter({ capacity: 2, refillIntervalMs: 1_000 });
    limiter.take('u1', { nowMs: T0 });

    const later = T0 + 60_000;
    expect([1, 2, 3].map(() => limiter.take('u1', { nowMs: later }).allowed)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('keeps one bucket per key', () => {
    const limiter = createRateLimiter({ capacity: 1, refillIntervalMs: 10_000 });
    limiter.take('u1', { nowMs: T0 });

    expect(limiter.take('u2', { nowMs: T0 })).toEqual({ allowed: true });
    expect(limiter.take('u1', { nowMs: T0 }).allowed).toBe(false);
  });

  it('takes a cost of several tokens at once, or none of them', () => {
    const limiter = createRateLimiter({ capacity: 10, refillIntervalMs: 1_000 });

    expect(limiter.take('u1', { nowMs: T0, cost: 7 })).toEqual({ allowed: true });
    expect(limiter.take('u1', { nowMs: T0, cost: 5 })).toEqual({
      allowed: false,
      retryAfterSeconds: 2,
    });
    expect(limiter.take('u1', { nowMs: T0, cost: 3 })).toEqual({ allowed: true });
    expect(limiter.take('u1', { nowMs: T0 }).allowed).toBe(false);
  });

  it('forgets the least recently seen key past maxKeys, which then starts full', () => {
    const limiter = createRateLimiter({ capacity: 1, refillIntervalMs: 10_000, maxKeys: 2 });
    limiter.take('u1', { nowMs: T0 });
    limiter.take('u2', { nowMs: T0 });
    expect(limiter.take('u1', { nowMs: T0 }).allowed).toBe(false);

    limiter.take('u3', { nowMs: T0 });

    expect(limiter.take('u2', { nowMs: T0 })).toEqual({ allowed: true });
  });

  it('counts a refused attempt as seen, so it is not the one forgotten', () => {
    const limiter = createRateLimiter({ capacity: 1, refillIntervalMs: 10_000, maxKeys: 2 });
    limiter.take('u1', { nowMs: T0 });
    limiter.take('u2', { nowMs: T0 });
    limiter.take('u1', { nowMs: T0 });

    limiter.take('u3', { nowMs: T0 });

    expect(limiter.take('u1', { nowMs: T0 }).allowed).toBe(false);
  });
});

describe('uploadRateLimits', () => {
  it(`allows ${UPLOADS_PER_HOUR} uploads at once, then one every 36 seconds, by default`, () => {
    expect(UPLOADS_PER_HOUR).toBe(100);
    const limiter = createRateLimiter(uploadRateLimits({}));
    for (let upload = 0; upload < 100; upload++) {
      expect(limiter.take('rider', { nowMs: T0 }).allowed).toBe(true);
    }
    expect(limiter.take('rider', { nowMs: T0 })).toEqual({ allowed: false, retryAfterSeconds: 36 });
    expect(limiter.take('rider', { nowMs: T0 + 36_000 })).toEqual({ allowed: true });
  });

  it('takes the hourly budget from UPLOAD_RATE_LIMIT_PER_HOUR', () => {
    expect(uploadRateLimits({ UPLOAD_RATE_LIMIT_PER_HOUR: '3600' })).toEqual({
      capacity: 3600,
      refillIntervalMs: 1000,
    });
  });

  it.each(['', '0', '-5', '1.5', '10x', ' 10', '05'])(
    'refuses UPLOAD_RATE_LIMIT_PER_HOUR=%j',
    (value) => {
      expect(() => uploadRateLimits({ UPLOAD_RATE_LIMIT_PER_HOUR: value })).toThrow(
        `UPLOAD_RATE_LIMIT_PER_HOUR must be a positive integer, not "${value}"`,
      );
    },
  );
});

describe('uploadByteLimits', () => {
  const GIGABYTE = 1024 ** 3;

  const MEGABYTE = 1024 ** 2;
  const DAY_MS = 24 * 60 * 60 * 1000;

  it.each([
    ['2 GB at once, then 1 GB a day', FULL_UPLOAD_BYTES, 2 * GIGABYTE, GIGABYTE],
    ['250 MB at once, then 50 MB a day', SMALL_UPLOAD_BYTES, 250 * MEGABYTE, 50 * MEGABYTE],
  ])('allows %s, by default', (_label, allowance, atOnce, perDay) => {
    const limiter = createRateLimiter(uploadByteLimits({}, allowance));

    expect(limiter.take('rider', { nowMs: T0, cost: atOnce })).toEqual({ allowed: true });
    const refused = limiter.take('rider', { nowMs: T0, cost: perDay });
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSeconds).toBeCloseTo(DAY_MS / 1000, -1);
    expect(limiter.take('rider', { nowMs: T0 + DAY_MS + 1, cost: perDay })).toEqual({
      allowed: true,
    });
  });

  it('grows with UPLOAD_RATE_LIMIT_PER_HOUR, so a local stack outruns neither limit', () => {
    const allowance = { atOnce: 200, perDay: 100 };
    const limits = uploadByteLimits({ UPLOAD_RATE_LIMIT_PER_HOUR: '1000' }, allowance);

    expect(limits).toEqual({ capacity: 2000, refillIntervalMs: DAY_MS / 1000 });
  });
});

describe('requestLimits', () => {
  it('allows 600 requests at once, then one every 3 seconds, by default', () => {
    expect(requestLimits({})).toEqual({ capacity: 600, refillIntervalMs: 3000 });
  });

  it('takes the requests per hour from REQUEST_RATE_LIMIT_PER_HOUR', () => {
    expect(requestLimits({ REQUEST_RATE_LIMIT_PER_HOUR: '3600' })).toEqual({
      capacity: 3600,
      refillIntervalMs: 1000,
    });
    expect(() => requestLimits({ REQUEST_RATE_LIMIT_PER_HOUR: '0' })).toThrow(
      'REQUEST_RATE_LIMIT_PER_HOUR must be a positive integer, not "0"',
    );
  });

  it('has the admin role looked up once a minute at most', () => {
    expect(ROLE_CHECK_LIMITS).toEqual({ capacity: 1, refillIntervalMs: 60_000 });
  });
});

describe('TooManyRequestsError', () => {
  it('carries what the 429 is made of', () => {
    const refusal = new TooManyRequestsError('errors.busy', 7);

    expect(refusal).toBeInstanceOf(Error);
    expect(refusal).toMatchObject({
      message: 'errors.busy',
      errorKey: 'errors.busy',
      retryAfterSeconds: 7,
    });
  });
});

describe('collectionSaveLimits', () => {
  it('allows 300 saves at once, then one every 12 seconds, by default', () => {
    const limiter = createRateLimiter(collectionSaveLimits({}));
    for (let save = 0; save < 300; save++) {
      expect(limiter.take('rider', { nowMs: T0 }).allowed).toBe(true);
    }

    expect(limiter.take('rider', { nowMs: T0 })).toEqual({ allowed: false, retryAfterSeconds: 12 });
  });

  it('takes the hourly budget a local stack sets for uploads', () => {
    expect(collectionSaveLimits({ UPLOAD_RATE_LIMIT_PER_HOUR: '3600' })).toEqual({
      capacity: 3600,
      refillIntervalMs: 1000,
    });
  });
});

describe('mapLoadLimits and exportLimits', () => {
  it.each([
    ['60 map loads at once, then one every 10 seconds', mapLoadLimits, 60, 10],
    ['5 exports at once, then one every 10 minutes', exportLimits, 5, 600],
  ])('allow %s, by default', (_label, limitsFrom, atOnce, secondsForOne) => {
    const limiter = createRateLimiter(limitsFrom({}));
    for (let request = 0; request < atOnce; request++) {
      expect(limiter.take('rider', { nowMs: T0 }).allowed).toBe(true);
    }

    expect(limiter.take('rider', { nowMs: T0 })).toEqual({
      allowed: false,
      retryAfterSeconds: secondsForOne,
    });
  });

  it.each([
    ['map loads', mapLoadLimits],
    ['exports', exportLimits],
  ])('take the %s per hour from DOWNLOAD_RATE_LIMIT_PER_HOUR', (_label, limitsFrom) => {
    expect(limitsFrom({ DOWNLOAD_RATE_LIMIT_PER_HOUR: '3600' })).toEqual({
      capacity: 3600,
      refillIntervalMs: 1000,
    });
    expect(() => limitsFrom({ DOWNLOAD_RATE_LIMIT_PER_HOUR: '0' })).toThrow(
      'DOWNLOAD_RATE_LIMIT_PER_HOUR must be a positive integer, not "0"',
    );
  });
});

describe('ROUTE_PLAN_LIMITS', () => {
  it('allows 60 plans at once, then one every 30 seconds', () => {
    const limiter = createRateLimiter(ROUTE_PLAN_LIMITS);
    for (let plan = 0; plan < 60; plan++)
      expect(limiter.take('rider', { nowMs: T0 }).allowed).toBe(true);

    expect(limiter.take('rider', { nowMs: T0 })).toEqual({ allowed: false, retryAfterSeconds: 30 });
    expect(limiter.take('rider', { nowMs: T0 + 30_000 })).toEqual({ allowed: true });
  });
});

describe('PLACE_LOOKUP_LIMITS', () => {
  it('allows 60 lookups at once, then one every 30 seconds', () => {
    const limiter = createRateLimiter(PLACE_LOOKUP_LIMITS);
    for (let lookup = 0; lookup < 60; lookup++)
      expect(limiter.take('rider', { nowMs: T0 }).allowed).toBe(true);

    expect(limiter.take('rider', { nowMs: T0 })).toEqual({ allowed: false, retryAfterSeconds: 30 });
    expect(limiter.take('rider', { nowMs: T0 + 30_000 })).toEqual({ allowed: true });
  });
});

describe('refuseOverRate', () => {
  const NOW = new Date(T0);

  it('carries on while the limiter allows', () => {
    const limiter = { take: vi.fn(() => ({ allowed: true })) };

    expect(refuseOverRate(limiter, { userId: 'u1', now: NOW })).toBeNull();
    expect(limiter.take).toHaveBeenCalledWith('u1', { nowMs: T0, cost: 1 });
  });

  it('spends the cost the caller names', () => {
    const limiter = { take: vi.fn(() => ({ allowed: true })) };

    refuseOverRate(limiter, { userId: 'u1', now: NOW, cost: 512 });

    expect(limiter.take).toHaveBeenCalledWith('u1', { nowMs: T0, cost: 512 });
  });

  it('answers 429 with Retry-After and errors.rateLimited once it refuses', () => {
    const limiter = { take: () => ({ allowed: false, retryAfterSeconds: 12 }) };

    expect(refuseOverRate(limiter, { userId: 'u1', now: NOW })).toEqual({
      status: 429,
      headers: { 'Retry-After': '12' },
      jsonBody: { error: 'errors.rateLimited' },
    });
  });

  it('answers with the error key the caller names', () => {
    const limiter = { take: () => ({ allowed: false, retryAfterSeconds: 12 }) };
    const errorKey = 'errors.routeRateLimited';

    expect(refuseOverRate(limiter, { userId: 'u1', now: NOW, errorKey }).jsonBody).toEqual({
      error: errorKey,
    });
  });
});
