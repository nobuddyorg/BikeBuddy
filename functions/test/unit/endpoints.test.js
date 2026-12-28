'use strict';

// A route registered without a row in the authorization matrix would leave integration unnoticed.

const {
  registeredEndpoints,
  versionedEndpoints,
  unversionedEndpoints,
} = require('./registeredEndpoints');
const {
  PUBLIC_ENDPOINTS,
  AUTHENTICATED_ENDPOINTS,
  TOUR_SCOPED_ENDPOINTS,
  PLAN_SCOPED_ENDPOINTS,
  ADMIN_ENDPOINTS,
  COLLECTION_SCOPED_ENDPOINTS,
} = require('../integration/endpoints');

// At load, not inside a test: Stryker counts module-level code run in a test as covered by it.
const REGISTERED_ENDPOINTS = registeredEndpoints(vi);
const VERSIONED_ENDPOINTS = versionedEndpoints(REGISTERED_ENDPOINTS);
const UNVERSIONED_ENDPOINTS = unversionedEndpoints(REGISTERED_ENDPOINTS);

const asKeys = (endpoints) => endpoints.map(({ method, route }) => `${method} ${route}`);
const MATRIX = asKeys([...PUBLIC_ENDPOINTS, ...AUTHENTICATED_ENDPOINTS]);

describe('the authorization matrix', () => {
  test('names every route under /api/v1/ exactly once, public or authenticated', () => {
    expect(new Set(MATRIX).size).toBe(MATRIX.length);
    expect([...MATRIX].sort()).toEqual(VERSIONED_ENDPOINTS.map(({ key }) => key).sort());
  });

  // The matrix runs against /api/v1/ only: an alias is covered because it is the same handler.
  test('keeps the paths from before /api/v1/ as aliases with the very same handler (#579)', () => {
    const renamed = { 'POST tours': 'POST tours/upload' };
    // The host refuses to load a function whose own path starts with `admin`.
    const aliased = MATRIX.filter((key) => !asKeys(ADMIN_ENDPOINTS).includes(key));
    expect(UNVERSIONED_ENDPOINTS.map(({ key }) => key).sort()).toEqual(
      aliased.map((key) => renamed[key] ?? key).sort(),
    );
    for (const alias of UNVERSIONED_ENDPOINTS) {
      const versioned = VERSIONED_ENDPOINTS.find(({ name }) => `${name}Unversioned` === alias.name);
      expect(alias.handler).toBe(versioned.handler);
    }
  });

  test("knows every route of the admin page, for the admin's own specs", () => {
    expect(asKeys(ADMIN_ENDPOINTS)).toEqual([
      'GET admin/riders',
      'PATCH admin/limits',
      'PATCH admin/riders/{riderId}',
    ]);
  });

  test('treats every route under a tour id as tour-scoped', () => {
    expect(asKeys(TOUR_SCOPED_ENDPOINTS)).toEqual([
      'GET tours/{tourId}',
      'PATCH tours/{tourId}',
      'DELETE tours/{tourId}',
      'POST tours/{tourId}/images',
      'DELETE tours/{tourId}/images/{imageId}',
    ]);
  });

  test('treats every route under a plan id as plan-scoped', () => {
    expect(asKeys(PLAN_SCOPED_ENDPOINTS)).toEqual([
      'GET plans/{planId}',
      'PUT plans/{planId}',
      'DELETE plans/{planId}',
    ]);
  });

  test('treats every route under a collection id as collection-scoped', () => {
    expect(asKeys(COLLECTION_SCOPED_ENDPOINTS)).toEqual([
      'GET collections/{collectionId}',
      'PUT collections/{collectionId}',
      'DELETE collections/{collectionId}',
      'POST collections/{collectionId}/cover',
      'DELETE collections/{collectionId}/cover',
      'POST collections/{collectionId}/routes',
      'POST collections/{collectionId}/closures',
    ]);
  });
});
