import { describe, it, expect, vi } from 'vitest';
import { createRouteQueue } from '../src/lib/routeQueue.js';

const wish = (number) => ({ dayId: `d${number}`, routeId: `r${number}` });
const LIMITED = 429;

/** A queue whose requests the test answers, and whose waiting it ends. */
function setUp() {
  const requests = [];
  const waiting = [];
  const onRoute = vi.fn();
  const onChange = vi.fn();
  const queue = createRouteQueue({
    ask: ({ dayId, routeId }) =>
      new Promise((resolve) => {
        requests.push({ dayId, routeId, resolve });
      }),
    schedule(callback, delayMs) {
      const timer = { callback, delayMs, isCancelled: false };
      waiting.push(timer);
      return () => {
        timer.isCancelled = true;
      };
    },
    onRoute,
    onChange,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return {
    queue,
    onRoute,
    onChange,
    waiting,
    asked: () => requests.map(({ dayId }) => dayId),
    delays: () => waiting.map(({ delayMs }) => delayMs),
    states: (...days) => days.map((dayId) => queue.status(dayId).state),
    /** Answers the last request, with the route it asked for unless told otherwise. */
    async answer(outcome) {
      const { routeId, resolve } = requests.at(-1);
      resolve(outcome ?? { answer: { routeId, distanceKm: 1 } });
      await settle();
    },
    async wait() {
      waiting.at(-1).callback();
      await settle();
    },
  };
}

describe('the routes of a trip', () => {
  it('are asked for one at a time, in the order of the days', async () => {
    const { queue, asked, answer, onRoute, states } = setUp();
    queue.want([wish(1), wish(2)]);

    expect(asked()).toEqual(['d1']);
    expect(states('d1', 'd2', 'd3')).toEqual(['asking', 'waiting', '']);
    expect(queue.status('d2')).toEqual({ state: 'waiting', problem: '' });
    await answer();
    expect(asked()).toEqual(['d1', 'd2']);
    expect(states('d1', 'd2')).toEqual(['', 'asking']);
    await answer();
    expect(onRoute.mock.calls).toEqual([
      [{ routeId: 'r1', distanceKm: 1 }],
      [{ routeId: 'r2', distanceKm: 1 }],
    ]);
    expect(asked()).toHaveLength(2);
    expect(queue.status('d2')).toEqual({ state: '', problem: '' });
  });

  it('start with the day that is selected', async () => {
    const { queue, asked, answer } = setUp();
    queue.select('d3');
    queue.want([wish(1), wish(2), wish(3), wish(4)]);
    queue.select('d4');
    await answer();
    await answer();

    expect(asked()).toEqual(['d3', 'd4', 'd1']);
  });

  it('are asked for once where two days have the same', async () => {
    const { queue, asked, answer, states } = setUp();
    queue.want([wish(1), { dayId: 'd2', routeId: 'r1' }, wish(3)]);
    expect(states('d1', 'd2')).toEqual(['asking', 'asking']);
    await answer();

    expect(asked()).toEqual(['d1', 'd3']);
  });

  it('tell the page about every change', async () => {
    const { queue, answer, onChange, states } = setUp();
    const seen = [];
    onChange.mockImplementation(() => seen.push(states('d1')[0]));
    queue.want([wish(1)]);
    await answer({ status: 400, problem: 'No route' });
    queue.retry('d1');

    expect(seen).toEqual(['waiting', 'asking', 'failed', 'waiting', 'asking']);
  });
});

describe('an answer', () => {
  it('that comes too late is left aside', async () => {
    const { queue, answer, asked, onRoute, states } = setUp();
    queue.want([wish(1)]);
    queue.want([{ dayId: 'd1', routeId: 'new' }]);
    expect(asked()).toHaveLength(1);
    expect(states('d1')).toEqual(['waiting']);
    await answer();

    expect(onRoute).not.toHaveBeenCalled();
    expect(asked()).toEqual(['d1', 'd1']);
  });

  it('for a route nobody wants any more is no failure either', async () => {
    const { queue, answer, waiting, states } = setUp();
    queue.want([wish(1)]);
    queue.want([wish(2)]);
    await answer({ status: 503 });

    expect(waiting).toEqual([]);
    expect(states('d2')).toEqual(['asking']);
  });

  it('with another route than the trip on screen has is not asked for again and again', async () => {
    const { queue, answer, asked, onRoute } = setUp();
    queue.want([wish(1)]);
    await answer({ answer: { routeId: 'other' } });

    expect(onRoute).not.toHaveBeenCalled();
    expect(queue.status('d1')).toEqual({ state: 'failed', problem: '' });
    expect(asked()).toHaveLength(1);
  });
});

describe('a refusal', () => {
  it.each([400, 401, 404, 409, 499])('with status %i is final for its day only', async (status) => {
    const { queue, answer, asked, waiting } = setUp();
    queue.want([wish(1), wish(2)]);
    await answer({ status, problem: 'No route' });

    expect(queue.status('d1')).toEqual({ state: 'failed', problem: 'No route' });
    expect(asked()).toEqual(['d1', 'd2']);
    expect(waiting).toEqual([]);
  });

  it('for too many requests waits as long as it says, however often', async () => {
    const { queue, answer, wait, asked, delays, states } = setUp();
    queue.want([wish(1), wish(2)]);
    await answer({ status: LIMITED, retryAfterMs: 5000 });
    expect(asked()).toHaveLength(1);
    expect(states('d1')).toEqual(['waiting']);
    // A change meanwhile does not end the pause.
    queue.want([wish(1), wish(2)]);
    expect(asked()).toHaveLength(1);
    await wait();
    await answer({ status: LIMITED, retryAfterMs: 100 });
    await wait();
    await answer({ status: LIMITED });
    await wait();
    await answer();

    expect(delays()).toEqual([5000, 100, 2000]);
    expect(asked()).toEqual(['d1', 'd1', 'd1', 'd1', 'd2']);
  });

  it.each([[{}], [{ status: 408 }], [{ status: 500 }], [{ status: 503 }]])(
    'that may pass (%o) is tried three times, each later',
    async (outcome) => {
      const { queue, answer, wait, asked, delays, states } = setUp();
      queue.want([wish(1), wish(2)]);
      await answer(outcome);
      await wait();
      await answer(outcome);
      await wait();
      await answer({ ...outcome, problem: 'Later' });

      expect(delays()).toEqual([2000, 4000]);
      expect(states('d1', 'd2')).toEqual(['failed', 'asking']);
      expect(queue.status('d1').problem).toBe('Later');
      expect(asked()).toEqual(['d1', 'd1', 'd1', 'd2']);
    },
  );

  it('waits longer if it asks for that', async () => {
    const { queue, answer, delays } = setUp();
    queue.want([wish(1)]);
    await answer({ status: 503, retryAfterMs: 9000 });

    expect(delays()).toEqual([9000]);
  });

  it('is forgotten when the rider asks once more, with all its tries', async () => {
    const { queue, answer, wait, asked, states, delays } = setUp();
    queue.want([wish(1)]);
    for (const isLast of [false, false, true]) {
      await answer({ status: 503 });
      if (!isLast) await wait();
    }
    queue.retry('nobody');
    expect(asked()).toHaveLength(3);
    queue.retry('d1');

    expect(asked()).toHaveLength(4);
    expect(states('d1')).toEqual(['asking']);
    await answer({ status: 503 });
    expect(delays()).toEqual([2000, 4000, 2000]);
  });

  it('is kept with its route, and forgotten with another', async () => {
    const { queue, answer, asked, states } = setUp();
    queue.want([wish(1)]);
    await answer({ status: 400 });
    queue.want([wish(1)]);
    expect(states('d1')).toEqual(['failed']);
    queue.want([]);
    queue.want([wish(1)]);

    expect(states('d1')).toEqual(['asking']);
    expect(asked()).toHaveLength(2);
  });
});

describe('a trip that is closed', () => {
  it('asks for nothing more', async () => {
    const { queue, answer, asked, onRoute, waiting } = setUp();
    queue.want([wish(1), wish(2)]);
    queue.stop();
    await answer();

    expect(onRoute).not.toHaveBeenCalled();
    expect(asked()).toHaveLength(1);
    expect(waiting).toEqual([]);
  });

  it('does not wait either', async () => {
    const { queue, answer, waiting } = setUp();
    queue.want([wish(1)]);
    await answer({ status: 503 });
    queue.stop();

    expect(waiting[0].isCancelled).toBe(true);
  });
});
