'use strict';

const { createRequestGate } = require('./requestGate');
const { createRateLimiter } = require('./rateLimit');

const T0 = Date.parse('2026-09-26T10:00:00Z');
const MINUTE_MS = 60_000;

function setUp({ isAdmin = vi.fn(async (userId) => userId === 'admin') } = {}) {
  const gate = createRequestGate({
    requests: createRateLimiter({ capacity: 2, refillIntervalMs: 3 * MINUTE_MS }),
    roleChecks: createRateLimiter({ capacity: 1, refillIntervalMs: MINUTE_MS }),
    isAdmin,
  });
  const fill = async (userId) => {
    await gate.admit(userId, T0);
    await gate.admit(userId, T0);
  };
  return { gate, fill, isAdmin };
}

const REFUSED = { errorKey: 'errors.requestRateLimited', retryAfterSeconds: 180 };

describe('createRequestGate', () => {
  it('refuses a rider past the limit, and nobody else', async () => {
    const { gate, fill } = setUp();
    await fill('u1');

    await expect(gate.admit('u1', T0)).rejects.toMatchObject(REFUSED);
    await expect(gate.admit('u2', T0)).resolves.toBeUndefined();
  });

  it('reads no role within the limit, and once a minute for a flood past it', async () => {
    const { gate, fill, isAdmin } = setUp();
    await fill('u1');
    expect(isAdmin).not.toHaveBeenCalled();

    for (const seconds of [0, 1, 59]) {
      await expect(gate.admit('u1', T0 + seconds * 1000)).rejects.toThrow();
    }
    expect(isAdmin.mock.calls).toEqual([['u1']]);

    await expect(gate.admit('u1', T0 + MINUTE_MS)).rejects.toThrow();
    expect(isAdmin).toHaveBeenCalledTimes(2);
  });

  it('never refuses the admin, not even requests sent at the same moment', async () => {
    const { gate, fill, isAdmin } = setUp();
    await fill('admin');

    const burst = Array.from({ length: 20 }, () => gate.admit('admin', T0));

    await expect(Promise.all(burst)).resolves.toHaveLength(20);
    expect(isAdmin).toHaveBeenCalledTimes(1);
  });

  it('refuses a former admin once the role is looked up again', async () => {
    const isAdmin = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
    const { gate, fill } = setUp({ isAdmin });
    await fill('u1');
    await gate.admit('u1', T0);

    await expect(gate.admit('u1', T0 + MINUTE_MS)).rejects.toMatchObject({
      errorKey: REFUSED.errorKey,
    });
  });
});
