// @ts-check
'use strict';

const { app } = require('@azure/functions');
const { withFailureResponse } = require('./failureResponse');
const { withCompression } = require('./compression');

// Without it the host buffers every request body whole, so parseMultipart's size limit bounds nothing.
app.setup({ enableHttpStream: true });

const API_VERSION = 'v1';

const registrationOf = ({ methods, handler }) => ({
  methods,
  authLevel: /** @type {const} */ ('anonymous'),
  handler: withCompression(withFailureResponse(handler)),
});

/**
 * Registers a handler under /api/v1/ alone. The admin routes need this: the host keeps every route
 * that starts with `admin` to itself, so they can have no unversioned path.
 *
 * @param {string} name
 * @param {{ methods: import('@azure/functions').HttpMethod[], route: string,
 *   handler: (request: any, context: any) => Promise<object> | object }} options
 */
const versionedRoute = (name, { methods, route, handler }) =>
  app.http(name, {
    ...registrationOf({ methods, handler }),
    route: `${API_VERSION}/${route}`,
  });

/**
 * Registers a handler under /api/v1/ (#579) and, for pages loaded before the move, under its
 * unversioned path: the same handler, so the alias can never authorize differently.
 *
 * @param {string} name
 * @param {{ methods: import('@azure/functions').HttpMethod[], route: string,
 *   unversionedRoute?: string, handler: (request: any, context: any) => Promise<object> | object }} options
 */
function apiRoute(name, { methods, route, unversionedRoute = route, handler }) {
  const registration = registrationOf({ methods, handler });
  app.http(name, { ...registration, route: `${API_VERSION}/${route}` });
  app.http(`${name}Unversioned`, { ...registration, route: unversionedRoute });
}

module.exports = { app, apiRoute, versionedRoute };
