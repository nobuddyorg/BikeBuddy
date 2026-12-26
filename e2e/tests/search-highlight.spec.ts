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
      mockTour({ id: '44444444-4444-4444-8444-444444444444', name: 'Rhön Hochstraße' }),
      mockTour({ id: '55555555-5555-4555-8555-555555555555', name: '2026-05-03_track_0931' }),
    ],
  },
});

staticTest.beforeEach(async ({ page }) => {
  await page.goto('/');
});

staticTest(
  'marks the contiguous hit, not an earlier scatter of its letters',
  async ({ on, page }) => {
    const { search } = on(page);
    await search.locators.field.fill('see');

    await expect(search.locators.names).toHaveText([
      'Starnberger See Umrundung',
      'Kesselberg & Walchensee',
    ]);
    const [lake, pass] = await search.locators.hits.all();
    await expect(search.marksIn(lake).name).toHaveText(['See']);
    await expect(search.marksIn(pass).name).toHaveText(['see']);
  },
);

staticTest('a description match shows the hit under the name', async ({ on, page }) => {
  const { a11y, search } = on(page);
  await search.locators.field.fill('coffee');

  await expect(search.locators.names).toHaveText(['Isar Radweg']);
  await expect(search.locators.excerpts).toContainText('coffee stop');
  await expect(search.marksIn(search.locators.hits).excerpt).toHaveText('coffee');
  await a11y.check('search with a description match');
});

staticTest('letters scattered across a description match nothing', async ({ on, page }) => {
  // Every letter occurs in order in the description, but never as one run.
  const { hits, nothing } = on(page).search.locators;
  await on(page).search.locators.field.fill('rivbrew');

  await expect(nothing).toContainText('rivbrew');
  await expect(hits).toHaveCount(0);
});

for (const { query, name, marks } of [
  { query: 'rhon', name: 'Rhön Hochstraße', marks: ['Rhön'] },
  { query: 'track 0931', name: '2026-05-03_track_0931', marks: ['track_0931'] },
  { query: 'umrundung see', name: 'Starnberger See Umrundung', marks: ['See', 'Umrundung'] },
]) {
  staticTest(`"${query}" finds and marks "${name}"`, async ({ on, page }) => {
    const { search } = on(page);
    await search.locators.field.fill(query);

    await expect(search.locators.names).toHaveText([name]);
    await expect(search.marksIn(search.locators.hits).name).toHaveText(marks);
  });
}

staticTest('marks a word in the name and one in the description', async ({ on, page }) => {
  const { search } = on(page);
  await search.locators.field.fill('coffee isar');

  const marks = search.marksIn(search.hit('Isar Radweg'));
  await expect(marks.name).toHaveText(['Isar']);
  await expect(marks.excerpt).toHaveText('coffee');
});
