// The static suite's admin page: /api/v1/admin/* over riders kept in memory. No Playwright here:
// functions/test/unit/e2eMockContract.test.js sends the same requests to the real handlers (#574).

const MEGABYTE = 1024 ** 2;

export interface MockRider {
  id: string;
  name: string | null;
  joinedAt: string;
  usedBytes: number;
  moreSpace: boolean;
  isAdmin: boolean;
}

interface Limits {
  riderLimit: number;
  spaceLimitBytes: number;
  paused: boolean;
}

export const NOT_ADMIN = { error: 'errors.notAdmin' };
export const RIDERS_FULL = { error: 'errors.ridersFull' };
export const RIDERS_PAUSED = { error: 'errors.ridersPaused' };
const LIMITS_CHANGED = { error: 'errors.limitsChanged' };
const RIDER_NOT_FOUND = { error: 'errors.riderNotFound' };

export const mockRider = (rider: Pick<MockRider, 'id'> & Partial<MockRider>): MockRider => ({
  name: null,
  joinedAt: '2026-01-01T00:00:00.000Z',
  usedBytes: 0,
  moreSpace: false,
  isAdmin: false,
  ...rider,
});

export function createRiderApi({ riders }: { riders: MockRider[] }) {
  let stored = riders;
  let limits: Limits = { riderLimit: 20, spaceLimitBytes: 250 * MEGABYTE, paused: false };
  const limitsAnswer = () => ({
    ...limits,
    revision: [limits.riderLimit, limits.spaceLimitBytes, limits.paused].join('-'),
  });

  return {
    /** The limits as stored now, or changed as another device would. */
    limits: () => limits,
    changeElsewhere: (change: Partial<Limits>) => {
      limits = { ...limits, ...change };
    },
    /** As if this rider had deleted their account. */
    leave: (riderId: string) => {
      stored = stored.filter(({ id }) => id !== riderId);
    },
    list: () => ({ status: 200, body: { limits: limitsAnswer(), riders: stored } }),
    changeLimits: ({ revision, ...change }: Partial<Limits> & { revision: string }) => {
      if (revision !== limitsAnswer().revision) return { status: 409, body: LIMITS_CHANGED };
      limits = { ...limits, ...change };
      return { status: 200, body: limitsAnswer() };
    },
    changeRider: (riderId: string, { moreSpace }: { moreSpace: boolean }) => {
      if (!stored.some(({ id }) => id === riderId)) return { status: 404, body: RIDER_NOT_FOUND };
      stored = stored.map((rider) => (rider.id === riderId ? { ...rider, moreSpace } : rider));
      return { status: 200, body: { id: riderId, moreSpace } };
    },
  };
}

export type RiderApi = ReturnType<typeof createRiderApi>;
