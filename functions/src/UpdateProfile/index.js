'use strict';

const { apiRoute } = require('../lib/functionsApp');
const { z } = require('zod');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { readJsonBody } = require('../lib/jsonBody');
const { loadRider } = require('../lib/admittedRider');
const system = require('../lib/system');
const { nameSchema, languageSchema } = require('../lib/validation');
const { toUserResponse } = require('../lib/userProfile');
const { ERROR_KEYS, error } = require('../lib/http');

// A brand-new account has no name yet, so a language must be savable alone.
const profileSchema = z
  .object({ name: nameSchema.optional(), language: languageSchema.optional() })
  .refine((data) => data.name !== undefined || data.language !== undefined, {
    message: 'A name or a language is required.',
  });

// Only the fields sent are written, so the document's others, the admin role above all, never pass
// through a request. External ID's sign-up may not collect a name, so the profile may be new.
async function updateProfile(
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

  const parsed = profileSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) return error(400, ERROR_KEYS.profileInvalid);

  const { userId } = guard.user;
  const updated = await db.patchItem(usersContainer(), {
    id: userId,
    partitionKey: userId,
    operations: Object.entries(parsed.data).map(([field, value]) => ({
      op: 'set',
      path: `/${field}`,
      value,
    })),
  });

  return { status: 200, jsonBody: toUserResponse(updated) };
}

apiRoute('UpdateProfile', {
  methods: ['patch'],
  route: 'me',
  /* v8 ignore next */
  handler: (request) => updateProfile(request),
});

module.exports = { updateProfile };
