import { expect, mockTour, staticTest } from '../fixtures/api-mocks';

// The highlight marks what made a tour match, and a description matches only on a substring (#774).

const DESCRIPTION =
  'Along the river to the old brewery, coffee stop at the bridge, back on gravel.';

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Starnberger See Umrundung' }),
      mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Kesselberg & Walchensee' }),
      mockTour({
        id: '33333333-3333-4333-8333-333333333333',
        name: 'Isar Radweg',
        description: DESCRIPTION,
      }),
    ],
  },
});

staticTest.beforeEach(async ({ page }) => {
  await page.goto('/');
});

staticTest(
  'marks the contiguous hit, not an earlier scatter of its letters',
  async ({ on, page }) => {
    await on(page).list.do.search('see');

    await expect(on(page).list.row('Starnberger See Umrundung').locators.nameMarks).toHaveText([
      'See',
    ]);
    await expect(on(page).list.row('Kesselberg & Walchensee').locators.nameMarks).toHaveText([
      'see',
    ]);
    await expect(on(page).list.locators.rows).toHaveCount(2);
  },
);

staticTest('a description match shows the hit under the row', async ({ on, page }) => {
  await on(page).list.do.search('coffee');

  const row = on(page).list.row('Isar Radweg');
  await expect(on(page).list.locators.rows).toHaveCount(1);
  await expect(row.locators.excerpt).toContainText('coffee stop');
  await expect(row.locators.excerpt.locator('mark')).toHaveText('coffee');
  await on(page).a11y.check('search with a description match');
});

staticTest('letters scattered across a description match nothing', async ({ on, page }) => {
  // Every letter occurs in order in the description, but never as one run.
  await on(page).list.do.search('rivbrew');

  await expect(on(page).list.locators.rows).toHaveCount(0);
});
