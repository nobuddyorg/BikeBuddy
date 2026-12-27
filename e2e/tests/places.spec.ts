import type { Page } from '@playwright/test';
import { expect, mockPlan, staticTest } from '../fixtures/api-mocks';
import { account, ALPS, english, RHINE } from '../fixtures/collection-journeys';
import { gate } from '../fixtures/planner-journeys';

const LAKES = mockPlan({ id: 'f6666666-6666-4666-8666-666666666666', name: 'To the lakes' });

staticTest.use({ mockAccount: { ...account(), plans: [LAKES] } });

const PHONE = { width: 390, height: 844 };

for (const { name, viewport, colorScheme } of [
  { name: 'the rail of a desktop', viewport: { width: 1280, height: 800 }, colorScheme: 'light' },
  { name: 'the bar of a phone', viewport: PHONE, colorScheme: 'dark' },
] as const) {
  staticTest.describe(name, () => {
    staticTest.use({ viewport, colorScheme });

    staticTest(
      'offers new things behind the +, which Escape and Back close',
      async ({ on, page }) => {
        await page.goto('/');
        const { a11y, places } = on(page);
        const { buttons, newItems, newMenu } = places.locators;
        await places.do.openNewMenu();
        await expect(newItems.upload).toBeFocused();
        await a11y.check('what the + offers');
        await page.keyboard.press('Escape');
        await expect(newMenu).toBeHidden();
        await expect(buttons.add).toBeFocused();

        await places.do.openNewMenu();
        await page.goBack();
        await expect(newMenu).toBeHidden();
        await expect(buttons.add).toBeFocused();
        await expect(buttons.tours).toHaveAttribute('aria-current', 'page');
      },
    );
  });
}

staticTest.describe('beside the lists of a desktop', () => {
  staticTest.use({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });

  staticTest('what is open is a card, and its line stands out', async ({ on, page }) => {
    await page.goto('/');
    const { a11y, detail, list, map, modal, planCard, planner, plans } = on(page);
    const { buttons, name, places: through } = planCard.locators;
    const others = String(account().tours.length - 1);
    await expect(map()).toHaveAttribute('data-route-lines', String(account().tours.length));
    await map.do.settle();
    const onAll = await map.do.lineSpot('south');
    await list.row(RHINE.name).do.click();
    await expect(detail.locators.name).toHaveText(RHINE.name);
    await expect(map()).toHaveAttribute('data-route-lines', '1');
    await expect(map()).toHaveAttribute('data-pale-lines', others);
    const zoomOnTour = await map.do.settle();

    await plans.do.pick(LAKES.name);
    await expect(name).toBeFocused();
    await expect(name).toHaveText(LAKES.name);
    await expect(through).toHaveText('Schwäbisch Gmünd – Augsburg');
    await expect(detail()).toBeHidden();
    await expect(map()).toHaveAttribute('data-route-lines', '1');
    await expect(map()).toHaveAttribute('data-pale-lines', String(account().tours.length));
    expect(await map.do.settle()).not.toBe(zoomOnTour);
    await a11y.check('a plan beside its list');
    const download = page.waitForEvent('download');
    await planCard.do.downloadGpx();
    expect((await download).suggestedFilename()).toBe('To_the_lakes.gpx');
    await buttons.menu.click();
    await expect(buttons.uploadRide).toBeVisible();
    await expect(buttons.useAsDay).toBeVisible();
    await a11y.check('the menu of a plan beside its list');
    await buttons.markDone.click();
    await expect(modal.confirm()).toContainText(LAKES.name);
    // Escape takes the question first, and only then the card.
    await page.keyboard.press('Escape');
    await expect(modal.confirm()).toBeHidden();
    await expect(planCard()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(planCard()).toBeHidden();
    await plans.do.pick(LAKES.name);

    await page.goBack();
    await expect(planCard()).toBeHidden();
    await expect(plans.row(LAKES.name)).toBeFocused();
    await expect(map()).toHaveAttribute('data-route-lines', String(account().tours.length));
    await map.do.settle();
    expect(await map.do.lineSpot('south')).toEqual(onAll);
    await plans.do.open(LAKES.name);
    await expect(planCard()).toBeHidden();
    await planner.do.close();
    // Back at its card.
    await expect(name).toHaveText(LAKES.name);
    await expect(map()).toHaveAttribute('data-pale-lines', String(account().tours.length));
    await planCard.do.close();
    await expect(map()).toHaveAttribute('data-pale-lines', '0');
  });

  staticTest('a GPX file is taken wherever it is dropped', async ({ on, page }) => {
    await page.goto('/');
    const { main, modal } = on(page);
    await expect(main.locators.sidebar).toBeVisible();
    await main.do.dropGpx('evening.gpx');
    await expect(modal.upload.locators.batchRows).toContainText('evening.gpx');
    await main.do.dropGpx('morning.gpx');
    await expect(modal.upload.locators.batchRows).toContainText('morning.gpx');
  });
});

/** What a thumb would hit in the middle of the bar. */
const isBarOnTop = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('#main-nav');
    const { left, width, bottom } = bar!.getBoundingClientRect();
    return bar!.contains(document.elementFromPoint(left + width / 2, bottom - 20));
  });

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  staticTest(
    'the bar goes while something is open, and Back leads to the place',
    async ({ on, page }) => {
      await page.goto('/');
      const { collection, collections, detail, list, places } = on(page);
      const panel = gate();
      const PANEL = '**/ui/collectionPanel.js';
      await page.route(PANEL, async (route) => {
        await panel.opened;
        await route.continue();
      });
      await places.do.showCollections();
      await expect(places.locators.current).toHaveText(english['nav.collections']);
      const isAsked = page.waitForRequest(PANEL);
      await collections.row(ALPS.name).click();
      await isAsked;
      // Not waited for any longer, it does not open over what the rider went to.
      await page.goBack();
      await expect(page).toHaveURL('/');
      const isRead = page.waitForResponse(`**/api/v1/collections/${ALPS.id}`, { timeout: 1500 });
      panel.open();
      await expect(isRead).rejects.toThrow('Timeout');
      await places.do.showCollections();
      await collections.row(ALPS.name).click();
      await expect(collection.locators.title).toBeFocused();
      await expect(places()).toBeHidden();
      await page.goBack();
      await expect(places()).toBeVisible();
      await expect(places.locators.current).toHaveText(english['nav.collections']);

      await page.goBack();
      await expect(places.locators.current).toHaveText(english['nav.tours']);
      expect(await isBarOnTop(page)).toBe(true);
      await list.row(RHINE.name).do.click();
      await expect(detail.locators.name).toHaveText(RHINE.name);
      await expect(places()).toBeHidden();
      await page.goBack();
      await expect(places()).toBeVisible();
    },
  );
});
