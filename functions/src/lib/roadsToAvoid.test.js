'use strict';

const { avoiding } = require('./roadsToAvoid');
const { stopAt, stretchBetween } = require('../../test/fixtures/stretches');

const REQUEST = { stops: [stopAt(0), stopAt(20)], motorways: false, alternatives: true };
const quiet = stretchBetween({ fromKm: 0, toKm: 10 });
const onward = stretchBetween({ fromKm: 10, toKm: 20 });
const routeWith = (facts) => [{ stretches: [quiet] }, { stretches: [{ ...onward, ...facts }] }];

const PLAIN = routeWith({});
const TOLL = routeWith({ toll: true });
const FERRY = routeWith({ ferry: true });
const BOTH = routeWith({ toll: true, ferry: true });

async function ask(routes, avoided) {
  const findRoutes = vi.fn(async () => routes);
  return { answer: await avoiding(findRoutes, avoided)(REQUEST), findRoutes };
}

describe('avoiding', () => {
  it('asks the routing server for the same route with what to avoid', async () => {
    const avoided = { avoidTolls: true, avoidFerries: false };

    const { findRoutes } = await ask([PLAIN], avoided);

    expect(findRoutes.mock.calls).toEqual([[{ ...REQUEST, ...avoided }]]);
  });

  it.each([
    ['nothing', {}, [TOLL, FERRY, BOTH, PLAIN]],
    ['tolls', { avoidTolls: true }, [FERRY, PLAIN]],
    ['ferries', { avoidFerries: true }, [TOLL, PLAIN]],
    ['both', { avoidTolls: true, avoidFerries: true }, [PLAIN]],
  ])('leaves out the alternatives that have it, with %s to avoid', async (_name, avoided, left) => {
    expect((await ask([TOLL, FERRY, BOTH, PLAIN], avoided)).answer).toStrictEqual(left);
  });

  it('answers what there is where no route does without', async () => {
    expect((await ask([TOLL, BOTH], { avoidTolls: true })).answer).toStrictEqual([TOLL, BOTH]);
  });
});
