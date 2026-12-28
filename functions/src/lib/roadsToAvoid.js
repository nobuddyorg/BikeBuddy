// @ts-check
'use strict';

const { stretchesOf } = require('./motorwayAllowance');

/**
 * @typedef {import('./planRoute').FindRoutes} FindRoutes
 * @typedef {{ avoidTolls?: boolean, avoidFerries?: boolean }} Avoided
 */

/**
 * Asks for every route with what the rider avoids. An alternative may have it all the same: that one is
 * left out, unless no route does without.
 *
 * @param {FindRoutes} findRoutes
 * @param {Avoided} avoided
 * @returns {FindRoutes}
 */
function avoiding(findRoutes, avoided) {
  const isUnwanted = (/** @type {import('./motorwayAllowance').Stretch} */ { toll, ferry }) =>
    (avoided.avoidTolls && toll) || (avoided.avoidFerries && ferry);
  return async (request) => {
    const routes = await findRoutes({ ...request, ...avoided });
    const wanted = routes.filter((legs) => !stretchesOf(legs).some(isUnwanted));
    return wanted.length > 0 ? wanted : routes;
  };
}

module.exports = { avoiding };
