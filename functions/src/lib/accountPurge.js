// @ts-check
'use strict';

const db = require('./db');
const blobStorage = require('./blobStorage');
const { userBlobPrefix } = require('./blobNames');
const { freePlace } = require('./serviceLimits');
const { settleAll, settleAllLimited } = require('./settle');

const OWN_IDS_QUERY = 'SELECT c.id FROM c WHERE c.userId = @userId';
const DELETE_CONCURRENCY = 10;

/**
 * Tracks are listed on their own: one left behind by a failed delete has no tour to find it by. The
 * user document goes even when a listing fails: only without it does the deletion job take over.
 *
 * @param {{ userId: string, containers: any[], usersContainer: () => any }} account `containers`
 *   hold the user's items in the partition of the user id
 */
async function deleteDocuments({ userId, containers, usersContainer }) {
  const listings = await Promise.allSettled(
    containers.map(async (container) => {
      const items = await db.queryUserItems(container, { userId, query: OWN_IDS_QUERY });
      return items.map(
        ({ id }) =>
          () =>
            db.deleteItemIfExists(container, { id, partitionKey: userId }),
      );
    }),
  );
  await settleAllLimited(
    [
      ...listings.flatMap((listing) =>
        listing.status === 'fulfilled' ? listing.value : () => Promise.reject(listing.reason),
      ),
      () => db.deleteItemIfExists(usersContainer(), { id: userId, partitionKey: userId }),
    ],
    { limit: DELETE_CONCURRENCY, failureMessage: 'Some documents of the account were not deleted' },
  );
}

async function deleteBlobs({ userId, gpxContainer, imagesContainer }) {
  const prefix = userBlobPrefix(userId);
  const [gpx, images] = await Promise.all([gpxContainer(), imagesContainer()]);
  await settleAll(
    [blobStorage.deleteBlobsByPrefix(gpx, prefix), blobStorage.deleteBlobsByPrefix(images, prefix)],
    'The documents of the account are gone, but some of its blobs were not deleted',
  );
}

/**
 * Every document and blob of one app user, documents first, then their place among the riders; each
 * step is idempotent, so a retry, from DeleteAccount or the deletion job, finishes whatever a
 * failure left.
 *
 * @param {{ userId: string, toursContainer: () => any, tracksContainer: () => any,
 *   plansContainer: () => any, collectionsContainer: () => any,
 *   collectionRoutesContainer: () => any, usersContainer: () => any,
 *   gpxContainer: () => Promise<any>, imagesContainer: () => Promise<any> }} account
 */
async function purgeAccountData({
  userId,
  toursContainer,
  tracksContainer,
  plansContainer,
  collectionsContainer,
  collectionRoutesContainer,
  usersContainer,
  gpxContainer,
  imagesContainer,
}) {
  await deleteDocuments({
    userId,
    containers: [
      toursContainer(),
      tracksContainer(),
      plansContainer(),
      collectionsContainer(),
      collectionRoutesContainer(),
    ],
    usersContainer,
  });
  await deleteBlobs({ userId, gpxContainer, imagesContainer });
  await freePlace({ usersContainer, userId });
}

module.exports = { purgeAccountData };
