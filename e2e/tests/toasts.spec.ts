import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { ALPS as ALPS_COLLECTION, FOREST, account } from '../fixtures/collection-journeys';
import { boxOf, takesEveryTap } from '../geometry';

// Undo is a comfortable, readable target that does not run out while the rider reaches for it,
// and errors stay until read (#776).

const ALPS = mockTour({ id: '12121212-1212-4121-8121-121212121212', name: 'Alps crossing' });
const LAKE = mockTour({ id: '34343434-3434-4343-8343-343434343434', name: 'Lake loop' });

staticTest.use({ mockAccount: { tours: [ALPS, LAKE] } });

staticTest('hovering the Undo toast holds it and the pending delete', async ({ on, page }) => {
  await page.clock.install();
  await page.goto('/');
  const deleteRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE') deleteRequests.push(request.url());
  });

  await on(page).list.row('Alps crossing').do.click();
  await on(page).detail.do.deleteTour();
  const undoToast = on(page).main.locators.toasts.last();
  await undoToast.hover();
  await page.clock.runFor(30_000);

  await expect(undoToast).toBeVisible();
  expect(deleteRequests).toEqual([]);
  await on(page).a11y.check('undo toast');

  await on(page).main.locators.sidebar.hover();
  await page.clock.runFor(7_000);
  await expect(on(page).main.locators.toastActions).toHaveCount(0);
  await expect.poll(() => deleteRequests).toEqual([expect.stringContaining(ALPS.id)]);
});

staticTest(
  'focus inside the toast holds it too, and Undo restores the tour',
  async ({ on, page }) => {
    await page.clock.install();
    await page.goto('/');
    await on(page).list.row('Alps crossing').do.click();
    await on(page).detail.do.deleteTour();

    await on(page).main.locators.toastActions.last().focus();
    await page.clock.runFor(30_000);
    await page.keyboard.press('Enter');

    await expect(on(page).list.row('Alps crossing')()).toHaveCount(1);
  },
);

staticTest(
  'clicking beside Undo does not dismiss the toast; its close button does',
  async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Alps crossing').do.click();
    await on(page).detail.do.deleteTour();
    const undoToast = on(page).main.locators.toasts.last();

    await undoToast.click({ position: { x: 8, y: 8 } });
    await expect(on(page).main.locators.toastActions).toHaveCount(1);
    const { search } = on(page).list.locators;
    await search.focus();
    await on(page).main.locators.toastActions.focus();

    await on(page).main.do.dismissToast();
    await expect(search).toBeFocused();
    await expect(on(page).main.locators.toasts).toHaveCount(0);
    // Dismissed, not undone: the tour stays deleted.
    await expect(on(page).list.row('Alps crossing')()).toHaveCount(0);
  },
);

staticTest.describe('Undo from the keyboard', () => {
  for (const shortcut of ['Control+z', 'Meta+z']) {
    staticTest(`${shortcut} takes back the newest delete first`, async ({ on, page }) => {
      await page.goto('/');
      await on(page).list.row('Alps crossing').do.click();
      await on(page).detail.do.deleteTour();
      await on(page).list.row('Lake loop').do.click();
      await on(page).detail.do.deleteTour();
      await expect(on(page).main.locators.undoHint.last()).toHaveText(/Ctrl\+Z.*to undo/);

      await page.keyboard.press(shortcut);
      await expect(on(page).list.row('Lake loop').locators.content).toBeFocused();
      await expect(on(page).list.row('Alps crossing')()).toHaveCount(0);

      await page.keyboard.press(shortcut);
      await expect(on(page).list.row('Alps crossing').locators.content).toBeFocused();
      await expect(on(page).main.locators.toasts).toHaveCount(0);
    });
  }

  staticTest('it also takes back the only match of a search', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.do.search('Alps');
    const { names, nothing } = on(page).search.locators;
    await expect(names).toHaveText(['Alps crossing']);
    await on(page).search.hit('Alps crossing').click();
    await on(page).detail.do.deleteTour();
    await expect(on(page).tabs.locators.done).toBeFocused();
    await expect(nothing).toContainText('Alps');

    await page.keyboard.press('Control+z');

    await expect(on(page).search.hit('Alps crossing')).toBeFocused();
    await expect(on(page).list.locators.search).toHaveValue('Alps');
  });

  staticTest('it leaves the focus in an open dialog', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Alps crossing').do.click();
    await on(page).detail.do.deleteTour();
    await on(page).main.do.openHelp();

    await page.keyboard.press('Control+z');

    await expect(on(page).list.row('Alps crossing')()).toHaveCount(1);
    await expect(on(page).modal.help().locator(':focus')).toHaveCount(1);
  });

  staticTest('in a text field it undoes the typing alone', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Alps crossing').do.click();
    await on(page).detail.do.deleteTour();
    await on(page).list.locators.search.focus();
    await page.keyboard.type('Lake');

    await page.keyboard.press('Control+z');

    await expect(on(page).list.locators.search).not.toHaveValue('Lake');
    await expect(on(page).main.locators.toastActions).toHaveCount(1);
  });
});

staticTest.describe('an error toast', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 500/, /answered 500/] } });

  staticTest('is still on screen 8 seconds later, until it is closed', async ({ on, page }) => {
    await page.clock.install();
    await page.route(`**/api/v1/tours/${ALPS.id}`, (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
    );
    await page.goto('/');
    await on(page).list.row('Alps crossing').do.click();
    await on(page).detail.do.downloadGpx();
    await expect(on(page).main.locators.alerts).toHaveCount(1);

    await page.clock.runFor(8_000);
    await expect(on(page).main.locators.alerts).toHaveCount(1);

    await on(page).main.do.dismissToast();
    await expect(on(page).main.locators.alerts).toHaveCount(0);
  });

  staticTest('shows once, however often the same thing fails', async ({ on, page }) => {
    await page.route('**/api/v1/tours/*', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
    );
    await page.goto('/');
    await on(page).list.row('Alps crossing').do.click();
    await on(page).detail.do.downloadGpx();
    const { alerts } = on(page).main.locators;
    await expect(alerts).toHaveCount(1);
    const first = await alerts.elementHandle();

    await on(page).list.row('Lake loop').do.click();
    await on(page).detail.do.downloadGpx();

    // A new element, which a screen reader reads out again.
    await expect.poll(() => first?.evaluate((element) => element.isConnected)).toBe(false);
    await expect(alerts).toHaveCount(1);
  });
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 } });

  staticTest('Undo is a 44px target and the toast clears the map button', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Alps crossing').do.tap();
    await on(page).detail.do.deleteTour();
    await expect(on(page).places.locators.buttons.map).toBeVisible();

    const undo = await boxOf(on(page).main.locators.toastActions.last());
    const toast = await boxOf(on(page).main.locators.toasts.last());
    const fab = await boxOf(on(page).places.locators.buttons.map);
    expect(undo.height).toBeGreaterThanOrEqual(44);
    expect(undo.width).toBeGreaterThanOrEqual(44);
    expect(toast.y + toast.height).toBeLessThanOrEqual(fab.y);
  });

  staticTest('it covers neither a menu nor the end of a dialog', async ({ on, page }) => {
    await page.goto('/');
    const { detail, list, main, modal, places } = on(page);
    await list.row('Alps crossing').do.tap();
    await detail.do.deleteTour();
    await expect(main.locators.toastActions).toBeVisible();

    await places.do.openNewMenu();
    for (const entry of Object.values(places.locators.newItems)) {
      expect(await takesEveryTap(entry)).toBe(true);
    }
    await page.goBack();
    await list.row('Lake loop').do.tap();
    await detail.do.openEdit();

    await expect(main.locators.toastActions).toBeVisible();
    expect(await takesEveryTap(modal.edit.locators.buttons.submit)).toBe(true);
    expect(await takesEveryTap(modal.edit.locators.buttons.close)).toBe(true);
    expect(await takesEveryTap(main.locators.toastActions)).toBe(true);
  });
});

staticTest.describe('beside a wide dialog', () => {
  staticTest.use({ mockAccount: { ...account(), tours: [...account().tours, LAKE] } });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
  ]) {
    staticTest(`at ${viewport.width}px it leaves the cross free`, async ({ on, page }) => {
      const { collection, collections, detail, list, main, modal } = on(page);
      const { share } = modal;
      await page.setViewportSize(viewport);
      await page.goto('/');
      const deleteLake = async () => {
        await list.row(LAKE.name).do.click();
        await detail.do.deleteTour();
        await expect(main.locators.toastActions).toBeVisible();
      };
      await deleteLake();
      await list.row(FOREST.name).do.click();
      await share.do.openForTour();
      await expect(share()).toBeVisible();
      expect(await takesEveryTap(share.locators.buttons.close)).toBe(true);
      expect(await takesEveryTap(main.locators.toastActions)).toBe(true);
      await share.do.close();
      await expect(share()).toBeHidden();

      await collections.do.open(ALPS_COLLECTION.name);
      await collection.locators.buttons.chooseHighlights.click();
      await expect(modal.collection.highlights.locators.photos).toHaveCount(4);
      await expect(main.locators.toastActions).toBeVisible();
      expect(await takesEveryTap(modal.collection.highlights.locators.close)).toBe(true);
    });
  }
});
