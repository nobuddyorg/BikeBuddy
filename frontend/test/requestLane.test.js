import { describe, expect, it } from 'vitest';
import { createLane } from '../src/lib/requestLane.js';

/** Requests that are answered by hand, and what was asked for so far. */
function requests() {
  const asked = [];
  const answers = new Map();
  const ask = (name) => () => {
    asked.push(name);
    return new Promise((resolve, reject) => answers.set(name, { resolve, reject }));
  };
  return { asked, ask, answer: (name) => answers.get(name) };
}
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe('a lane', () => {
  it('asks for the next once the one before is answered', async () => {
    const { asked, ask, answer } = requests();
    const lane = createLane();
    const [first, second] = [lane(ask('town')), lane(ask('petrol'))];
    await settled();
    expect(asked).toEqual(['town']);

    answer('town').resolve('Odern');
    expect(await first).toBe('Odern');
    await settled();
    expect(asked).toEqual(['town', 'petrol']);

    answer('petrol').resolve('Avia');
    expect(await second).toBe('Avia');
  });

  it('goes on after a failure, which only who asked hears of', async () => {
    const { ask, answer } = requests();
    const lane = createLane();
    const [first, second] = [lane(ask('town')), lane(ask('petrol'))];
    await settled();

    answer('town').reject(new Error('lost'));
    await expect(first).rejects.toThrow('lost');
    await settled();

    answer('petrol').resolve('Avia');
    expect(await second).toBe('Avia');
  });

  it('leaves out what nobody waits for any more', async () => {
    const { asked, ask, answer } = requests();
    const lane = createLane();
    let isOpen = true;
    const [first, second] = [lane(ask('town')), lane(ask('petrol'), { isWanted: () => isOpen })];
    await settled();

    isOpen = false;
    answer('town').resolve('Odern');
    await first;

    expect(await second).toBeUndefined();
    expect(asked).toEqual(['town']);
  });

  it('is one of its own', async () => {
    const { asked, ask } = requests();

    createLane()(ask('town'));
    createLane()(ask('route'));
    await settled();

    expect(asked).toEqual(['town', 'route']);
  });
});
