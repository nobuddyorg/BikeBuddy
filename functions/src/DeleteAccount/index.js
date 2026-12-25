'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { purgeAccountData } = require('../lib/accountPurge');
const { unauthorized } = require('../lib/http');

async function deleteAccount(
  request,
  {
    authenticate = authMiddleware.authenticate,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    tracksContainer = db.tracksContainer,
    plansContainer = db.plansContainer,
    collectionsContainer = db.collectionsContainer,
    collectionRoutesContainer = db.collectionRoutesContainer,
    deletionsContainer = db.deletionsContainer,
    gpxContainer = blobStorage.gpxContainer,
    imagesContainer = blobStorage.imagesContainer,
    now = system.currentTime,
  } = {},
) {
  const user = await authenticate(request);
  if (!user) return unauthorized();
  const { userId, userOid } = user;

  // Queued first to survive a later failure; the job purges userId again before the identity goes.
  if (userOid) {
    await db.upsertItem(deletionsContainer(), {
      id: userOid,
      userId,
      requestedAt: now().toISOString(),
    });
  }
  await purgeAccountData({
    userId,
    toursContainer,
    tracksContainer,
    plansContainer,
    collectionsContainer,
    collectionRoutesContainer,
    usersContainer,
    gpxContainer,
    imagesContainer,
  });

  return { status: 204 };
}

apiRoute('DeleteAccount', {
  methods: ['delete'],
  route: 'account',
  /* v8 ignore next */
  handler: (request) => deleteAccount(request),
});

module.exports = { deleteAccount };
