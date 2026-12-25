'use strict';

const { app } = require('@azure/functions');
// Loaded once outside any test, so Stryker counts their load-time mutants as static (ignoreStatic).
require('./failureResponse');
require('./compression');

function freshFunctionsApp() {
  delete require.cache[require.resolve('./functionsApp')];
  return require('./functionsApp');
}

describe('functionsApp', () => {
  it('turns on HTTP streaming, so an upload body is never buffered whole (#550)', () => {
    const setup = vi.spyOn(app, 'setup').mockImplementation(() => {});
    try {
      const functionsApp = freshFunctionsApp();

      expect(setup).toHaveBeenCalledWith({ enableHttpStream: true });
      expect(functionsApp.app).toBe(app);
    } finally {
      setup.mockRestore();
    }
  });
});

/** What `kind`, a function of the module, registers for a route. */
function registrationsOf(kind, options) {
  const registrations = [];
  const http = vi.spyOn(app, 'http').mockImplementation((name, registration) => {
    registrations.push({ name, ...registration });
  });
  try {
    freshFunctionsApp()[kind]('GetThing', { methods: ['get'], ...options });
  } finally {
    http.mockRestore();
  }
  return registrations;
}

describe('versionedRoute', () => {
  it('registers the route under v1 alone, answering a failure like every other', async () => {
    const [registration, ...others] = registrationsOf('versionedRoute', {
      route: 'admin/things',
      handler: async () => {
        throw new Error('boom');
      },
    });

    expect(others).toEqual([]);
    expect(registration).toMatchObject({
      name: 'GetThing',
      methods: ['get'],
      authLevel: 'anonymous',
      route: 'v1/admin/things',
    });
    const context = { invocationId: 'inv-1', error: () => {} };
    const response = await registration.handler({ headers: new Headers() }, context);
    expect(response.jsonBody).toEqual({ error: 'errors.unexpected', invocationId: 'inv-1' });
  });
});

describe('apiRoute', () => {
  const register = (options) => registrationsOf('apiRoute', options);

  it('registers the route under v1 and unversioned, anonymous at the host, one handler for both', () => {
    const [versioned, unversioned] = register({ route: 'things/{id}', handler: async () => ({}) });

    expect(versioned).toMatchObject({
      name: 'GetThing',
      methods: ['get'],
      authLevel: 'anonymous',
      route: 'v1/things/{id}',
    });
    expect(unversioned).toMatchObject({
      name: 'GetThingUnversioned',
      methods: ['get'],
      authLevel: 'anonymous',
      route: 'things/{id}',
    });
    expect(unversioned.handler).toBe(versioned.handler);
  });

  it('keeps an older unversioned path where the route was renamed', () => {
    const routes = register({
      route: 'things',
      unversionedRoute: 'things/upload',
      handler: async () => ({}),
    }).map(({ route }) => route);

    expect(routes).toEqual(['v1/things', 'things/upload']);
  });

  it('answers a failure with JSON, never the host default', async () => {
    const [{ handler }] = register({
      route: 'things',
      handler: async () => {
        throw new Error('boom');
      },
    });

    const response = await handler(
      { headers: new Headers() },
      { invocationId: 'inv-1', error: () => {} },
    );

    expect(response).toEqual({
      status: 500,
      jsonBody: { error: 'errors.unexpected', invocationId: 'inv-1' },
    });
  });

  it('hands the request and context through', async () => {
    const handle = vi.fn(async () => ({ status: 204 }));
    const [{ handler }] = register({ route: 'things', handler: handle });
    const request = { url: 'x', headers: new Headers() };
    const context = { invocationId: 'inv-2' };

    expect(await handler(request, context)).toEqual({ status: 204 });
    expect(handle).toHaveBeenCalledWith(request, context);
  });

  it('compresses a large JSON response for a client that accepts it (#578)', async () => {
    const jsonBody = { points: Array(5000).fill([48.1, 11.5]) };
    const [{ handler }] = register({ route: 'things', handler: async () => ({ jsonBody }) });

    const response = await handler({ headers: new Headers({ 'Accept-Encoding': 'br' }) }, {});

    expect(response.headers['Content-Encoding']).toBe('br');
  });
});
