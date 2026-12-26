import type { Locator, Page } from '@playwright/test';
import { expect, json, mockCollection, staticTest } from '../fixtures/api-mocks';
import {
  ALPS,
  FOREST,
  RHINE,
  VOSGES,
  account,
  english,
  openAlps,
  refuseSaves,
  storedNow,
} from '../fixtures/collection-journeys';
import type { On } from '../fixtures/planner-journeys';
import { boxOf, takesEveryTap } from '../geometry';

// Collections with a keyboard, a screen reader, a thumb, and on the narrowest screen.

const MIN_TARGET_PX = 44;
const MIN_GAP_PX = 8;
// Layout rounds to fractions of a pixel.
const ROUNDING_PX = 0.5;

staticTest.use({ mockAccount: account() });

staticTest('need nothing but a keyboard', async ({ on, page, collectionApi }) => {
  await page.goto('/');
  const { collection, collections, modal, places } = on(page);
  const { tours, tourMenu, title } = collection.locators;
  // A key press waits for nothing.
  await expect(places.locators.buttons.collections).toBeVisible();
  await places.locators.buttons.collections.press('Enter');
  await collections.row(ALPS.name).press('Enter');
  await expect(title).toBeFocused();
  await expect(tours).toHaveCount(3);

  await tours.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(tours.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(collection.tour(VOSGES.name)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  await expect(tourMenu.open).toBeFocused();
  await tourMenu.moveEarlier.press('Enter');
  await expect(tours.first()).toContainText(VOSGES.name);
  await page.keyboard.press('Escape');
  await expect(collection.tour(VOSGES.name)).toBeFocused();

  await collection.locators.buttons.menu.press('Enter');
  await collection.locators.buttons.edit.press('Enter');
  await expect(modal.collection.edit.locators.name).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal.collection.edit()).toBeHidden();
  await expect(collection.locators.buttons.menu).toBeFocused();

  await collection.locators.buttons.close.press('Enter');
  await expect(collection()).toBeHidden();
  await expect(collections.row(ALPS.name)).toBeFocused();
  await expect
    .poll(() => storedNow(collectionApi)?.tourIds)
    .toEqual([VOSGES.id, RHINE.id, FOREST.id]);
});

/** Shows each state of the collections in turn, and calls `check` in it. */
async function visitStates(page: Page, on: On, check: (state: string) => Promise<void>) {
  const { collection, collections, detail, list, modal, places } = on(page);
  const { buttons, tourMenu, tours } = collection.locators;
  const dialogs = modal.collection;
  await page.goto('/');
  await places.do.showCollections();
  await expect(collections.row(ALPS.name)).toBeVisible();
  await check('the cards');

  await places.do.start('collection');
  await check('a new collection');
  await dialogs.picker.locators.close.click();

  await collections.row(ALPS.name).click();
  await expect(tours).toHaveCount(3);
  await check('an open collection');
  await tours.first().click();
  await check('a selected tour');
  await tours.first().click();
  await check('the menu of a tour');
  await tourMenu.write.click();
  await check('writing about a tour');
  await dialogs.text.locators.close.click();
  await buttons.menu.click();
  await check('the menu of the collection');
  await buttons.edit.click();
  await check('name and description');
  await dialogs.edit.locators.close.click();
  await buttons.add.click();
  await check('adding tours');
  await dialogs.items.locators.close.click();
  await buttons.chooseHighlights.click();
  await check('choosing highlights');
  await dialogs.highlights.locators.close.click();
  await collection.locators.photos.first().click();
  await check('a photo');
  await modal.lightbox.do.close();
  await collection.do.close();
  await places.do.showTours();

  await list.row(RHINE.name).do.click();
  await expect(collections.locators.ofTour).toBeVisible();
  await check('a tour that is in one');
  await collections.locators.buttons.collectTour.click();
  await check('adding to a collection');
  await dialogs.picker.locators.close.click();
  await detail.do.close();
}

for (const { name, viewport, colorScheme } of [
  { name: 'a desktop, light', viewport: { width: 1280, height: 800 }, colorScheme: 'light' },
  { name: 'a phone, dark', viewport: { width: 390, height: 844 }, colorScheme: 'dark' },
] as const) {
  staticTest.describe(name, () => {
    staticTest.use({ viewport, colorScheme });

    staticTest('has no accessibility violation in any state', async ({ on, page }) => {
      staticTest.slow();
      await visitStates(page, on, (state) => on(page).a11y.check(state));
      await expect(on(page).list()).toBeVisible();
    });
  });
}

staticTest.describe('states that go wrong', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 500/] } });

  staticTest('have no accessibility violation', async ({ on, page }) => {
    const refuse = '**/api/v1/collections/*';
    const { a11y, collection, collections, places } = on(page);
    await openAlps(page, on);
    await refuseSaves(page, { status: 500, error: 'errors.unexpected' });
    await collection.locators.stars.first().click();
    await expect(collection.locators.saveStatus).toHaveText(english['collection.notSaved']);
    await a11y.check('not saved');

    await page.evaluate(() => sessionStorage.clear());
    await page.route(refuse, (route) =>
      json(route, { status: 500, body: { error: 'errors.unexpected' } }),
    );
    await page.goto('/');
    await collections.do.open(ALPS.name);
    await expect(collection.locators.loadError).toBeVisible();
    await a11y.check('not loaded');

    await page.route('**/api/v1/collections', (route) =>
      json(route, { status: 500, body: { error: 'errors.unexpected' } }),
    );
    await page.goto('/');
    await places.do.showCollections();
    await expect(collections.locators.loadError).toBeVisible();
    await a11y.check('no list');
  });
});

/** The controls on screen smaller than a target, by their text or accessible name. */
async function tooSmall(controls: Locator) {
  const measured = await Promise.all(
    (await controls.all()).map(async (control) => {
      const { width, height } = await boxOf(control);
      return { control: await control.ariaSnapshot(), side: Math.min(width, height) };
    }),
  );
  return measured.filter(({ side }) => side < MIN_TARGET_PX - ROUNDING_PX);
}

const visibleButtons = (root: Locator) => root.getByRole('button').filter({ visible: true });

for (const language of ['en', 'de', 'fr']) {
  staticTest.describe(`the narrowest phone in ${language}`, () => {
    staticTest.use({
      viewport: { width: 320, height: 640 },
      hasTouch: true,
      isMobile: true,
      locale: language,
    });

    staticTest('has room for every control, a thumb wide', async ({ on, page }) => {
      const { collection, collections, modal, places } = on(page);
      const roots = [
        places(),
        collections(),
        collection(),
        collection.locators.tourMenu.root,
        modal.collection.picker(),
        modal.collection.items(),
        modal.collection.edit(),
        modal.collection.text(),
        modal.collection.highlights(),
        modal.lightbox(),
      ];
      await visitStates(page, on, async (state) => {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, state).toBeLessThanOrEqual(0);
        for (const root of roots) expect(await tooSmall(visibleButtons(root)), state).toEqual([]);
      });
    });
  });
}

staticTest.describe('with long names, on the narrowest phone', () => {
  const NAMES = [
    'Vosges and Black Forest, the long way round over every pass',
    'Donaudampfschifffahrtsgesellschaftskapitänsausfahrt',
    'A8',
  ];
  staticTest.use({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
    isMobile: true,
    mockAccount: {
      ...account(),
      collections: NAMES.map((name, index) =>
        mockCollection({ id: `collection-${index}`, name, tourIds: [RHINE.id] }),
      ),
    },
  });

  staticTest('a tour names its collections side by side', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row(RHINE.name).do.tap();
    const { ofTour, linksOfTour } = on(page).collections.locators;
    await expect(linksOfTour).toHaveCount(NAMES.length);

    expect(await tooSmall(linksOfTour)).toEqual([]);
    expect(await ofTour.evaluate((line) => line.scrollWidth - line.clientWidth)).toBe(0);
    const [first, second, third] = await Promise.all((await linksOfTour.all()).map(boxOf));
    expect(first.y + first.height).toBeLessThanOrEqual(second.y);
    expect(second.y + second.height).toBeLessThanOrEqual(third.y);
  });
});

staticTest('leave room between the buttons of the lightbox', async ({ on, page }) => {
  await openAlps(page, on);
  await on(page).collection.locators.photos.first().click();
  const { star, useAsCover, dismiss } = on(page).modal.lightbox.locators.buttons;
  const [first, second, third] = [await boxOf(star), await boxOf(useAsCover), await boxOf(dismiss)];
  expect(second.x - (first.x + first.width)).toBeGreaterThanOrEqual(MIN_GAP_PX);
  expect(third.x - (second.x + second.width)).toBeGreaterThanOrEqual(MIN_GAP_PX);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  staticTest.describe(`a phone ${viewport.width} wide`, () => {
    staticTest.use({ viewport, hasTouch: true, isMobile: true });

    staticTest('lets one photo after the other go', async ({ on, page, collectionApi }) => {
      await openAlps(page, on);
      await on(page).collection.locators.photos.first().tap();
      const { dismiss } = on(page).modal.lightbox.locators.buttons;
      await dismiss.tap();
      await expect(on(page).main.locators.toasts).toHaveCount(1);

      expect(await takesEveryTap(dismiss)).toBe(true);
      await dismiss.tap();
      await expect.poll(() => storedNow(collectionApi)?.dismissedImages).toHaveLength(2);
    });
  });
}
