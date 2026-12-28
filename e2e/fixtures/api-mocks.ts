import type { Page, Route } from '@playwright/test';
import { buddyTest } from '../pages/buddy-test';

import {
  DEV_USER,
  FOUND_PLACES,
  alternativesAnswer,
  foundNearby,
  foundStays,
  foundTown,
  nearbyAnswer,
  reachAnswer,
  ROUTE_ANSWER,
  TOUR_NOT_FOUND,
  listItem,
  mapEntry,
  placesAnswer,
  tourDetail,
  type MockPlan,
  type MockTour,
  type NearbyKind,
} from './api-responses';
import { createPlanApi, type PlanApi, type PlanBody } from './plan-api';
import {
  createCollectionApi,
  type CollectionApi,
  type CollectionBody,
  type CollectionSave,
  type MockCollection,
  type MockTrip,
} from './collection-api';
import type { RiderApi } from './rider-api';
import { mockRoad, type Position, type SentLine, type TripBody } from './trip-api';

type WantedRoute = { dayId: string } | SentLine;
type NewCollection = (CollectionBody | TripBody) & { id: string };
type LimitsChange = Parameters<RiderApi['changeLimits']>[0];

export {
  PLANNED_ROUTE,
  ROUTE_ANSWER,
  ROUTE_NOT_FOUND,
  mockPhoto,
  mockPlan,
  mockTour,
} from './api-responses';
export { mockCollection } from './collection-api';

/** Answers a request as the API does: the status and a JSON body. */
export const json = (route: Route, { status = 200, body }: { status?: number; body: unknown }) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

export async function mockApi(page: Page, tours: MockTour[]) {
  await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
  let profile = DEV_USER;
  await page.route('**/api/v1/me', (route) => {
    const request = route.request();
    if (request.method() === 'PATCH')
      profile = { ...profile, ...(request.postDataJSON() as Partial<typeof DEV_USER>) };
    return json(route, { body: profile });
  });
  await page.route('**/api/v1/map', (route) => json(route, { body: tours.map(mapEntry) }));
  await page.route('**/api/v1/tours', (route) => json(route, { body: tours.map(listItem) }));
  await page.route('**/api/v1/tours/*', (route) => {
    const tourId = new URL(route.request().url()).pathname.split('/').pop();
    const tour = tours.find((candidate) => candidate.id === tourId);
    if (!tour) return json(route, { status: 404, body: TOUR_NOT_FOUND });
    return json(route, { body: tourDetail(tour) });
  });
  await page.route('**/api/v1/routes/plan', (route) => json(route, { body: ROUTE_ANSWER }));
}

async function mockPlans(page: Page, planApi: PlanApi) {
  await page.route('**/api/v1/plans', (route) => {
    const request = route.request();
    return json(
      route,
      request.method() === 'POST'
        ? planApi.create(request.postDataJSON() as PlanBody & { id: string })
        : planApi.list(),
    );
  });
  await page.route('**/api/v1/plans/*', (route) => {
    const request = route.request();
    const planId = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (request.method() === 'DELETE') return json(route, planApi.remove(planId));
    if (request.method() === 'GET') return json(route, planApi.read(planId));
    return json(
      route,
      planApi.change(planId, request.postDataJSON() as PlanBody & { updatedAt: string }),
    );
  });
}

async function mockCollections(page: Page, collectionApi: CollectionApi) {
  await page.route('**/api/v1/collections', (route) => {
    const request = route.request();
    return json(
      route,
      request.method() === 'POST'
        ? collectionApi.create(request.postDataJSON() as NewCollection)
        : collectionApi.list(),
    );
  });
  await page.route('**/api/v1/collections/*', (route) => {
    const request = route.request();
    const collectionId = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (request.method() === 'DELETE') return json(route, collectionApi.remove(collectionId));
    if (request.method() === 'GET') return json(route, collectionApi.read(collectionId));
    return json(route, collectionApi.save(collectionId, request.postDataJSON() as CollectionSave));
  });
  await page.route('**/api/v1/collections/*/routes', (route) => {
    const request = route.request();
    const tripId = new URL(request.url()).pathname.split('/').at(-2) ?? '';
    return json(route, collectionApi.route(tripId, request.postDataJSON() as WantedRoute));
  });
  await page.route('**/api/v1/collections/*/cover', (route) => {
    const request = route.request();
    const collectionId = new URL(request.url()).pathname.split('/').at(-2) ?? '';
    const isUpload = request.method() === 'POST';
    return json(
      route,
      isUpload ? collectionApi.uploadCover(collectionId) : collectionApi.removeCover(collectionId),
    );
  });
}

/** The dev user, with what a spec changes about them; every other test's is no admin. */
export const mockMe = (page: Page, changes: Partial<typeof DEV_USER>) =>
  page.route('**/api/v1/me', (route) => json(route, { body: { ...DEV_USER, ...changes } }));

/** The admin's page as the API answers it to the admin. */
export async function mockRiders(page: Page, riderApi: RiderApi) {
  await page.route('**/api/v1/admin/riders', (route) => json(route, riderApi.list()));
  await page.route('**/api/v1/admin/limits', (route) =>
    json(route, riderApi.changeLimits(route.request().postDataJSON() as LimitsChange)),
  );
  await page.route('**/api/v1/admin/riders/*', (route) => {
    const request = route.request();
    const riderId = decodeURIComponent(new URL(request.url()).pathname.split('/').pop() ?? '');
    return json(
      route,
      riderApi.changeRider(riderId, request.postDataJSON() as { moreSpace: boolean }),
    );
  });
}

// A position gets no name, as out in the woods: a spec about names answers with one itself.
export async function mockPlaces(page: Page) {
  await page.route('**/api/v1/places/lookup', (route) => {
    const { text, stays, town, kind, at } = route.request().postDataJSON() as {
      text?: string;
      stays?: true;
      town?: true;
      kind?: NearbyKind;
      at?: Position;
    };
    if (kind && at) return json(route, { body: nearbyAnswer(foundNearby(kind, at)) });
    if (town && at) return json(route, { body: placesAnswer([foundTown(at)]) });
    if (stays && at) return json(route, { body: placesAnswer(foundStays(at)) });
    return json(route, { body: placesAnswer(text ? FOUND_PLACES : []) });
  });
}

/** How far one gets from a place. */
export async function mockReach(page: Page) {
  await page.route('**/api/v1/routes/reach', (route) => {
    const { at, minutes } = route.request().postDataJSON() as { at: Position; minutes: number };
    return json(route, { body: reachAnswer(at, minutes) });
  });
}

/** Two other roads between two places. */
export async function mockAlternatives(page: Page) {
  await page.route('**/api/v1/routes/alternatives', (route) => {
    const { from, to } = route.request().postDataJSON() as { from: Position; to: Position };
    const roads = [mockRoad(from, to, 3), mockRoad(from, to, 4)];
    return json(route, { body: alternativesAnswer(roads) });
  });
}

// An object, not a bare array: test.use() would read an array as [value, options].
export const staticTest = buddyTest.extend<{
  mockAccount: {
    tours: MockTour[];
    plans?: MockPlan[];
    collections?: MockCollection[];
    trips?: MockTrip[];
  };
  /** The account's saved plans: read back what is stored, or change it as another device would. */
  planApi: PlanApi;
  /** The account's collections and trips, in the same way. */
  collectionApi: CollectionApi;
  mockedApi: void;
}>({
  mockAccount: [{ tours: [] }, { option: true }],
  planApi: async ({ mockAccount }, use) => {
    await use(createPlanApi({ plans: mockAccount.plans ?? [] }));
  },
  collectionApi: async ({ mockAccount, planApi }, use) => {
    const { tours, collections = [], trips } = mockAccount;
    await use(createCollectionApi({ collections, trips, tours, plans: planApi.stored }));
  },
  mockedApi: [
    async ({ page, mockAccount, planApi, collectionApi }, use) => {
      await mockApi(page, mockAccount.tours);
      await mockPlans(page, planApi);
      await mockCollections(page, collectionApi);
      await mockPlaces(page);
      await mockAlternatives(page);
      await mockReach(page);
      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
