'use strict';

const { z } = require('zod');
const { versionedRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const { readJsonBody } = require('../lib/jsonBody');
const { loadAdmin } = require('../lib/loadAdmin');
const { riderOf, withMoreSpace } = require('../lib/riderLimits');
const { changeLimits } = require('../lib/serviceLimits');
const { ERROR_KEYS, error } = require('../lib/http');

const riderChangeSchema = z.object({ moreSpace: z.boolean() });

// The id is only looked up in the list of riders, never read as a document or a partition.
async function updateRider(
  request,
  {
    authenticate = authMiddleware.authenticate,
    usersContainer = db.usersContainer,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadAdmin(request, { authenticate, usersContainer });
  if (guard.response) return guard.response;

  const change = riderChangeSchema.safeParse(await readJsonBody(request));
  if (!change.success) return error(400, ERROR_KEYS.limitsInvalid);
  const { riderId } = request.params;
  const { moreSpace } = change.data;

  const limits = await changeLimits({ usersContainer, now }, (current) =>
    withMoreSpace(current, { riderId, moreSpace }),
  );
  if (!riderOf(limits, riderId)) return error(404, ERROR_KEYS.riderNotFound);

  return { status: 200, jsonBody: { id: riderId, moreSpace } };
}

versionedRoute('UpdateRider', {
  methods: ['patch'],
  route: 'admin/riders/{riderId}',
  /* v8 ignore next */
  handler: (request) => updateRider(request),
});

module.exports = { updateRider };
