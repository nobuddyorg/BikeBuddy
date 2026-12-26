import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { MockTrip } from '../fixtures/collection-api';
import type { On } from '../fixtures/planner-journeys';
import type { StoredTrip, TripBody } from '../fixtures/trip-api';
import { openTrip } from '../fixtures/trip-journeys';
import { sentTrip, type Seeder } from './seed';
import { devUserTrips } from './store';

// What the trips' journeys share: a trip that the API has stored, and what has become of it there.

/** The rows are drawn anew when a road arrives, and the lines on the map move. */
export async function waitForRoads(page: Page, on: On) {
  await expect(on(page).map()).toHaveAttribute('data-lines', /[1-9]/);
  await expect(on(page).map()).toHaveAttribute('data-drafts', '');
}

/** Stores the trip through the API and opens it from its row, until its roads are there. */
export async function openStoredTrip(
  page: Page,
  { on, seed, trip }: { on: On; seed: Seeder; trip: MockTrip },
) {
  await seed.trip(trip);
  await openTrip(page, { on, trip });
  await waitForRoads(page, on);
}

/** Where a new trip asks what it is to be made of. */
export async function openNewTrip(page: Page, on: On) {
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await on(page).tripImport.do.open();
}

/** The only one there is. */
export async function storedTrip(): Promise<StoredTrip> {
  const trips = await devUserTrips();
  if (trips.length !== 1) throw new Error(`${trips.length} trips are stored, not one`);
  return trips[0];
}

export const storedDay = async (number: number) => (await storedTrip()).days[number - 1];

export const storedStay = async (name: string) =>
  (await storedTrip()).stays.find((stay) => stay.name === name);

const names = (places: { name: string }[]) => places.map(({ name }) => name).join(', ');

/** The stops of all days, one text a day. */
export const storedStops = async () => (await storedTrip()).days.map(({ stops }) => names(stops));

export const storedIdeas = async () => (await storedTrip()).ideas.map(({ name }) => name);

/** Where the days end, by the names of the hotels that are stored. */
export async function storedNights() {
  const { days, stays } = await storedTrip();
  return days.map(({ end }) => stays.find(({ id }) => id === end.stayId)?.name ?? end.kind);
}

/** Saves something of the only trip as another device of the rider would. */
export async function changeOnAnotherDevice(
  request: APIRequestContext,
  change: (trip: StoredTrip) => Partial<TripBody>,
) {
  const url = `/api/v1/collections/${(await storedTrip()).id}`;
  const { collection } = (await (await request.get(url)).json()) as { collection: StoredTrip };
  const { id, ...trip } = sentTrip({ ...collection, ...change(collection) });
  const response = await request.put(url, {
    data: { saveId: randomUUID(), revision: collection.revision, collection: trip },
  });
  expect(response.status(), `another save of ${String(id)}`).toBe(200);
}
