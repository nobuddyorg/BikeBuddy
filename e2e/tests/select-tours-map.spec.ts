import { expect, mockTour, staticTest } from '../fixtures/api-mocks';

// The lines painted are what tells that the map shows exactly the checked tours.
// Static, not full stack: the API refuses a GPX without a track, so only a tour stored before that has none.

staticTest.describe('selecting tours drives the map', () => {
  staticTest.use({
    mockAccount: {
      tours: [
        mockTour({
          id: '77777777-7777-4777-8777-777777777777',
          name: 'MapSelect Tour With Data',
          createdAt: '2026-06-02T08:00:00.000Z',
          heatmapData: [
            [48.1, 11.5],
            [48.11, 11.51],
          ],
        }),
        mockTour({
          id: '88888888-8888-4888-8888-888888888888',
          name: 'MapSelect Tour No Data',
          createdAt: '2026-06-01T08:00:00.000Z',
        }),
      ],
    },
  });

  staticTest('map reflects exactly the checked tours', async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();
    await expect(on(page).list.locators.count).toHaveText('2');

    // Nothing selected yet: the data tour's points count.
    await expect.poll(() => on(page).map.do.paintedPixels()).toBeGreaterThan(0);

    await on(page).list.do.enterSelectMode();
    await expect(on(page).list.locators.selection.count).toHaveText('0 selected');

    await on(page).list.row('MapSelect Tour No Data').do.click();
    await expect(on(page).list.locators.selection.count).toHaveText('1 selected');
    await expect.poll(() => on(page).map.do.paintedPixels()).toBe(0);

    await on(page).list.row('MapSelect Tour With Data').do.click();
    await expect(on(page).list.locators.selection.count).toHaveText('2 selected');
    await expect.poll(() => on(page).map.do.paintedPixels()).toBeGreaterThan(0);

    // Empty again, so the map is updating on every toggle, not just the first.
    await on(page).list.row('MapSelect Tour With Data').do.click();
    await expect(on(page).list.locators.selection.count).toHaveText('1 selected');
    await expect.poll(() => on(page).map.do.paintedPixels()).toBe(0);

    // Nothing checked in select mode: the map falls back to all tours.
    await on(page).list.row('MapSelect Tour No Data').do.click();
    await expect(on(page).list.locators.selection.count).toHaveText('0 selected');
    await expect(on(page).list.locators.selection.bar).toBeVisible();
    await expect.poll(() => on(page).map.do.paintedPixels()).toBeGreaterThan(0);

    // Re-checked, so the cancel below tests the exit path, not the fallback again.
    await on(page).list.row('MapSelect Tour No Data').do.click();
    await expect.poll(() => on(page).map.do.paintedPixels()).toBe(0);

    await on(page).list.do.cancelSelect();
    await expect(on(page).list.locators.selection.bar).toBeHidden();
    await expect.poll(() => on(page).map.do.paintedPixels()).toBeGreaterThan(0);
  });

  staticTest('a selection made while the map loads waits for that load', async ({ on, page }) => {
    const mapRequests: string[] = [];
    let releaseMap = () => {};
    const mapHeld = new Promise<void>((resolve) => (releaseMap = resolve));
    await page.route('**/api/v1/map', async (route) => {
      mapRequests.push(route.request().url());
      await mapHeld;
      await route.fallback();
    });

    await page.goto('/');
    await expect(on(page).list.locators.count).toHaveText('2');
    await on(page).list.do.enterSelectMode();
    await on(page).list.row('MapSelect Tour With Data').do.click();
    await expect(on(page).list.locators.selection.count).toHaveText('1 selected');
    releaseMap();

    await expect(on(page).map.locators.empty).toBeHidden();
    expect(mapRequests).toHaveLength(1);
  });
});

staticTest.describe('many at once', () => {
  // Newest first, as the list shows them.
  const tours = Array.from({ length: 8 }, (_, index) =>
    mockTour({
      id: `99999999-9999-4999-8999-99999999999${index}`,
      name: `${index < 3 ? 'Alps' : 'Coast'} ${index + 1}`,
      createdAt: `2026-06-${20 - index}T08:00:00.000Z`,
    }),
  );
  staticTest.use({ mockAccount: { tours } });

  staticTest('Shift ticks all from the last click to this one', async ({ on, page }) => {
    const { list } = on(page);
    const { selection, status } = list.locators;
    const click = (name: string, modifiers: 'Shift'[] = []) =>
      list.row(name).locators.content.click({ modifiers });
    await page.goto('/');
    await list.do.enterSelectMode();
    await click('Alps 1');
    await click('Coast 5', ['Shift']);
    await expect(selection.count).toHaveText('5 selected');
    await expect(status).toHaveText('5 selected');
    expect(await page.evaluate(() => String(getSelection()))).toBe('');

    await click('Coast 5');
    await click('Coast 8');
    await click('Coast 6', ['Shift']);
    await expect(selection.count).toHaveText('7 selected');
    await expect(list.row('Coast 5').locators.checkbox).not.toBeChecked();

    // Nothing to go on from in what is found next.
    await list.do.search('coast');
    await expect(list.locators.rows).toHaveCount(5);
    await click('Coast 6');
    await list.do.search('');
    await expect(list.locators.rows).toHaveCount(8);
    await click('Alps 1');
    await list.do.search('coast');
    await expect(list.locators.rows).toHaveCount(5);
    await click('Coast 8', ['Shift']);
    await expect(selection.count).toHaveText('5 selected');
  });

  staticTest(
    'Ctrl+A ticks what is shown, and in a field only marks its text',
    async ({ on, page }) => {
      const { list } = on(page);
      const { selection, search } = list.locators;
      await page.goto('/');
      await list.do.search('coast');
      await expect(on(page).search.locators.names).toHaveCount(5);
      await list.do.enterSelectMode();
      await page.keyboard.press('ControlOrMeta+a');
      await expect(selection.count).toHaveText('5 selected');
      await expect(list.row('Coast 8').locators.checkbox).toBeChecked();

      await list.row('Coast 8').do.click();
      await search.press('ControlOrMeta+a');
      await expect(selection.count).toHaveText('4 selected');
      expect(await page.evaluate(() => String(getSelection()))).toBe('coast');
    },
  );
});
