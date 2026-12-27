import type { Page } from '@playwright/test';
import { expect, json, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';
import { listItem, tourDetail } from '../fixtures/api-responses';
import { gate, messagesIn } from '../fixtures/planner-journeys';

// What a saved edit changes, on screen and on the server, and what it leaves alone.

const english = messagesIn('en');

const ALPINE = mockTour({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Alpine Loop',
  description: 'Two lines\r\nas an upload stores them',
  createdAt: '2026-07-02T08:00:00.000Z',
  images: [1, 2].map((index) => mockPhoto({ id: `33333333-3333-4333-8333-00000000000${index}` })),
});
const COASTAL = mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run' });

staticTest.use({ mockAccount: { tours: [ALPINE, COASTAL] } });

/** Stores edits of the Alpine Loop as the API does, once `before` is over; returns them as sent. */
async function acceptEdits(page: Page, { stored = ALPINE, before = Promise.resolve() } = {}) {
  const edits: object[] = [];
  await page.route(`**/api/v1/tours/${ALPINE.id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const edit = route.request().postDataJSON() as object;
    edits.push(edit);
    await before;
    return json(route, { body: listItem({ ...stored, ...edit }) });
  });
  return edits;
}

staticTest('an edited tour keeps its photos on screen', async ({ on, page }) => {
  await acceptEdits(page);
  const { name, photos } = on(page).detail.locators;
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await expect(photos.thumbnails).toHaveCount(2);

  await on(page).detail.do.openEdit();
  await on(page).modal.edit.do.setName('Alpine Loop, wet');
  await on(page).modal.edit.do.submit();

  await expect(name).toHaveText('Alpine Loop, wet');
  await expect(photos.thumbnails).toHaveCount(2);
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 } });

  staticTest('a saved edit leaves the bar hidden', async ({ on, page }) => {
    await acceptEdits(page);
    await page.goto('/');
    await on(page).list.row('Alpine Loop').do.click();
    await expect(on(page).places()).toBeHidden();

    await on(page).detail.do.openEdit();
    await on(page).modal.edit.do.setName('Renamed');
    await on(page).modal.edit.do.submit();

    await expect(on(page).detail.locators.name).toHaveText('Renamed');
    await expect(on(page).places()).toBeHidden();
    await on(page).detail.do.close();
    await expect(on(page).places()).toBeVisible();
  });
});

staticTest('a change made on another device survives an edit here', async ({ on, page }) => {
  const stored = { ...ALPINE, name: 'Grossglockner', description: 'With Anna' };
  const detail = gate();
  const edits = await acceptEdits(page, { stored });
  await page.route(`**/api/v1/tours/${ALPINE.id}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await detail.opened;
    return json(route, { body: tourDetail(stored) });
  });
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await on(page).detail.do.openEdit();
  await on(page).modal.edit.do.close();
  detail.open();

  await expect(on(page).detail.locators.name).toHaveText('Grossglockner');
  await expect(on(page).detail.locators.description).toHaveText('With Anna');
  await expect(on(page).list.row('Grossglockner')()).toBeVisible();
  await on(page).detail.do.openEdit();
  await expect(on(page).modal.edit.locators.name).toHaveValue('Grossglockner');
  await on(page).modal.edit.do.setDate('2026-07-04');
  await on(page).modal.edit.do.submit();

  await expect(on(page).modal.edit()).toBeHidden();
  await expect(on(page).detail.locators.date).toHaveText('4 Jul 2026');
  expect(edits).toEqual([{ createdAt: '2026-07-04T08:00:00.000Z' }]);
});

staticTest('a description in several lines is sent only once changed', async ({ on, page }) => {
  const edits = await acceptEdits(page);
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await on(page).detail.do.openEdit();
  await on(page).modal.edit.do.setName('Renamed');
  await on(page).modal.edit.do.submit();

  await expect(on(page).detail.locators.name).toHaveText('Renamed');
  expect(edits).toEqual([{ name: 'Renamed' }]);
});

staticTest.describe('an edit that is answered late', () => {
  const answer = { open: () => {} };

  staticTest.beforeEach(async ({ on, page }) => {
    const { open, opened } = gate();
    answer.open = open;
    await acceptEdits(page, { before: opened });
    await page.goto('/');
    await on(page).list.row('Alpine Loop').do.click();
    await on(page).detail.do.openEdit();
    await on(page).modal.edit.do.setName('Renamed');
    await on(page).modal.edit.do.submit();
    await page.keyboard.press('Escape');
    await expect(on(page).modal.edit()).toBeHidden();
  });

  staticTest('leaves the tour opened meanwhile on screen', async ({ on, page }) => {
    await on(page).list.row('Coastal Run').do.click();
    await on(page).detail.do.openEdit();
    await on(page).modal.edit.do.setDescription('Typed meanwhile');
    answer.open();

    await expect(on(page).list.row('Renamed')()).toBeVisible();
    await expect(on(page).detail.locators.name).toHaveText('Coastal Run');
    await expect(on(page).modal.edit()).toBeVisible();
    await expect(on(page).modal.edit.locators.description).toHaveValue('Typed meanwhile');
  });

  staticTest('leaves a closed panel closed', async ({ on, page }) => {
    await on(page).detail.do.close();
    answer.open();

    await expect(on(page).list.row('Renamed')()).toBeVisible();
    await expect(on(page).detail()).toBeHidden();
  });
});

staticTest('what is typed on while an edit is saved stays', async ({ on, page }) => {
  const { open, opened } = gate();
  const edits = await acceptEdits(page, { before: opened });
  const { edit } = on(page).modal;
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await on(page).detail.do.openEdit();
  await edit.do.setDescription('First part');
  await edit.do.setDate('2026-07-04');
  await edit.do.submit();
  await edit.do.setDescription('First part and more');
  open();

  await expect(on(page).detail.locators.description).toHaveText('First part');
  await expect(edit()).toBeVisible();
  await expect(edit.locators.description).toHaveValue('First part and more');
  await expect(edit.locators.buttons.submit).toBeEnabled();
  await edit.do.submit();

  await expect(edit()).toBeHidden();
  await expect(on(page).detail.locators.description).toHaveText('First part and more');
  expect(edits).toEqual([
    { description: 'First part', createdAt: '2026-07-04T08:00:00.000Z' },
    { description: 'First part and more' },
  ]);
});

staticTest.describe('an edit that fails late', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/net::ERR_FAILED/, /Failed to fetch/] } });

  staticTest('is reported with its name, not in another form', async ({ on, page }) => {
    const { open, opened } = gate();
    await page.route(`**/api/v1/tours/${ALPINE.id}`, async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      await opened;
      return route.abort();
    });
    await page.goto('/');
    await on(page).list.row('Alpine Loop').do.click();
    await on(page).detail.do.openEdit();
    await on(page).modal.edit.do.setName('Renamed');
    await on(page).modal.edit.do.submit();
    await page.keyboard.press('Escape');
    await on(page).list.row('Coastal Run').do.click();
    await on(page).detail.do.openEdit();
    open();

    await expect(on(page).main.locators.alerts).toHaveText(
      `Alpine Loop: ${english['errors.network']}`,
    );
    await expect(on(page).modal.edit.locators.error).toBeHidden();
  });
});
