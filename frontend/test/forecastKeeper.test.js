import { describe, expect, it, vi } from 'vitest';
import { createForecastKeeper, MOST_PLACES, PAUSE_MS } from '../src/lib/forecastKeeper.js';

const COLMAR = { lat: 48.0794, lon: 7.3585 };
const BELFORT = { lat: 47.638, lon: 6.8628 };
const [IN_COLMAR, IN_BELFORT] = ['48.08,7.36', '47.64,6.86'];
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const START_MS = 5 * HOUR_MS;

/** A keeper whose requests the test answers, and whose clock and waiting it moves. */
function setUp() {
  let nowMs = START_MS;
  const requests = [];
  const waiting = [];
  const onChange = vi.fn();
  const keeper = createForecastKeeper({
    ask: (keys) =>
      new Promise((resolve) => {
        requests.push({ keys, resolve });
      }),
    now: () => nowMs,
    schedule(callback, delayMs) {
      const timer = { callback, delayMs, isCancelled: false };
      waiting.push(timer);
      return () => {
        timer.isCancelled = true;
      };
    },
    onChange,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return {
    keeper,
    waiting,
    onChange,
    asked: () => requests.map(({ keys }) => keys),
    known: () => [...keeper.status().forecast.keys()],
    state: () => keeper.status().state,
    pass: (ms) => void (nowMs += ms),
    /** Answers the last request with a forecast of all it asked for, unless told otherwise. */
    async answer(outcome) {
      const { keys, resolve } = requests.at(-1);
      resolve(outcome ?? { forecast: new Map(keys.map((key) => [key, `of ${key}`])) });
      await settle();
    },
  };
}

const REFUSED = { isRefused: true };
const NO_CONNECTION = {};

describe('the forecast of a trip', () => {
  it('is asked for once, all places together and each only once', async () => {
    const { keeper, asked, answer, state, known, onChange } = setUp();
    expect(keeper.status()).toEqual({
      ...{ state: 'none', isAsking: false, forecast: new Map(), askedAtMs: undefined },
    });

    keeper.want([COLMAR, BELFORT, { lat: 48.0801, lon: 7.3601 }]);
    expect(asked()).toEqual([[IN_COLMAR, IN_BELFORT]]);
    expect(state()).toBe('asking');
    expect(onChange).not.toHaveBeenCalled();

    keeper.want([COLMAR, BELFORT]);
    await answer();
    keeper.want([COLMAR, BELFORT]);
    expect(asked()).toHaveLength(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(known()).toEqual([IN_COLMAR, IN_BELFORT]);
    expect(keeper.status()).toMatchObject({ state: 'there', askedAtMs: START_MS });
  });

  it('is told to be on its way, also where something is known already', async () => {
    const { keeper, answer, state, pass } = setUp();
    keeper.want([COLMAR]);
    expect(keeper.status().isAsking).toBe(true);
    await answer();
    expect(keeper.status().isAsking).toBe(false);

    keeper.want([COLMAR, BELFORT]);
    expect(state()).toBe('there');
    expect(keeper.status().isAsking).toBe(true);
    // What is on its way is not for these.
    keeper.want([COLMAR]);
    expect(keeper.status().isAsking).toBe(false);
    await answer();
    pass(3 * HOUR_MS);
    expect(keeper.status().isAsking).toBe(false);
  });

  it('is asked for again after two hours, and there meanwhile', async () => {
    const { keeper, asked, answer, pass, state } = setUp();
    keeper.want([COLMAR]);
    await answer();

    pass(2 * HOUR_MS - 1);
    keeper.want([COLMAR]);
    expect(asked()).toHaveLength(1);
    pass(1);
    keeper.want([COLMAR]);
    expect(asked()).toHaveLength(2);
    expect(state()).toBe('there');
    expect(keeper.status().askedAtMs).toBe(START_MS);
    await answer();
    expect(keeper.status().askedAtMs).toBe(START_MS + 2 * HOUR_MS);
  });

  it('is asked for new places alone, and is as old as its oldest part', async () => {
    const { keeper, asked, answer, pass, known } = setUp();
    keeper.want([COLMAR]);
    await answer();
    pass(HOUR_MS);

    keeper.want([COLMAR, BELFORT]);
    expect(asked()[1]).toEqual([IN_BELFORT]);
    await answer();
    expect(known()).toEqual([IN_COLMAR, IN_BELFORT]);
    expect(keeper.status().askedAtMs).toBe(START_MS);

    keeper.want([BELFORT]);
    expect(known()).toEqual([IN_BELFORT]);
    expect(keeper.status().askedAtMs).toBe(START_MS + HOUR_MS);
  });

  it('tells of places that are wanted anew and known already, once', async () => {
    const { keeper, asked, answer, onChange } = setUp();
    keeper.want([COLMAR]);
    await answer();
    keeper.stop();
    expect(keeper.status()).toMatchObject({ state: 'none', forecast: new Map() });
    onChange.mockClear();

    keeper.want([COLMAR]);
    keeper.want([COLMAR]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(asked()).toHaveLength(1);
  });

  it('is asked for in parts where there are many places, one after the other', async () => {
    const { keeper, asked, answer, onChange } = setUp();
    const places = Array.from({ length: MOST_PLACES + 1 }, (_, index) => ({ lat: index, lon: 7 }));
    keeper.want(places);
    expect(asked().map((keys) => keys.length)).toEqual([MOST_PLACES]);

    await answer();
    expect(asked().map((keys) => keys.length)).toEqual([MOST_PLACES, 1]);
    expect(onChange).not.toHaveBeenCalled();
    await answer();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(keeper.status().forecast.size).toBe(MOST_PLACES + 1);
  });

  it('is asked for what was wanted meanwhile, once the answer is there', async () => {
    const { keeper, asked, answer, known } = setUp();
    keeper.want([COLMAR]);
    keeper.want([BELFORT]);
    expect(asked()).toHaveLength(1);

    await answer();
    expect(asked()).toEqual([[IN_COLMAR], [IN_BELFORT]]);
    await answer();
    expect(known()).toEqual([IN_BELFORT]);
  });

  it('is kept when it comes too late for the panel, and asks for no more', async () => {
    const { keeper, asked, answer, known } = setUp();
    keeper.want([COLMAR]);
    keeper.stop();
    await answer();
    keeper.want([COLMAR]);
    expect(asked()).toHaveLength(1);
    expect(known()).toEqual([IN_COLMAR]);
  });

  it('does not ask again for a place the service left out', async () => {
    const { keeper, asked, answer, state } = setUp();
    keeper.want([COLMAR]);
    await answer({ forecast: new Map() });
    keeper.want([COLMAR]);
    expect(asked()).toHaveLength(1);
    expect(state()).toBe('there');
  });
});

describe('a service that does not answer', () => {
  it('is asked a second time at once, then left alone for a quarter of an hour', async () => {
    const { keeper, asked, answer, state, onChange, pass, waiting } = setUp();
    keeper.want([COLMAR]);
    await answer(NO_CONNECTION);
    expect(asked()).toHaveLength(2);
    expect(state()).toBe('asking');

    await answer(NO_CONNECTION);
    expect(asked()).toHaveLength(2);
    expect(state()).toBe('down');
    expect(onChange).toHaveBeenCalledTimes(1);

    pass(5 * MINUTE_MS);
    keeper.want([COLMAR]);
    expect(asked()).toHaveLength(2);
    expect(waiting.map(({ delayMs }) => delayMs)).toEqual([10 * MINUTE_MS]);
    waiting[0].callback();
    expect(onChange).toHaveBeenCalledTimes(2);

    pass(10 * MINUTE_MS);
    keeper.want([COLMAR]);
    expect(asked()).toHaveLength(3);
  });

  it('may answer the second time', async () => {
    const { keeper, answer, state } = setUp();
    keeper.want([COLMAR]);
    await answer(NO_CONNECTION);
    await answer();
    expect(state()).toBe('there');
  });

  it('is not asked a second time where it refused', async () => {
    const { keeper, asked, answer, state } = setUp();
    keeper.want([COLMAR]);
    await answer(REFUSED);
    expect(asked()).toHaveLength(1);
    expect(state()).toBe('down');
  });

  it('waits only once, and not for a panel that is closed', async () => {
    const { keeper, answer, waiting } = setUp();
    keeper.want([COLMAR]);
    await answer(REFUSED);
    keeper.want([COLMAR]);
    keeper.want([COLMAR]);
    keeper.stop();
    expect(waiting.map(({ isCancelled }) => isCancelled)).toEqual([true, true]);
  });

  it('is asked at once when the rider says so', async () => {
    const { keeper, asked, answer, state } = setUp();
    keeper.want([COLMAR]);
    await answer(REFUSED);

    keeper.retry();
    expect(state()).toBe('asking');
    keeper.retry();
    expect(asked()).toHaveLength(2);
    await answer();
    expect(state()).toBe('there');
  });

  it('leaves the rest of the places for later, with what came before', async () => {
    const { keeper, asked, answer, state } = setUp();
    keeper.want(
      Array.from({ length: 2 * MOST_PLACES + 1 }, (_, index) => ({ lat: index, lon: 7 })),
    );
    await answer();
    await answer(REFUSED);
    expect(asked()).toHaveLength(2);
    expect(state()).toBe('down');
    expect(keeper.status().forecast.size).toBe(MOST_PLACES);
  });

  it('is no matter for places that are fresh', async () => {
    const { keeper, answer, state } = setUp();
    keeper.want([COLMAR]);
    await answer();
    keeper.want([BELFORT]);
    await answer(REFUSED);
    expect(state()).toBe('down');
    keeper.want([COLMAR]);
    expect(state()).toBe('there');
  });

  it('leaves what is known for a day, however long it is down', async () => {
    const { keeper, answer, pass, state, known } = setUp();
    keeper.want([COLMAR]);
    await answer();

    pass(24 * HOUR_MS - PAUSE_MS);
    keeper.want([COLMAR]);
    await answer(REFUSED);
    expect(state()).toBe('down');
    pass(PAUSE_MS - 1);
    expect(known()).toEqual([IN_COLMAR]);
    expect(state()).toBe('down');
    pass(1);
    expect(known()).toEqual([]);
    expect(keeper.status()).toMatchObject({ state: 'asking', askedAtMs: undefined });
  });
});

describe('the forecast that a page before this one had', () => {
  const kept = (...keys) => new Map(keys.map((key) => [key, `kept of ${key}`]));

  it('is there without asking, and as old as it is', () => {
    const { keeper, asked } = setUp();
    keeper.learn(kept(IN_COLMAR), START_MS - HOUR_MS);
    keeper.want([COLMAR]);
    expect(asked()).toEqual([]);
    expect(keeper.status()).toEqual({
      ...{ state: 'there', isAsking: false, askedAtMs: START_MS - HOUR_MS },
      forecast: kept(IN_COLMAR),
    });
  });

  it('is asked for again when it is old, and there meanwhile', async () => {
    const { keeper, asked, answer, known } = setUp();
    keeper.learn(kept(IN_COLMAR), START_MS - 2 * HOUR_MS);
    keeper.want([COLMAR]);
    expect(asked()).toEqual([[IN_COLMAR]]);
    expect(known()).toEqual([IN_COLMAR]);
    await answer();
    expect(keeper.status().askedAtMs).toBe(START_MS);
  });

  it('takes the place of nothing this page was answered', async () => {
    const { keeper, answer } = setUp();
    keeper.want([COLMAR]);
    await answer();
    keeper.learn(kept(IN_COLMAR, IN_BELFORT), START_MS - HOUR_MS);
    keeper.want([COLMAR]);
    expect(keeper.status().forecast.get(IN_COLMAR)).toBe(`of ${IN_COLMAR}`);
    expect(keeper.status().askedAtMs).toBe(START_MS);
    keeper.want([COLMAR, BELFORT]);
    expect(keeper.status().forecast.get(IN_BELFORT)).toBe(`kept of ${IN_BELFORT}`);
    expect(keeper.status().askedAtMs).toBe(START_MS - HOUR_MS);
  });
});
