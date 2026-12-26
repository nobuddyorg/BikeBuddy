import { readFile } from 'node:fs/promises';
import type { Download } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { message } from '../fixtures/collection-journeys';
import {
  lookBackAccount,
  RIDDEN_AND_PLANNED,
  RIDDEN_TRIP,
  WRITTEN,
} from '../fixtures/look-back-journeys';

const STORAGE = 'http://127.0.0.1:10000/devstoreaccount1/';
const FAILING = 'photo-wine-31';

const account = lookBackAccount();
const STREET = 'Vine Lane 5';
staticTest.use({
  // A photo that fails, and the lines of the rides.
  allowedConsoleErrors: { matching: [new RegExp(`${FAILING}|/v1/map`)] },
  mockAccount: {
    ...account,
    tours: account.tours.map((tour) => ({
      ...tour,
      gpxFileUrl: `${STORAGE}gpx/${tour.id}.gpx`,
      images: tour.images.map((photo) => ({
        ...photo,
        url: `${STORAGE}tour-images/${photo.id}.jpg`,
      })),
    })),
    trips: account.trips.map((trip) => ({
      ...trip,
      start: { ...trip.start, name: `${STREET}, Frankfurt` },
    })),
  },
});

staticTest.beforeEach(async ({ page }) => {
  await page.route(`${STORAGE}**`, (route) => {
    const file = route.request().url().endsWith('.gpx')
      ? { body: '<gpx></gpx>' }
      : { path: 'fixtures/sample.jpg' };
    return route.fulfill({ ...file, headers: { 'access-control-allow-origin': '*' } });
  });
});

const contentOf = async (download: Download) => readFile(await download.path());

staticTest(
  'a trip is taken along as a ZIP file, a page for others and a photo book',
  async ({ context, on, page }) => {
    await page.goto('/');
    const { a11y, lookBack, trips } = on(page);
    const { book, buttons, make, takeAlong } = lookBack.locators;
    const { page: forOthers } = takeAlong;
    await trips.do.open(RIDDEN_TRIP.name);

    const isFailing = (url: URL) => url.pathname.includes(FAILING);
    await page.route(isFailing, (route) => route.abort());
    await buttons.takeAlong.click();
    await takeAlong.zip.click();
    await expect(make.content).toHaveText(/2 GPX files\s*6 photos/);
    // For a keyboard and a screen reader, the dialog begins at what it shows.
    await expect(make.submit).toBeFocused();
    // Nobody hides anything in the original files, so that is said.
    await expect(make.hideHome).toBeHidden();
    await expect(make.hint).toHaveText(message('takeAlong.homeInFiles'));
    let download = page.waitForEvent('download');
    await make.submit.click();
    expect((await download).suggestedFilename()).toBe('Vosges_in_June.zip');
    expect((await contentOf(await download)).includes('Photos/02_')).toBe(false);
    await expect(make.status).toContainText('Photos/02_Along_the_wine_route_01.jpg');
    // A second try loads only what is missing.
    const loaded: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith(STORAGE)) loaded.push(request.url());
    });
    await page.unroute(isFailing);
    download = page.waitForEvent('download');
    await make.submit.click();
    const zip = await contentOf(await download);
    for (const name of ['01_Out_over_the_hills.gpx', 'Photos/02_Along_the_wine_route_01.jpg'])
      expect(zip.includes(name)).toBe(true);
    await expect(make.status).toHaveText(message('takeAlong.done'));
    expect(loaded).toEqual([expect.stringContaining(FAILING)]);
    await make.close.click();
    await expect(buttons.takeAlong).toBeFocused();

    await buttons.takeAlong.click();
    await forOthers.click();
    await expect(make.hideHome).toBeChecked();
    await expect(make.hideHome).toBeFocused();
    await a11y.check('what is in the page for others');
    download = page.waitForEvent('download');
    await make.submit.click();
    expect((await download).suggestedFilename()).toBe('Vosges_in_June.html');
    const story = (await contentOf(await download)).toString();
    expect(story).not.toContain(STREET);
    expect(story).toContain('Start – Hotel at the Gate');
    const reader = await context.newPage();
    await reader.route('**', (route) => route.abort());
    await reader.setContent(story);
    await expect(reader).toHaveTitle(RIDDEN_TRIP.name);
    await expect(reader.getByText(WRITTEN)).toBeVisible();
    const photos = await reader
      .locator('img')
      .evaluateAll((images: HTMLImageElement[]) => images.map(({ naturalWidth }) => naturalWidth));
    expect(photos).toHaveLength(6);
    expect(Math.min(...photos)).toBeGreaterThan(0);
    await reader.close();
    await make.close.click();

    await buttons.takeAlong.click();
    await takeAlong.book.click();
    await page.evaluate(() => {
      window.print = () => document.body.setAttribute('data-printed', '');
    });
    await make.submit.click();
    await expect(page.locator('body')).toHaveAttribute('data-printed');
    await page.emulateMedia({ media: 'print' });
    await expect(book.pages).toHaveCount(3);
    await expect(book.photos).toHaveCount(5);
    await expect(book.photos.first()).toBeVisible();
    await expect(book.pages.nth(1)).toContainText(WRITTEN);
    await expect(make.root).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await expect(book.pages.first()).toBeHidden();
    await make.close.click();
    await expect(book.pages).toHaveCount(0);

    // Closed while its first photo is read, it takes in no other one.
    const reading = await page.evaluateHandle(() => {
      const seen = { addresses: [] as string[], goOn: () => {} };
      const create = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (file) => {
        seen.addresses.push(create(file));
        return seen.addresses[seen.addresses.length - 1];
      };
      HTMLImageElement.prototype.decode = () =>
        new Promise((resolve) => {
          seen.goOn = resolve;
        });
      return seen;
    });
    const addressCount = () => reading.evaluate(({ addresses }) => addresses.length);
    await buttons.takeAlong.click();
    await takeAlong.book.click();
    await make.submit.click();
    await expect.poll(addressCount).toBe(1);
    await make.close.click();
    await reading.evaluate(({ goOn }) => goOn());
    expect(await addressCount()).toBe(1);
  },
);

staticTest(
  'a collection does not leave a phone while its home cannot be hidden, unless that is wanted',
  async ({ on, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route(
      ({ pathname }) => pathname.endsWith('/v1/map'),
      (route) => route.fulfill({ status: 500 }),
    );
    await page.goto('/');
    const { a11y, collections, lookBack } = on(page);
    const { buttons, make, takeAlong } = lookBack.locators;
    const { page: forOthers } = takeAlong;
    await collections.do.open(RIDDEN_AND_PLANNED.name);
    await buttons.takeAlong.click();
    await a11y.check('what can be taken along');
    await forOthers.click();
    await make.submit.click();
    await expect(make.error).toHaveText(message('share.homeUnknown'));

    await make.hideHome.uncheck();
    await expect(make.error).toBeHidden();
    await expect(make.hint).toHaveText(message('takeAlong.homeShown'));
    const download = page.waitForEvent('download');
    await make.submit.click();
    expect((await contentOf(await download)).toString()).toContain('The way out');
    await expect(make.status).toHaveText(message('takeAlong.done'));

    // Closed while it loads, nothing of it comes any more.
    await make.close.click();
    await buttons.takeAlong.click();
    await takeAlong.zip.click();
    await page.route(`${STORAGE}**`, () => {});
    await make.submit.click();
    await expect(make.status).toHaveText(message('lookBack.loading'));
    await page.keyboard.press('Escape');
    await expect(make.root).toBeHidden();
    await buttons.takeAlong.click();
    await takeAlong.zip.click();
    await expect(make.submit).toBeEnabled();
    await expect(make.status).toBeEmpty();
  },
);
