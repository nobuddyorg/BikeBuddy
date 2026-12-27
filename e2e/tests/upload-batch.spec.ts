import type { Page } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import type { MockTour } from '../fixtures/api-responses';
import { gate, messagesIn } from '../fixtures/planner-journeys';

// Several GPX files at once: one tour each, named from its file, each with its own outcome (#782).

const GPX = '<?xml version="1.0"?><gpx></gpx>';
const gpxFile = (name: string) => ({
  name,
  mimeType: 'application/gpx+xml',
  buffer: Buffer.from(GPX),
});
const NOT_GPX = { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a gpx') };

// The POST answers 201 with a tour named by its name field, and the next list load includes it;
// `refuse` names files the API turns down, with the error key it answers.
async function mockUploads(page: Page, tours: MockTour[], refuse: Record<string, string> = {}) {
  const posted: string[] = [];
  await page.route('**/api/v1/tours', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const body = route.request().postData() ?? '';
    const fileName = /filename="([^"]+)"/.exec(body)?.[1] ?? '';
    // The tour is named by the form's name field, as the API does; without one it would not be.
    const name = /name="name"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? 'unnamed';
    posted.push(fileName);
    if (fileName in refuse) {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: refuse[fileName] }),
      });
    }
    const tour = mockTour({
      id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(tours.length).padStart(12, '0')}`,
      name,
      heatmapData: [
        [48.02, 11.02],
        [48.08, 11.08],
      ],
    });
    tours.push(tour);
    return route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify(tour),
    });
  });
  return posted;
}

staticTest(
  'three files, one not a GPX: two tours, each row with its own outcome',
  async ({ on, page, mockAccount }) => {
    await page.goto('/');
    const posted = await mockUploads(page, mockAccount.tours);
    await on(page).main.do.openUpload();

    await on(page).modal.upload.do.pickFiles([gpxFile('Alps.gpx'), NOT_GPX, gpxFile('Lake.gpx')]);

    const rows = on(page).modal.upload.locators.batchRows;
    await expect(rows).toHaveCount(3);
    await expect(on(page).modal.upload.locators.name).toBeHidden();
    await expect(rows.nth(1)).toContainText('.gpx');
    await on(page).a11y.check('upload batch');

    await on(page).modal.upload.do.submit();

    await expect(rows.nth(0)).toContainText('Uploaded');
    await expect(rows.nth(2)).toContainText('Uploaded');
    await expect(on(page).main.locators.toasts.last()).toHaveText(
      '2 tours uploaded, 1 not uploaded.',
    );
    expect(posted).toEqual(['Alps.gpx', 'Lake.gpx']);
    await expect(on(page).list.row('Alps').locators.content).toBeVisible();
    await expect(on(page).list.row('Lake').locators.content).toBeVisible();
    // A batch opens no tour.
    await expect(on(page).detail()).toBeHidden();
  },
);

staticTest.describe('at the tour limit', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 403/] } });

  staticTest(
    'the batch stops and says which files were not uploaded',
    async ({ on, page, mockAccount }) => {
      await page.goto('/');
      const posted = await mockUploads(page, mockAccount.tours, { 'B.gpx': 'errors.tourLimit' });
      await on(page).main.do.openUpload();

      await on(page).modal.upload.do.pickFiles([
        gpxFile('A.gpx'),
        gpxFile('B.gpx'),
        gpxFile('C.gpx'),
      ]);
      await on(page).modal.upload.do.submit();

      const rows = on(page).modal.upload.locators.batchRows;
      await expect(rows.nth(1)).toContainText('maximum number of tours');
      await expect(rows.nth(2)).toContainText('Not uploaded');
      await expect(on(page).modal.upload.locators.error).toContainText('1 file was not uploaded');
      expect(posted).toEqual(['A.gpx', 'B.gpx']);
      await expect(on(page).list.row('A').locators.content).toBeVisible();
    },
  );
});

staticTest('a file can be taken out before the upload', async ({ on, page }) => {
  const { batchRows, dropzone, name, removeFile } = on(page).modal.upload.locators;
  await page.goto('/');
  await on(page).main.do.openUpload();
  await on(page).modal.upload.do.pickFiles([gpxFile('Alps.gpx'), gpxFile('Lake.gpx')]);
  await expect(batchRows).toHaveCount(2);

  await expect(removeFile.first()).toHaveAccessibleName('Remove Alps.gpx');
  await removeFile.first().click();
  await expect(batchRows).toContainText(['Lake.gpx']);
  await expect(name).toHaveValue('Lake');
  await removeFile.click();

  await expect(batchRows).toBeHidden();
  await expect(dropzone).toBeVisible();
  await expect(name).toHaveValue('');
});

staticTest(
  'a file on its way cannot be taken out, the next one can',
  async ({ on, page, mockAccount }) => {
    const answer = gate();
    const { batchRows, buttons, progress, removeFile } = on(page).modal.upload.locators;
    await page.goto('/');
    await mockUploads(page, mockAccount.tours);
    await page.route('**/api/v1/tours', async (route) => {
      if (route.request().method() === 'POST') await answer.opened;
      return route.fallback();
    });
    await on(page).main.do.openUpload();
    await on(page).modal.upload.do.pickFile(gpxFile('Alps.gpx'));
    await expect(removeFile).toBeVisible();
    await on(page).modal.upload.do.submit();

    await expect(progress).toBeVisible();
    await expect(removeFile).toBeHidden();
    await on(page).main.do.dropGpx('Lake.gpx');
    await expect(batchRows).toHaveText(['Lake.gpx']);
    await expect(removeFile).toBeVisible();
    await expect(progress).toBeHidden();

    answer.open();

    await expect(on(page).list.row('Alps')()).toHaveCount(1);
    await expect(batchRows).toHaveText(['Lake.gpx']);
    await expect(buttons.submit).toBeEnabled();
  },
);

staticTest('a batch that all arrives closes the dialog', async ({ on, page, mockAccount }) => {
  await page.goto('/');
  await mockUploads(page, mockAccount.tours);
  await on(page).main.do.openUpload();

  await on(page).modal.upload.do.pickFiles([gpxFile('One.gpx'), gpxFile('Two.gpx')]);
  await on(page).modal.upload.do.submit();

  await expect(on(page).modal.upload()).toBeHidden();
  await expect(on(page).main.locators.toasts.last()).toHaveText('2 tours uploaded.');
  await expect(on(page).list.row('Two').locators.content).toBeVisible();
});

staticTest.describe('while a tour is open', () => {
  // A new array per use: mockUploads adds the uploads of a test to it.
  const twoTours = () => ({
    tours: ['Alpine Loop', 'Coastal Run'].map((name, index) =>
      mockTour({
        id: `bbbbbbbb-bbbb-4bbb-8bbb-00000000000${index}`,
        name,
        heatmapData: [
          [48 + 5 * index, 11],
          [48.1 + 5 * index, 11.1],
        ],
      }),
    ),
  });
  staticTest.use({ mockAccount: twoTours() });

  const answer = { open: () => {} };

  staticTest.beforeEach(async ({ on, page, mockAccount }) => {
    const { open, opened } = gate();
    answer.open = open;
    await page.goto('/');
    await expect(on(page).list.locators.names).toHaveCount(2);
    await mockUploads(page, mockAccount.tours);
    await page.route('**/api/v1/tours', async (route) => {
      await opened;
      return route.fallback();
    });
    await on(page).main.do.openUpload();
    await on(page).modal.upload.do.pickFiles([gpxFile('One.gpx'), gpxFile('Two.gpx')]);
    await on(page).modal.upload.do.submit();
    await on(page).modal.upload.do.close();
    await on(page).list.row('Alpine Loop').do.click();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
  });

  staticTest('the map stays on it when the batch ends', async ({ on, page }) => {
    const zoom = await on(page).map.do.settle();
    const requests: string[] = [];
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));

    answer.open();

    await expect(on(page).list.locators.names).toHaveCount(4);
    expect(requests).not.toContain('/api/v1/map');
    expect(await on(page).map.do.settle()).toBe(zoom);
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    await on(page).detail.do.close();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '4');
  });

  staticTest.describe('the in-view list', () => {
    staticTest.use({ mockAccount: twoTours() });

    staticTest('shows the new tours beside it', async ({ on, page }) => {
      await on(page).map.do.settle();
      await on(page).list.do.showOnlyToursInView();
      await expect(on(page).list.locators.names).toHaveText(['Alpine Loop']);

      answer.open();

      await expect(on(page).list.locators.names).toHaveCount(3);
      await expect(on(page).list.row('Two').locators.content).toBeVisible();
    });
  });

  staticTest.describe('and the list does not load again', () => {
    staticTest.use({
      mockAccount: twoTours(),
      allowedConsoleErrors: { matching: [/net::ERR_FAILED/] },
    });

    staticTest('the rider is told, and the tours stay', async ({ on, page }) => {
      await page.route('**/api/v1/tours', (route) =>
        route.request().method() === 'GET' ? route.abort() : route.fallback(),
      );

      answer.open();

      await expect(on(page).main.locators.alerts).toHaveText(
        messagesIn('en')['toast.toursLoadError'],
      );
      await expect(on(page).list.locators.names).toHaveCount(2);
      await expect(on(page).detail.locators.name).toHaveText('Alpine Loop');
    });
  });
});
