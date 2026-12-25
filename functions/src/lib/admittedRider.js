// @ts-check
'use strict';

const db = require('./db');
const { unauthorized, error } = require('./http');
const { refusePendingDeletion } = require('./pendingDeletion');
const { admissionRefusal, withRider } = require('./riderLimits');
const { changeLimits, despiteUnreadableLimits, freePlace } = require('./serviceLimits');
const { profileFromClaims, newUserDocument } = require('./userProfile');

const OWN_IDS_QUERY = 'SELECT c.id FROM c WHERE c.userId = @userId';

/**
 * Someone with tours but no document is a rider from before there were documents: always let in.
 *
 * @returns {Promise<string>} the error key refusing a new rider, or '' once they have a place
 */
async function takePlace({ userId, usersContainer, toursContainer, now }) {
  const store = { usersContainer, now };
  const place = { id: userId, joinedAt: now().toISOString() };
  const tours = await db.queryUserItems(toursContainer(), { userId, query: OWN_IDS_QUERY });
  if (tours.length > 0) {
    await despiteUnreadableLimits(
      () => changeLimits(store, (limits) => withRider(limits, place)),
      undefined,
    );
    return '';
  }
  const limits = await changeLimits(store, (current) =>
    admissionRefusal(current, userId) ? current : withRider(current, place),
  );
  return admissionRefusal(limits, userId);
}

/**
 * The document of a caller who has a place. Both are given up again if the deletion of the account
 * was queued meanwhile: the deletion job refuses an entry whose rider has a document.
 */
async function createProfile(user, { deletionsContainer, usersContainer, now }) {
  const { userId } = user;
  const container = usersContainer();
  // Concurrent first requests race to create the profile; both end with the winner's.
  const profile = await db.createItemOrReadExisting(container, {
    document: newUserDocument({ userId, profile: profileFromClaims(user), createdAt: now() }),
    partitionKey: userId,
  });
  const refused = await refusePendingDeletion(user, deletionsContainer);
  if (!refused) return { user, profile };
  await db.deleteItemIfExists(container, { id: userId, partitionKey: userId });
  await freePlace({ usersContainer, userId });
  return { response: refused };
}

/**
 * The caller as a rider: 401 without one, 410 while their deletion is queued, 403 for a new one
 * while places are taken or paused. Whoever has a document gets in before the limits are even read.
 *
 * @returns {Promise<{ response: object } | { user: { userId: string }, profile: any }>}
 */
async function loadRider(
  request,
  { authenticate, deletionsContainer, usersContainer, toursContainer, now },
) {
  const user = await authenticate(request);
  if (!user) return { response: unauthorized() };
  const refused = await refusePendingDeletion(user, deletionsContainer);
  if (refused) return { response: refused };

  const { userId } = user;
  const stored = await db.readItem(usersContainer(), { id: userId, partitionKey: userId });
  if (stored) return { user, profile: stored };

  const refusal = await takePlace({ userId, usersContainer, toursContainer, now });
  if (refusal) return { response: error(403, refusal) };
  return createProfile(user, { deletionsContainer, usersContainer, now });
}

module.exports = { loadRider };
