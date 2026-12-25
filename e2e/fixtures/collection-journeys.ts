// The account and the steps the collections' specs share.
import type { Page, Route } from '@playwright/test';
import type { CollectionApi, CollectionBody } from './collection-api';
import { expect, json, mockCollection, mockPhoto, mockTour } from './api-mocks';
import { messagesIn, type On } from './planner-journeys';

export const english = messagesIn('en');

/** One message with its values put in. */
export const message = (key: string, values: Record<string, string | number> = {}) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace(`{${name}}`, String(value)),
    english[key],
  );

/** 37 km to the east, a point every few hundred metres, as a recorded ride has them. */
const lineAt = (latitude: number) =>
  Array.from({ length: 101 }, (_, index): [number, number] => [latitude, 7.4 + index / 200]);

export const RHINE = mockTour({
  id: 'a1111111-1111-4111-8111-111111111111',
  name: 'Along the Rhine',
  createdAt: '2026-06-01T08:00:00.000Z',
  distance: 100,
  elevationGain: 300,
  maxElevation: 250,
  movingSeconds: 3600,
  heatmapData: lineAt(48.9),
  images: [mockPhoto({ id: 'rhine-1' }), mockPhoto({ id: 'rhine-2' })],
});
export const VOSGES = mockTour({
  id: 'b2222222-2222-4222-8222-222222222222',
  name: 'Vosges crest',
  createdAt: '2026-06-02T08:00:00.000Z',
  distance: 80,
  elevationGain: 1700,
  maxElevation: 1420,
  movingSeconds: 5400,
  heatmapData: lineAt(48.5),
  images: [mockPhoto({ id: 'vosges-1', lat: 48.5, lon: 7.6 }), mockPhoto({ id: 'vosges-2' })],
});
export const FOREST = mockTour({
  id: 'c3333333-3333-4333-8333-333333333333',
  name: 'Black Forest',
  createdAt: '2026-06-03T08:00:00.000Z',
  distance: 60,
  heatmapData: lineAt(48.1),
});
/** In no collection. */
export const TAUNUS = mockTour({
  id: 'd4444444-4444-4444-8444-444444444444',
  name: 'Taunus evening',
  createdAt: '2026-06-20T18:00:00.000Z',
  distance: 30,
  heatmapData: lineAt(50.2),
});

export const ALPS = mockCollection({
  id: 'e5555555-5555-4555-8555-555555555555',
  name: 'Vosges and back',
  description: 'Three days on small roads.',
  tourIds: [RHINE.id, VOSGES.id, FOREST.id],
  texts: [{ tourId: VOSGES.id, title: 'The long day', text: 'Fog, then sun.', quote: '' }],
});

/** New arrays each time: a spec that deletes a tour takes it out of its own. */
export const account = () => ({
  tours: [RHINE, VOSGES, FOREST, TAUNUS],
  collections: [ALPS],
});

export const storedNow = (collectionApi: CollectionApi, collectionId = ALPS.id) =>
  collectionApi.stored().find(({ id }) => id === collectionId);

/** Saves something as another device would, on what is stored now. */
export function saveElsewhere(
  collectionApi: CollectionApi,
  change: Partial<Parameters<CollectionApi['save']>[1]['collection']>,
) {
  const stored = storedNow(collectionApi);
  if (!stored) throw new Error('the collection is not stored');
  const { status } = collectionApi.save(stored.id, {
    saveId: `elsewhere-${stored.revision}`,
    revision: stored.revision,
    collection: { ...stored, ...change },
  });
  expect(status).toBe(200);
}

export async function openAlps(page: Page, on: On) {
  await page.goto('/');
  await on(page).collections.row(ALPS.name).click();
  await expect(on(page).collection.locators.tours).toHaveCount(3);
}

/** Answers every save of a collection with this status, until the returned function is called. */
export async function refuseSaves(
  page: Page,
  { status, error }: { status: number; error: string },
) {
  const url = '**/api/v1/collections/*';
  const refuse = (route: Route) =>
    route.request().method() === 'PUT'
      ? json(route, { status, body: { error } })
      : route.fallback();
  await page.route(url, refuse);
  return () => page.unroute(url, refuse);
}

/** Stores a new collection but loses the answer, until the returned function is called. */
export async function loseAnswersToNewCollections(page: Page, collectionApi: CollectionApi) {
  const url = '**/api/v1/collections';
  const lose = (route: Route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    collectionApi.create(route.request().postDataJSON() as CollectionBody & { id: string });
    return route.abort();
  };
  await page.route(url, lose);
  return () => page.unroute(url, lose);
}
