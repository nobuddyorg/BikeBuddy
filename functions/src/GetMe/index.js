'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadRider } = require('../lib/admittedRider');
const { loadAllowance, noteAdminSeen } = require('../lib/riderAllowance');
const system = require('../lib/system');
const {
  profileFromClaims,
  missingProfileFields,
  isAdmin,
  toUserResponse,
} = require('../lib/userProfile');
const { readUsage } = require('../lib/userQuota');

// Fills empty fields only if unchanged since read: a name chosen meanwhile wins.
async function backfillProfile({ container, userId, stored, claims }) {
  const missing = missingProfileFields({ stored, claims });
  if (Object.keys(missing).length === 0) return stored;
  try {
    return await db.replaceItemIfMatch(container, {
      document: { ...stored, ...missing },
      partitionKey: userId,
      etag: stored._etag,
    });
  } catch (replaceError) {
    if (replaceError.code !== 412) throw replaceError;
    return (await db.readItem(container, { id: userId, partitionKey: userId })) ?? stored;
  }
}

async function readSpace({ userId, profile, usersContainer, toursContainer, now }) {
  const [{ storedBytes }, { limitBytes }] = await Promise.all([
    readUsage({ userId, toursContainer }),
    loadAllowance({ userId, profile, usersContainer, now }),
  ]);
  return { usedBytes: storedBytes, limitBytes };
}

// Token claims only fill empty fields: a name or email the user chose is never overwritten.
async function getMe(
  request,
  {
    authenticate = authMiddleware.authenticate,
    deletionsContainer = db.deletionsContainer,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadRider(request, {
    authenticate,
    deletionsContainer,
    usersContainer,
    toursContainer,
    now,
  });
  if (guard.response) return guard.response;

  const { userId } = guard.user;
  const profile = await backfillProfile({
    container: usersContainer(),
    userId,
    stored: guard.profile,
    claims: profileFromClaims(guard.user),
  });
  const admin = isAdmin(profile);
  if (admin) await noteAdminSeen({ usersContainer, now });
  const space = await readSpace({ userId, profile, usersContainer, toursContainer, now });

  return { status: 200, jsonBody: { ...toUserResponse(profile), isAdmin: admin, space } };
}

apiRoute('GetMe', {
  methods: ['get'],
  route: 'me',
  /* v8 ignore next */
  handler: (request) => getMe(request),
});

module.exports = { getMe };
