// @ts-check
'use strict';

const db = require('./db');
const {
  LIMITS_ID,
  isReadable,
  newLimits,
  riderOf,
  withoutRider,
  withKnownRiders,
} = require('./riderLimits');

/** @typedef {import('./riderLimits').Limits} Limits */
/** @typedef {{ usersContainer: () => any, now: () => Date }} LimitsStore */

// Each 412 means another change landed first, and of sign-ups there are never more than places.
const MAX_CHANGE_ATTEMPTS = 100;

/**
 * @param {any} container
 * @returns {Promise<Limits | undefined>} undefined before the item was first needed
 * @throws for an item a hand edit left unreadable: no new rider gets in on a guess
 */
async function readLimits(container) {
  const item = await db.readItem(container, { id: LIMITS_ID, partitionKey: LIMITS_ID });
  if (item && !isReadable(item)) throw new Error('The stored limits are not readable');
  return item;
}

/**
 * The limits item, created on first need with everybody who already has a document.
 *
 * @param {LimitsStore} store
 * @returns {Promise<Limits>}
 */
async function loadLimits({ usersContainer, now }) {
  const container = usersContainer();
  const stored = await readLimits(container);
  if (stored) return stored;
  const users = await db.listUsers(container);
  return db.createItemOrReadExisting(container, {
    document: newLimits({ users, now: now() }),
    partitionKey: LIMITS_ID,
  });
}

/** @returns {Promise<Limits | undefined>} undefined when the item changed or went since it was read */
async function replaceUnlessChanged(container, limits) {
  try {
    return await db.replaceItemIfMatch(container, {
      document: limits,
      partitionKey: LIMITS_ID,
      etag: limits._etag,
    });
  } catch (replaceError) {
    const { code } = /** @type {{ code?: number }} */ (replaceError);
    if (code !== 412 && code !== 404) throw replaceError;
    return undefined;
  }
}

/**
 * Applies `change` to the latest limits under their ETag, so two sign-ups never share a place;
 * nothing is written when it answers the very limits it was given.
 *
 * @template {Limits | undefined} Loaded
 * @param {any} container
 * @param {{ load: () => Promise<Loaded>, change: (limits: Loaded) => Loaded | Promise<Loaded> }} update
 * @returns {Promise<Loaded>}
 */
async function applyChange(container, { load, change }) {
  for (let attempt = 1; attempt <= MAX_CHANGE_ATTEMPTS; attempt++) {
    const current = await load();
    const next = await change(current);
    if (next === current) return current;
    const saved = await replaceUnlessChanged(container, next);
    if (saved) return /** @type {Loaded} */ (saved);
  }
  throw new Error(`The limits changed ${MAX_CHANGE_ATTEMPTS} times while being changed`);
}

/** @param {LimitsStore} store @param {(limits: Limits) => Limits | Promise<Limits>} change */
const changeLimits = (store, change) =>
  applyChange(store.usersContainer(), { load: () => loadLimits(store), change });

/**
 * For the admin page: everybody with a document, and the rider list brought in line with them.
 * The documents are listed after the limits are read, so a place freed meanwhile stays free.
 *
 * @param {LimitsStore} store
 * @returns {Promise<{ limits: Limits, users: import('./riderLimits').User[] }>}
 */
async function repairRiders(store) {
  /** @type {any} assigned by the change, which always runs */
  let users;
  const limits = await changeLimits(store, async (current) => {
    users = await db.listUsers(store.usersContainer());
    return withKnownRiders(current, { users, now: store.now() });
  });
  return { limits, users };
}

/**
 * For what must work without the limits: a failure is logged and `fallback` answered instead.
 *
 * @template Answer, Fallback
 * @param {() => Promise<Answer>} work
 * @param {Fallback} fallback
 * @returns {Promise<Answer | Fallback>}
 */
async function despiteUnreadableLimits(work, fallback) {
  try {
    return await work();
  } catch (failure) {
    const { code, message } = /** @type {Error & { code?: number }} */ (failure);
    // Never a store's own message: this runs in the deletion job too, whose log is public.
    console.error(`limits: carried on without them (${code ?? message})`);
    return fallback;
  }
}

/**
 * What the limits hold on one rider, for their data export; `null` when that is nothing or unreadable.
 *
 * @param {{ usersContainer: () => any, userId: string }} rider
 */
const exportPlace = ({ userId, usersContainer }) =>
  despiteUnreadableLimits(async () => {
    const limits = await readLimits(usersContainer());
    const place = limits && riderOf(limits, userId);
    return place ? { joinedAt: place.joinedAt, moreSpace: place.moreSpace } : null;
  }, null);

/**
 * Best effort: a deletion never waits for the limits, and the admin page drops what is left.
 *
 * @param {{ usersContainer: () => any, userId: string }} rider
 */
async function freePlace({ usersContainer, userId }) {
  const container = usersContainer();
  await despiteUnreadableLimits(
    () =>
      applyChange(container, {
        load: () => readLimits(container),
        change: (limits) => limits && withoutRider(limits, userId),
      }),
    undefined,
  );
}

module.exports = {
  loadLimits,
  changeLimits,
  repairRiders,
  despiteUnreadableLimits,
  exportPlace,
  freePlace,
};
