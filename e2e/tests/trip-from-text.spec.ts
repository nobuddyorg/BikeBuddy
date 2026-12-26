import type { Page } from '@playwright/test';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import { PLACES_RATE_LIMITED, placesAnswer } from '../fixtures/api-responses';
import { english } from '../fixtures/collection-journeys';
import { ENGLISH_ANSWER, GERMAN_ANSWER, answerPlacesOf } from '../fixtures/itineraries';
import { PLACES_URL, type Lookup, type On } from '../fixtures/planner-journeys';

// A trip out of an answer that the rider brings from an AI, or of any other text.

const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 640 };

async function openText(page: Page, on: On) {
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await on(page).tripImport.do.open();
  await on(page).tripImport.locators.buttons.fromText.click();
  await expect(on(page).tripImport.text()).toBeVisible();
}

const answerWith = (page: Page, places: Record<string, [number, number]>) =>
  page.route(PLACES_URL, (route) => {
    const { text = '' } = route.request().postDataJSON() as Lookup;
    const found = places[text];
    const body = placesAnswer(
      found ? [{ name: text, detail: '', lat: found[0], lon: found[1] }] : [],
    );
    return json(route, { body });
  });

staticTest.use({ mockAccount: { tours: [], trips: [] } });

staticTest.describe('the question', () => {
  staticTest.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  staticTest('has the wishes in it, and is copied', async ({ on, page }) => {
    await openText(page, on);
    const { locators } = on(page).tripImport.text;

    await locators.start.fill('Trier');
    await locators.destination.fill('Basel');
    await locators.days.fill('4');
    await locators.km.fill('180');
    await locators.motorway.selectOption('0');
    await locators.wishes.fill('Castles');
    await locators.copy.click();

    await expect(locators.copied).toHaveText(english['trip.textCopied']);
    const question = await locators.question.inputValue();
    for (const part of ['Trier', 'Basel', '4', '180', 'Castles']) expect(question).toContain(part);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(question);
    // Copied is only what stands there now.
    await locators.days.fill('5');
    await expect(locators.copied).toBeEmpty();
  });
});

for (const { language, answer, name, distances } of [
  {
    language: 'English',
    answer: ENGLISH_ANSWER,
    name: 'Black Forest & Vosges – Castles, Curves and Mountain Passes',
    distances: 5,
  },
  { language: 'German', answer: GERMAN_ANSWER, name: 'Schwarzwald und Vogesen', distances: 5 },
]) {
  staticTest(`the ${language} answer becomes a trip`, async ({ on, page, collectionApi }) => {
    const asked = await answerPlacesOf(page, answer);
    await openText(page, on);
    const { text } = on(page).tripImport;

    await text.read(answer.text);

    await expect(text.locators.checkedDays).toHaveCount(6);
    await expect(text.locators.status).toBeEmpty();
    await expect(text.locators.checkedDays.filter({ hasText: /about \d+ km/ })).toHaveCount(
      distances,
    );
    // Each name once, however often it stands there.
    expect([...asked].sort()).toEqual(Object.keys(answer.places).sort());
    expect(collectionApi.storedTrips()).toEqual([]);
    await on(page).a11y.check(`places of the ${language} answer`);
    await text.locators.create.click();

    await expect(on(page).trip.locators.title).toHaveText(name);
    await expect(text()).toBeHidden();
    await expect(on(page).trip.locators.days).toHaveCount(6);
    const [trip] = collectionApi.storedTrips();
    expect(trip.start.name).toBe('Limburg an der Lahn');
    expect(trip.days.map(({ stops }) => stops.length)).toEqual(
      language === 'English' ? [1, 3, 0, 3, 3, 3] : [1, 2, 0, 3, 2, 1],
    );
    await on(page).trip.do.close();
    await on(page).places.do.showCollections();
    await expect(on(page).trips.row(name)).toBeVisible();
  });
}

staticTest('a day left out of the text is a rest day, and says why', async ({ on, page }) => {
  await answerWith(page, { Trier: [49.76, 6.64], Metz: [49.12, 6.18], Nancy: [48.69, 6.18] });
  await openText(page, on);
  const { text } = on(page).tripImport;

  await text.read('Day 1: Trier > Metz\nDay 3: Metz > Nancy\nDay 4: Rest in Nancy');

  const days = text.locators.checkedDays;
  await expect(days).toHaveCount(4);
  await expect(days.filter({ hasText: english['trip.checkDayMissing'] })).toHaveCount(1);
  await expect(days.nth(1)).toContainText(english['trip.checkDayMissing']);
});

staticTest('of several places the right one is chosen', async ({ on, page, collectionApi }) => {
  await answerPlacesOf(page, ENGLISH_ANSWER);
  await openText(page, on);
  const { text } = on(page).tripImport;
  await text.read('Day 1: Heidelberg, DE > Mummelsee, DE');
  const lake = text.place('Mummelsee, DE');
  // Open by itself, as it needs a look.
  await expect(lake).toHaveAttribute('aria-expanded', 'true');
  await expect(text.locators.choices).toHaveCount(5);

  await text.locators.choices.filter({ hasText: 'Ludwigswinkel' }).click();

  await expect(lake).toHaveAttribute('aria-expanded', 'false');
  await expect(lake).toBeFocused();
  await expect(lake).toContainText('Mummelsee, Ludwigswinkel');
  await text.locators.create.click();
  await expect(on(page).trip()).toBeVisible();
  const [trip] = collectionApi.storedTrips();
  expect(trip.days[0].end.name).toBe('Mummelsee, Ludwigswinkel');
});

staticTest('a place that is not found is searched for or left out', async ({ on, page }) => {
  await answerWith(page, { Trier: [49.75, 6.64], Metz: [49.12, 6.18], Nancy: [48.69, 6.18] });
  await openText(page, on);
  const { text } = on(page).tripImport;
  await text.read('Day 1: Trier > Castle X > Metz\nDay 2: Metz > Nanzig\nHave fun!');
  await expect(text.locators.status).toBeEmpty();
  await expect(text.locators.unread).toContainText('1 line not read');

  await text.locators.create.click();
  await expect(text.locators.error).toHaveText(/Still open: Castle X · Nanzig\./);
  await expect(text.locators.search.first()).toBeFocused();

  await text.locators.leaveOut.first().click();
  await expect(text.place('Castle X')).toContainText(english['trip.skipped']);
  await text.locators.search.fill('Nancy');
  await text.locators.search.press('Enter');
  await text.locators.choices.click();
  await expect(text.place('Nanzig')).toContainText('Nancy');
  await text.locators.create.click();

  await expect(on(page).trip.locators.days).toHaveCount(2);
});

staticTest.describe('when the place search refuses', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 4(00|29)/] } });

  staticTest('for a while, it says so and goes on by itself', async ({ on, page }) => {
    await page.clock.install();
    let isBusy = true;
    await page.route(PLACES_URL, (route) => {
      const { text = '' } = route.request().postDataJSON() as Lookup;
      if (isBusy && text === 'Metz') return json(route, { status: 429, body: PLACES_RATE_LIMITED });
      return json(route, {
        body: placesAnswer([
          { name: text, detail: '', lat: text === 'Metz' ? 49.12 : 49.75, lon: 6.5 },
        ]),
      });
    });
    await openText(page, on);
    const { text } = on(page).tripImport;

    await text.read('Day 1: Trier > Metz');

    await expect(text.locators.status).toHaveText('Going on in about 30 seconds.');
    await expect(text.locators.create).toHaveAttribute('aria-disabled', 'true');
    isBusy = false;
    await page.clock.runFor(31_000);
    await expect(text.locators.status).toBeEmpty();
    await expect(text.place('Metz')).not.toContainText('…');
  });

  staticTest('it can be asked again', async ({ on, page }) => {
    let isDown = true;
    await page.route(PLACES_URL, (route) =>
      isDown
        ? json(route, { status: 400, body: { error: 'errors.placesUnavailable' } })
        : json(route, { body: placesAnswer([{ name: 'Found', detail: '', lat: 49, lon: 7 }]) }),
    );
    await openText(page, on);
    const { text } = on(page).tripImport;
    await text.read('Day 1: Trier > Metz');
    await expect(text.locators.error).toHaveText(english['errors.placesUnavailable']);

    isDown = false;
    await text.locators.retry.click();

    await expect(text.place('Metz')).toContainText('Found');
    await expect(text.locators.retry).toBeHidden();
  });
});

staticTest('a text without days is refused, one with days can be changed', async ({ on, page }) => {
  await answerPlacesOf(page, GERMAN_ANSWER);
  await openText(page, on);
  const { text } = on(page).tripImport;
  await text.read('Hello');
  await expect(text.locators.answerError).toHaveText(english['trip.textNothing']);

  await text.read('Tag 1: Triberg, DE > Heidelberg, DE');
  await expect(text.locators.checkTitle).toBeFocused();
  await text.locators.back.click();

  await expect(text.locators.answer).toBeFocused();
  await expect(text.locators.answer).toHaveValue('Tag 1: Triberg, DE > Heidelberg, DE');
});

for (const { size, viewport, colorScheme } of [
  { size: 'a phone', viewport: PHONE, colorScheme: 'light' },
  { size: 'a narrow phone in the dark', viewport: NARROW, colorScheme: 'dark' },
] as const) {
  staticTest.describe(`on ${size}`, () => {
    staticTest.use({ viewport, colorScheme, hasTouch: true });

    staticTest(
      'nothing is cut off, and all of it is large enough for a thumb',
      async ({ on, page }) => {
        await answerPlacesOf(page, ENGLISH_ANSWER);
        await openText(page, on);
        const { text } = on(page).tripImport;
        const widthLeft = () =>
          text.locators.card.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth);
        const heights = () =>
          text.locators.controls.evaluateAll((controls) =>
            controls.map((control) => control.getBoundingClientRect().height),
          );
        expect(await widthLeft()).toBe(0);
        expect(Math.min(...(await heights()))).toBeGreaterThanOrEqual(44);
        await on(page).a11y.check(`question on ${size}`);

        await text.read(ENGLISH_ANSWER.text);
        await expect(text.locators.status).toBeEmpty();

        expect(await widthLeft()).toBe(0);
        expect(Math.min(...(await heights()))).toBeGreaterThanOrEqual(44);
        await on(page).a11y.check(`places on ${size}`);
      },
    );
  });
}
