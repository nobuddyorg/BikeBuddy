// The steps the trips' specs share.
import type { Page } from '@playwright/test';
import type { CollectionApi, MockTrip } from './collection-api';
import { expect } from './api-mocks';
import type { On } from './planner-journeys';
import type { TripBody } from './trip-api';

/** The account of these trips, for `mockAccount`. */
export const accountWith = (...trips: MockTrip[]) => ({ tours: [], trips });

export const dayOf = (trip: MockTrip, number: number) => trip.days[number - 1];

export const storedTrip = (collectionApi: CollectionApi, { id }: MockTrip) => {
  const stored = collectionApi.storedTrips().find((trip) => trip.id === id);
  if (!stored) throw new Error('the trip is not stored');
  return stored;
};

/** Saves something as another device would, on what is stored now. */
export function saveTripElsewhere(
  collectionApi: CollectionApi,
  { trip, change }: { trip: MockTrip; change: Partial<TripBody> },
) {
  const { revision, ...stored } = storedTrip(collectionApi, trip);
  const { status } = collectionApi.save(trip.id, {
    saveId: `elsewhere-${revision}`,
    revision,
    collection: { ...stored, ...change },
  });
  expect(status).toBe(200);
}

/** From its row in the planned tab, until its days are there. */
export async function openTrip(page: Page, { on, trip }: { on: On; trip: MockTrip }) {
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await on(page).trips.row(trip.name).click();
  await expect(on(page).trip.locators.days).toHaveCount(trip.days.length);
}

/** A trip that runs opens on Today; this goes on to its days, with today's unfolded. */
export async function openPlan(page: Page, { on, trip }: { on: On; trip: MockTrip }) {
  await openTrip(page, { on, trip });
  await on(page).today.do.showPlan();
}
