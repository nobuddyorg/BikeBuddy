import { expect, staticTest } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import { A_YEAR_AGO, MADE_BY_HAND, TODAY, TRIP, yearsAccount } from '../fixtures/year-journeys';

// What the app finds in the rides by itself: a trip, the rides that fit a rule, a year, a day a year ago.

const [DELETED] = yearsAccount().tours.filter(({ name }) => name === 'Odenwald round');

staticTest.use({
  // One that another device deletes, which the page still asks for.
  allowedConsoleErrors: { matching: [new RegExp(DELETED.id)] },
  mockAccount: yearsAccount(),
  timezoneId: 'Europe/Berlin',
  viewport: { width: 1280, height: 900 },
});

staticTest.beforeEach(async ({ on, page }) => {
  await page.clock.install({ time: new Date(TODAY) });
  await page.goto('/');
  await expect(on(page).list.locators.count).toHaveText('8');
});

const AUGUST = TRIP.map(({ id }) => id);

staticTest(
  'rides that were a trip become a collection, which then fills itself by a rule',
  async ({ collectionApi, mockAccount, on, page }) => {
    const { a11y, collection, collectionRule: rule, collections, places } = on(page);
    const { suggestion } = collections.locators;
    const stored = () => collectionApi.stored().find(({ id }) => id !== MADE_BY_HAND.id);
    await places.do.showCollections();
    await expect(suggestion.root).toContainText('14 – 16 Aug 2026: 3 tours, 710 km.');
    await a11y.check('the page of collections with a trip that is suggested, and years');

    await suggestion.make.click();
    await expect(collection.locators.title).toHaveText('14 – 16 Aug 2026');
    await expect(collection.locators.tours).toContainText(TRIP.map(({ name }) => name));
    expect(stored()).toMatchObject({ kind: 'collection', tourIds: AUGUST });

    await rule.do.open();
    await rule.do.save();
    // Nothing is chosen, which the browser says at the first field.
    await expect(rule()).toBeVisible();
    await expect(rule.locators.year).toHaveJSProperty(
      'validationMessage',
      english['rule.nothingChosen'],
    );
    await rule.locators.year.selectOption('2026');
    await rule.month(5).check();
    await rule.month(8).check();
    await rule.locators.maxKm.fill('300');
    await expect(rule.locators.fitting).toHaveText(message('rule.fits.other', { count: 4 }));
    await a11y.check('the rule of a collection');
    await rule.do.save();
    // The longest one does not fit, but was put in by hand.
    await expect(collection.locators.tours).toHaveCount(5);
    await expect(collection.locators.rule).toHaveText(
      'Tours by a rule: 2026 · May, Aug · up to 300 km',
    );

    await collection.do.openTourMenu(DELETED.name);
    await collection.locators.tourMenu.remove.click();
    await expect(rule.locators.leftOut.count).toHaveText(message('rule.leftOut.one', { count: 1 }));
    await expect.poll(() => stored()?.tourIds.length).toBe(4);
    await page.reload();
    // Taken out by hand it stays out, although it fits.
    await expect(rule.locators.leftOut.count).toBeVisible();
    await expect(collection.locators.tours).toHaveCount(4);
    await rule.do.putBackIn();
    await expect(collection.locators.tours).toHaveCount(5);
    await expect(rule.locators.leftOut.root).toBeHidden();

    // Another device deletes a ride that fits, which this page still lists: it is not put in without end.
    await expect.poll(() => stored()?.tourIds.length).toBe(5);
    await page.goBack();
    const deleted = mockAccount.tours.findIndex(({ id }) => id === DELETED.id);
    mockAccount.tours.splice(deleted, 1);
    const saves: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT') saves.push(request.url());
    });
    await collections.do.open('14 – 16 Aug 2026');
    for (const milliseconds of [1000, 1000, 1000, 1000]) {
      await page.clock.runFor(milliseconds);
      await expect(collection.locators.tours).toHaveCount(4);
    }
    expect(saves.length).toBeLessThan(2);
    mockAccount.tours.splice(deleted, 0, DELETED);
    await page.reload();
    await expect(collection.locators.tours).toHaveCount(5);

    await rule.do.open();
    await rule.locators.region.selectOption('map');
    await rule.locators.name.fill('nowhere');
    await expect(rule.locators.fitting).toHaveText(message('rule.fits.other', { count: 0 }));
    await rule.do.save();
    await expect(collection.locators.tours).toHaveText(/To the Vosges/);
    await expect.poll(() => stored()?.rule).toMatchObject({ year: 2026, name: 'nowhere' });

    await rule.do.open();
    await rule.do.end();
    await expect(collection.locators.rule).toBeHidden();
    await expect.poll(() => stored()?.rule).toBeUndefined();
    await expect(collection.locators.tours).toHaveCount(1);
  },
);

staticTest('what the rider puts away stays away', async ({ on, page }) => {
  const { collections, detail, list, places } = on(page);
  const { yearAgo } = list.locators;
  const { suggestion } = collections.locators;
  await expect(yearAgo.open).toHaveText(`A year ago today: ${A_YEAR_AGO.name}`);
  await yearAgo.open.click();
  await expect(detail.locators.name).toHaveText(A_YEAR_AGO.name);
  await page.goBack();
  await yearAgo.hide.click();
  await expect(yearAgo.root).toBeHidden();

  await places.do.showCollections();
  const kept = page.waitForResponse(
    (response) => response.request().method() === 'PATCH' && response.url().endsWith('/me'),
  );
  await suggestion.refuse.click();
  await expect(suggestion.root).toBeHidden();
  await kept;

  // As on another device, or after signing out: only the account knows the answer.
  await page.evaluate(() => localStorage.removeItem('bb-not-a-trip'));
  await page.reload();
  await expect(collections.locators.years).toHaveCount(3);
  await expect(suggestion.root).toBeHidden();
  await places.do.showTours();
  await expect(list.locators.count).toHaveText('8');
  await expect(yearAgo.root).toBeHidden();
});

staticTest('a year is looked back on beside the one before it', async ({ on, page }) => {
  const { a11y, collections, detail, lineChooser, lookBack, map, places } = on(page);
  const { year } = lookBack.locators;
  await places.do.showCollections();
  await expect(collections.locators.years).toHaveText([/^2026 5 tours/, /^2025 2 tours/, /^2024/]);
  await collections.locators.years.first().click();
  await expect(year.title).toHaveText('2026');
  await expect(year.figures).toHaveText(/5 tours.*965 km/s);
  // The 400 km of last November are still to come.
  await expect(year.compared).toHaveText('2025 up to the same day: 140 km');
  await expect(year.months).toHaveCount(8);
  await expect(year.months.last()).toContainText('710 km');
  await expect(map()).toHaveAttribute('data-lines', '5');
  await a11y.check('a year looked back on');

  // Where one ride ended the next began.
  await map.do.clickLine('south');
  await lineChooser.do.choose('Crest road');
  await expect(year.ride).toContainText('Crest road');
  await year.ride.click();
  await expect(detail.locators.name).toHaveText('Crest road');
  await page.keyboard.press('Escape');
  await expect(year.ride).toBeFocused();
  await expect(map()).toHaveAttribute('data-lines', '5');

  await page.goBack();
  await expect(collections.locators.years.first()).toBeFocused();
  await collections.locators.years.last().click();
  // With nothing in the year before there is nothing to compare.
  await expect(year.figures).toHaveText(/1 tour.*60 km/s);
  await expect(year.compared).toBeHidden();
});
