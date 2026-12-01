import { expect, mockTour, staticTest } from '../fixtures/api-mocks';

// Typed text survives a stray click beside a form dialog, and Save sends once (#778).

const ALPS = mockTour({
  id: '12121212-1212-4121-8121-121212121212',
  name: 'Alps crossing',
  description: 'Old text',
});

staticTest.use({ mockAccount: { tours: [ALPS] } });

staticTest.beforeEach(async ({ page }) => {
  await page.goto('/');
});

staticTest('a backdrop click leaves the Edit dialog open with its edits', async ({ on, page }) => {
  await on(page).list.row('Alps crossing').do.click();
  await on(page).detail.do.openEdit();
  await on(page).modal.edit.do.setDescription('New text');

  await on(page).modal.edit.do.clickBackdrop();

  await expect(on(page).modal.edit()).toBeVisible();
  await expect(on(page).modal.edit.locators.description).toHaveValue('New text');

  // Closed on purpose, the draft is still there when the dialog comes back.
  await on(page).modal.edit.do.close();
  await on(page).detail.do.openEdit();
  await expect(on(page).modal.edit.locators.description).toHaveValue('New text');
});

staticTest('two quick clicks on Save send one PATCH', async ({ on, page }) => {
  const patches: string[] = [];
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(`**/api/v1/tours/${ALPS.id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    patches.push(route.request().url());
    await answered;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...ALPS, name: 'Renamed' }),
    });
  });
  await on(page).list.row('Alps crossing').do.click();
  await on(page).detail.do.openEdit();
  await on(page).modal.edit.do.setName('Renamed');

  await on(page).modal.edit.do.submit();
  await expect(on(page).modal.edit.locators.buttons.submit).toBeDisabled();
  await on(page).modal.edit.locators.name.press('Enter');
  answer();

  await expect(on(page).modal.edit()).toBeHidden();
  await expect(on(page).detail.locators.name).toHaveText('Renamed');
  expect(patches).toHaveLength(1);

  // Saved, so the next Edit starts from the tour again, not from a draft.
  await on(page).detail.do.openEdit();
  await expect(on(page).modal.edit.locators.buttons.submit).toBeEnabled();
});

staticTest(
  'a backdrop click leaves the Upload dialog open with its fields',
  async ({ on, page }) => {
    await on(page).main.do.openUpload();
    await on(page).modal.upload.do.setName('Morning ride');
    await on(page).modal.upload.do.pickFile({
      name: 'ride.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from('<?xml version="1.0"?><gpx></gpx>'),
    });

    await on(page).modal.upload.do.clickBackdrop();
    await expect(on(page).modal.upload()).toBeVisible();

    await on(page).modal.upload.do.close();
    await on(page).main.do.openUpload();
    await expect(on(page).modal.upload.locators.name).toHaveValue('Morning ride');
    await expect(on(page).modal.upload.locators.dropzoneFilename).toHaveText('ride.gpx');
    await expect(on(page).modal.upload.locators.buttons.submit).toBeEnabled();
  },
);
