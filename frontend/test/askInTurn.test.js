import { describe, expect, it, vi } from 'vitest';
import { askInTurn } from '../src/lib/askInTurn.js';

/** Asks for `items` of a server that answers what is listed for each, one after the other. */
async function askFor(items, { outcomes, isWanted }) {
  const pause = vi.fn(async () => {});
  const ask = vi.fn(async (item) => outcomes[item].shift());
  const learned = [];
  const learn = (item, answer) => learned.push([item, answer]);
  const result = await askInTurn(items, { ask, learn, pause, restMs: 30_000, isWanted });
  return {
    ...result,
    learned,
    asked: ask.mock.calls.map(([item]) => item),
    pauses: pause.mock.calls.map(([delayMs]) => delayMs),
  };
}

const TOO_MANY = { status: 429, problem: 'slow down' };
const DOWN = { status: 503, problem: 'down' };

describe('askInTurn', () => {
  it('asks for one after the other', async () => {
    const asked = await askFor(['a', 'b'], {
      outcomes: { a: [{ answer: 1 }], b: [{ answer: 2 }] },
    });
    expect(asked).toEqual({
      problem: '',
      status: 0,
      learned: [
        ['a', 1],
        ['b', 2],
      ],
      asked: ['a', 'b'],
      pauses: [],
    });
  });

  it('waits as long as the server says, else as long as it is known to need, and never gives up', async () => {
    const outcomes = {
      a: [{ ...TOO_MANY, retryAfterMs: 5000 }, TOO_MANY, TOO_MANY, TOO_MANY, { answer: 1 }],
    };
    const { problem, learned, pauses } = await askFor(['a'], { outcomes });
    expect([problem, learned]).toEqual(['', [['a', 1]]]);
    expect(pauses).toEqual([5000, 30_000, 30_000, 30_000]);
  });

  it('tries a passing trouble three times and then says it', async () => {
    const { problem, asked, pauses } = await askFor(['a', 'b'], {
      outcomes: { a: [{ problem: 'offline' }, { status: 408 }, DOWN] },
    });
    expect([problem, asked, pauses]).toEqual(['down', ['a', 'a', 'a'], [2000, 4000]]);
  });

  it('counts the troubles of each one by itself', async () => {
    const outcomes = { a: [DOWN, DOWN, { answer: 1 }], b: [DOWN, DOWN, { answer: 2 }] };
    const { problem, learned } = await askFor(['a', 'b'], { outcomes });
    expect([problem, learned.length]).toEqual(['', 2]);
  });

  it('does not repeat what was refused', async () => {
    const outcomes = { a: [{ status: 400, problem: 'no' }], b: [] };
    expect(await askFor(['a', 'b'], { outcomes })).toMatchObject({
      problem: 'no',
      status: 400,
      asked: ['a'],
    });
  });

  it('has no word for a refusal without one', async () => {
    expect((await askFor(['a'], { outcomes: { a: [{ status: 400 }] } })).problem).toBe('');
  });

  it('stops as soon as nobody waits for it', async () => {
    let left = 1;
    const isWanted = () => (left -= 1) >= 0;
    const outcomes = { a: [{ answer: 1 }], b: [{ answer: 2 }] };
    expect(await askFor(['a', 'b'], { outcomes, isWanted })).toMatchObject({
      problem: '',
      asked: ['a'],
    });
  });
});
