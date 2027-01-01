import { expect, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';
import type { PicturePoint } from '../pages/share-dialog';

// What a picture to share shows, read from its pixels: above all, never where the rider lives.

const KM_PER_DEGREE = 111.195;
const HOME: [number, number] = [48, 8];
const NEIGHBOUR: [number, number] = [47.7, 8];
const CORNERS = { north: 48.3, south: 47.7, west: 7.6, east: 8.4 };

/** A point every few hundred metres, as a recorded ride has them. */
const straight = (from: [number, number], to: [number, number]) =>
  Array.from({ length: 101 }, (_, index): [number, number] => [
    from[0] + ((to[0] - from[0]) * index) / 100,
    from[1] + ((to[1] - from[1]) * index) / 100,
  ]);

// From home in the middle to a corner, round all four, and back: they stay where they are on the
// picture whatever is hidden, and home is halfway between them.
const { north, south, west, east } = CORNERS;
const ROUND: [number, number][] = [
  ...straight(HOME, [north, west]),
  ...straight([north, west], [north, east]),
  ...straight([north, east], [south, east]),
  ...straight([south, east], [south, west]),
  ...straight([south, west], HOME),
];

// Half of a line with its edge, 8.5 pixels, and what rounding adds: its round end reaches that far in.
const HALF_LINE_PX = 10;

const PHOTO_URL = 'http://127.0.0.1:10000/devstoreaccount1/tour-images/photo.jpg';
const PHOTO = { ...mockPhoto({ id: 'photo-1' }), url: PHOTO_URL };

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Round the hills',
        distance: 260,
        elevationGain: 2345,
        movingSeconds: 5 * 3600,
        createdAt: '2026-06-12T10:00:00.000Z',
        heatmapData: ROUND,
        images: [PHOTO],
      }),
      // Starts elsewhere, on the way of the first one.
      mockTour({
        id: '22222222-2222-4222-8222-222222222222',
        name: 'From the other flat',
        heatmapData: straight(NEIGHBOUR, [47, 8]),
      }),
      mockTour({
        id: '33333333-3333-4333-8333-333333333333',
        name: 'To the baker',
        heatmapData: straight([50, 8], [50.03, 8]),
      }),
    ],
  },
});

staticTest.beforeEach(async ({ page }) => {
  await page.route(PHOTO_URL, (route) =>
    route.fulfill({
      path: 'fixtures/sample.jpg',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await page.goto('/');
});

staticTest('nothing is drawn around any home', async ({ on, page }) => {
  const { share } = on(page).modal;
  await on(page).list.row('Round the hills').do.click();
  await share.do.openForTour();
  await share.do.choosePhoto(0);
  await share.do.showHome();
  await expect(share.locators.preview).toHaveAccessibleName(/260 km/);

  const { left, right, top, bottom } = await share.picture.lineBox();
  const pixelsPerKm = (bottom - top) / ((north - south) * KM_PER_DEGREE);
  const home: PicturePoint = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const neighbour: PicturePoint = { x: (left + right) / 2, y: bottom - 4 };
  expect(await share.picture.linePixelsAround(home, 3)).toBeGreaterThan(0);
  expect(await share.picture.linePixelsAround(neighbour, 3)).toBeGreaterThan(0);

  await share.locators.hideHome.check();
  for (const kilometres of [10, 5] as const) {
    await share.do.chooseRadius(kilometres);
    // The circle's centre is moved by up to two fifths, so that much round home is always hidden.
    const hidden = Math.floor(0.6 * kilometres * pixelsPerKm) - HALF_LINE_PX;
    expect(hidden).toBeGreaterThan(10);
    // The map's tiles keep lying there, but they say nothing of where home is: only the line does.
    await expect.poll(() => share.picture.linePixelsAround(home, hidden)).toBe(0);
    await expect.poll(() => share.picture.linePixelsAround(neighbour, hidden)).toBe(0);
    // The rest of the picture stays where it was.
    const { x, y } = home;
    expect(
      await share.picture.linePixelsAround({ x, y }, Math.floor(y - top + 20)),
    ).toBeGreaterThan(500);
    expect(Math.abs((await share.picture.lineBox()).left - left)).toBeLessThanOrEqual(1);
  }
});

staticTest('the same part is hidden on every picture', async ({ on, page }) => {
  const { share } = on(page).modal;
  const { preview } = share.locators;
  const pictureOfTour = async () => {
    await on(page).list.row('Round the hills').do.click();
    await share.do.openForTour();
    await expect(preview).toHaveAccessibleName(/Distance/);
    const twoKilometres = (await preview.getAttribute('aria-label')) ?? '';
    await share.do.chooseRadius(10);
    await expect(preview).not.toHaveAccessibleName(twoKilometres);
    return share.picture.content();
  };

  const first = await pictureOfTour();
  await page.goto('/#/');
  await page.reload();
  expect((await pictureOfTour()) === first).toBe(true);
});

staticTest('home hidden, it tells the visible length and nothing more', async ({ on, page }) => {
  const { share } = on(page).modal;
  await on(page).list.row('Round the hills').do.click();
  await share.do.openForTour();

  await expect(share.locators.hideHome).toBeChecked();
  await expect(share.locators.homeRadius).toHaveValue('2');
  await expect(share.locators.hideHomeHint).toBeVisible();
  await expect(share.locators.figures).toHaveCount(2);
  await expect(share.locators.preview).toHaveAccessibleName(
    /^Preview, Round the hills, 12 Jun 2026, Distance (?!260)\d+ km$/,
  );

  await share.do.showHome();
  await expect(share.locators.hideHomeHint).toBeHidden();
  await expect(share.locators.homeRadius).toBeHidden();
  await expect(share.locators.preview).toHaveAccessibleName(
    'Preview, Round the hills, 12 Jun 2026, Distance 260 km, Elevation gain 2,345 m, Moving time 5 hrs 0 mins',
  );

  await share.figure('Elevation gain').uncheck();
  await share.figure('Date').uncheck();
  await expect(share.locators.preview).toHaveAccessibleName(
    'Preview, Round the hills, Distance 260 km, Moving time 5 hrs 0 mins',
  );
});

staticTest('each format has its size, and the photo is on it or not', async ({ on, page }) => {
  const { share } = on(page).modal;
  await on(page).list.row('Round the hills').do.click();
  await share.do.openForTour();
  // Without its tiles, so that what is drawn where the photo would lie is the grid alone.
  await share.do.hideMap();
  await expect(share.format('story')).toBeChecked();
  await expect.poll(() => share.picture.size()).toEqual({ width: 1080, height: 1920 });
  const inPhoto = () => share.picture.drawnAround({ x: 540, y: 60 }, 20);
  expect(await inPhoto()).toBeGreaterThan(1000);

  await share.do.chooseFormat('post');
  await expect.poll(() => share.picture.size()).toEqual({ width: 1080, height: 1350 });
  await share.do.chooseFormat('square');
  await expect.poll(() => share.picture.size()).toEqual({ width: 1080, height: 1080 });
  expect(await inPhoto()).toBeGreaterThan(1000);

  await share.do.choosePhoto(0);
  // The ground keeps its map, where the photo would lie: its grid crosses, a photo would fill it.
  await expect.poll(inPhoto).toBeLessThan(450);
});

staticTest('a ride near home may be hidden as a whole, and that is said', async ({ on, page }) => {
  const { share } = on(page).modal;
  await on(page).list.row('To the baker').do.click();
  await share.do.openForTour();
  await expect(share.locators.photos).toHaveCount(0);

  await share.do.chooseRadius(10);
  await expect(share.locators.error).toHaveText(
    'Nothing is left to show. Choose a smaller distance.',
  );
  await expect(share.locators.buttons.submit).toBeDisabled();
  await expect(share.locators.preview).toHaveAccessibleName('Preview, To the baker, 1 Jul 2026');

  await share.do.chooseRadius(1);
  await expect(share.locators.error).toBeHidden();
  await expect(share.locators.buttons.submit).toBeEnabled();
});

staticTest('a ride of which little is left is named', async ({ on, page }) => {
  // The device's own number, with which 2 km leave an eighth of this ride.
  await page.evaluate(() => localStorage.setItem('bikebuddy-home-shift', '0.9'));
  const { share } = on(page).modal;
  await on(page).list.row('To the baker').do.click();
  await share.do.openForTour();
  await expect(share.locators.status).toHaveText('Most of “To the baker” is hidden.');
});

staticTest('the route lies on the map it was ridden on', async ({ on, page }) => {
  // A tile of one colour, to see where the map was drawn: the app's own tiles are darkened, and
  // the picture keeps its dark ground under them.
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">' +
        '<rect width="100%" height="100%" fill="#7a9e7e"/></svg>',
    }),
  );
  const { share } = on(page).modal;
  await on(page).list.row('Round the hills').do.click();
  await share.do.openForTour();
  await expect(share.locators.error).toBeHidden();

  // The tiles are loaded before the picture is drawn, so the box of the line is there only after a
  // moment; whatever is read of it, it is the picture that is read once the lines are on it.
  await expect.poll(async () => (await share.picture.lineBox()).left).toBeLessThan(1080);
  const { left, top } = await share.picture.lineBox();
  // In the strip the layout keeps free around the line, where only the map is drawn.
  await expect
    .poll(() => share.picture.drawnAround({ x: left + 16, y: top - 16 }, 6))
    .toBeGreaterThan(50);
  // Dark, also in a browser whose canvas has no filter: the tile's own green is 158.
  const [red, green, blue] = await share.picture.colourAt({ x: left + 16, y: top - 16 });
  expect(Math.max(red, green, blue)).toBeLessThan(120);
});

staticTest.describe('beside another tour', () => {
  staticTest.use({
    mockAccount: {
      tours: [
        mockTour({
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Round the hills',
          heatmapData: ROUND,
        }),
        mockTour({
          id: '44444444-4444-4444-8444-444444444444',
          name: 'Not to be seen',
          heatmapData: straight([48.21, 7.66], [48.21, 8.34]),
        }),
      ],
    },
  });

  staticTest('only the chosen one is on the picture', async ({ on, page }) => {
    const { share } = on(page).modal;
    await on(page).list.row('Round the hills').do.click();
    await share.do.openForTour();
    await share.do.hideMap();
    await share.do.showHome();
    await expect.poll(async () => (await share.picture.lineBox()).left).toBeLessThan(1080);

    const { left, right, top, bottom } = await share.picture.lineBox();
    // On the other tour, where neither the grid nor the chosen ride passes.
    const place = {
      x: left + (right - left) * 0.57,
      y: top + ((bottom - top) * (north - 48.21)) / (north - south),
    };
    expect(await share.picture.drawnAround(place, 8)).toBe(0);
  });
});

staticTest.describe('tiles that cannot be read', () => {
  staticTest('that never answer are not waited for', async ({ on, page }) => {
    await page.clock.install();
    await page.goto('/');
    await on(page).list.row('Round the hills').do.click();
    await page.route('https://tile.openstreetmap.org/**', () => {});
    const { share } = on(page).modal;
    await share.do.openForTour();
    await page.clock.runFor(1_000);
    await expect(share.locators.status).toHaveText('Preparing the picture…');

    await page.clock.runFor(10_000);
    await expect(share.locators.error).toHaveText('The map could not be drawn.');
    expect((await share.picture.lineBox()).left).toBeGreaterThan(60);
  });

  staticTest.use({ allowedConsoleErrors: { matching: [/tile\.openstreetmap\.org/] } });

  staticTest('the picture is still made without them, and says so', async ({ on, page }) => {
    await page.route('https://tile.openstreetmap.org/**', (route) =>
      route.fulfill({ status: 404, body: '' }),
    );
    const { share } = on(page).modal;
    await on(page).list.row('Round the hills').do.click();
    await share.do.openForTour();

    await expect(share.locators.error).toHaveText('The map could not be drawn.');
    expect((await share.picture.lineBox()).left).toBeGreaterThan(60);
    const download = page.waitForEvent('download');
    await share.do.submit();
    expect((await download).suggestedFilename()).toBe('Round_the_hills.png');
  });

  staticTest('are not asked for while the map is hidden', async ({ on, page }) => {
    let tileRequests = 0;
    await page.route('https://tile.openstreetmap.org/**', (route) => {
      tileRequests += 1;
      return route.fulfill({ status: 404, body: '' });
    });
    const { share } = on(page).modal;
    await on(page).list.row('Round the hills').do.click();
    await share.do.openForTour();
    // The map shown has asked for its tiles, and says that it could not read them.
    await expect(share.locators.error).toHaveText('The map could not be drawn.');

    tileRequests = 0;
    await share.do.hideMap();
    // The picture is still made, of the drawn ground alone, and no tile is asked for.
    await expect(share.locators.error).toBeHidden();
    expect((await share.picture.lineBox()).left).toBeLessThan(1080);
    expect(tileRequests).toBe(0);
  });
});

staticTest.describe('without the photo', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/photo\.jpg/] } });

  staticTest('it says so, and makes the picture without it', async ({ on, page }) => {
    await page.route(PHOTO_URL, (route) => route.fulfill({ status: 403, body: '' }));
    const { share } = on(page).modal;
    await on(page).list.row('Round the hills').do.click();
    await share.do.openForTour();

    await expect(share.locators.error).toHaveText('This photo could not be loaded.');
    expect((await share.picture.lineBox()).left).toBeGreaterThan(60);
    const download = page.waitForEvent('download');
    await share.do.submit();
    expect((await download).suggestedFilename()).toBe('Round_the_hills.png');
  });
});

staticTest.describe('without the map data', () => {
  staticTest.use({
    allowedConsoleErrors: { matching: [/api\/v1\/map/] },
    viewport: { width: 390, height: 844 },
  });

  staticTest('there is no picture until a home can be hidden', async ({ on, page }) => {
    let isDown = true;
    await page.route('**/api/v1/map', (route) =>
      isDown ? route.fulfill({ status: 500, body: '{}' }) : route.fallback(),
    );
    const { share } = on(page).modal;
    await on(page).list.row('Round the hills').do.click();
    await share.do.openForTour();

    await expect(share.locators.error).toContainText("your home can't be hidden");
    expect(await share.picture.lineBox()).toMatchObject({ left: Infinity });
    await expect(share.locators.buttons.submit).toHaveText('Try again');

    isDown = false;
    await share.do.submit();
    await expect(share.locators.buttons.submit).toHaveText('Save');
    await expect(share.locators.error).toBeHidden();
    expect((await share.picture.lineBox()).left).toBeLessThan(1080);
  });
});
