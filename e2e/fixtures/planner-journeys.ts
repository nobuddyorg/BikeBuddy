// The steps and probes the planner's specs share.
import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import type { PlanApi } from './plan-api';
import { expect, mockPlan, type staticTest } from './api-mocks';

export const PLAN_URL = '**/api/v1/routes/plan';
export const PLACES_URL = '**/api/v1/places/lookup';

// Clear of Leaflet's zoom control and far enough apart that no tap lands on another stop's pin.
export const START = { x: 0.3, y: 0.3 };
export const VIA = { x: 0.5, y: 0.7 };
export const DESTINATION = { x: 0.7, y: 0.4 };

/** What the planner asks a route for. */
export interface Wish {
  stops: { lat: number; lon: number }[];
  motorwayKm: number;
  curvy: boolean;
  roundTrip: boolean;
  avoidTolls: boolean;
  avoidFerries: boolean;
}

/** A search by text, or a position to name. */
export interface Lookup {
  text?: string;
  near?: { lat: number; lon: number };
  at?: { lat: number; lon: number };
  language: string;
}

export type On = Parameters<Parameters<typeof staticTest>[2]>[0]['on'];

export const messagesIn = (language: string) =>
  JSON.parse(
    readFileSync(new URL(`../../frontend/src/locales/${language}.json`, import.meta.url), 'utf8'),
  ) as Record<string, string>;

/** The question before unsaved work on this plan is lost. */
export const discardQuestion = (name: string) =>
  messagesIn('en')['planner.discardMessage'].replace('{name}', name);

/** The body of every request the page sends to this path from now on, in order. */
function sentBodies<Body>(page: Page, path: string): Body[] {
  const bodies: Body[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith(path)) bodies.push(request.postDataJSON() as Body);
  });
  return bodies;
}

export const sentWishes = (page: Page) => sentBodies<Wish>(page, '/api/v1/routes/plan');
export const sentLookups = (page: Page) => sentBodies<Lookup>(page, '/api/v1/places/lookup');

/** Holds back whatever awaits `opened` until `open` is called. */
export function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

export async function openPlanner(page: Page, on: On) {
  await page.goto('/');
  await on(page).planner.do.open();
}

/** Plans a route from wherever the page is now. */
export async function planRouteFromHere(page: Page, on: On) {
  await on(page).planner.do.open();
  await on(page).planner.do.tapMap(START);
  await on(page).planner.do.tapMap(DESTINATION);
  await expect(on(page).planner.locators.result.root).toBeVisible();
}

export async function planRoute(page: Page, on: On) {
  await page.goto('/');
  await planRouteFromHere(page, on);
}

/** A saved plan of so many villages, one north of the other. */
export const planOf = (count: number) =>
  mockPlan({
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Villages',
    stops: Array.from({ length: count }, (_, index) => ({
      lat: 48.5 + index * 0.05,
      lon: 9.5 + (index % 3) * 0.1,
      name: `Village ${index + 1}`,
    })),
  });

export const villages = (...numbers: number[]) => numbers.map((number) => `Village ${number}`);

export async function openVillages(page: Page, on: On) {
  await page.goto('/');
  await on(page).plans.do.open('Villages');
  await expect(on(page).planner.locators.result.root).toBeVisible();
  await on(page).map.do.settle();
}

/** New plans are stored, but the connection drops before the answer; returns what ends that. */
export async function loseAnswersToNewPlans(page: Page, planApi: PlanApi) {
  const url = '**/api/v1/plans';
  const storeAndHangUp = (route: Route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    planApi.create(route.request().postDataJSON() as Parameters<PlanApi['create']>[0]);
    return route.abort();
  };
  await page.route(url, storeAndHangUp);
  return () => page.unroute(url, storeAndHangUp);
}

/** The same for changes to plans that are stored already. */
export async function loseAnswersToChanges(page: Page, planApi: PlanApi) {
  const url = '**/api/v1/plans/*';
  const storeAndHangUp = (route: Route) => {
    const request = route.request();
    if (request.method() !== 'PUT') return route.fallback();
    const planId = request.url().split('/').pop() ?? '';
    planApi.change(planId, request.postDataJSON() as Parameters<PlanApi['change']>[1]);
    return route.abort();
  };
  await page.route(url, storeAndHangUp);
  return () => page.unroute(url, storeAndHangUp);
}

/** Lets no stored plan be read. The answer lets them be read again. */
export async function failReads(page: Page) {
  const url = '**/api/v1/plans/*';
  const hangUp = (route: Route) =>
    route.request().method() === 'GET' ? route.abort() : route.fallback();
  await page.route(url, hangUp);
  return () => page.unroute(url, hangUp);
}
