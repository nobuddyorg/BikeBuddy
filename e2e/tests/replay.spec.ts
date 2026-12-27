import { readFile } from 'node:fs/promises';
import { expect, mockPhoto, staticTest } from '../fixtures/api-mocks';
import { lookBackAccount, RIDDEN_TRIP } from '../fixtures/look-back-journeys';

const PHOTO_URL = 'http://127.0.0.1:10000/devstoreaccount1/tour-images/photo.jpg';
const account = lookBackAccount();
const withPhoto = { ...mockPhoto({ id: 'photo-1' }), url: PHOTO_URL, thumbUrl: PHOTO_URL };
const tours = account.tours.map((tour) => ({ ...tour, images: [withPhoto] }));

staticTest.use({
  viewport: { width: 1280, height: 900 },
  mockAccount: { ...account, tours },
  allowedConsoleErrors: { matching: [/403 .*photo\.jpg/] },
});

staticTest.beforeEach(async ({ page }) => {
  await page.route(PHOTO_URL, (route) =>
    route.fulfill({
      path: 'fixtures/sample.jpg',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
});

staticTest(
  'a replay plays by itself, stands still for a picture and is moved by keys',
  async ({ on, page }) => {
    await page.goto('/');
    const { lookBack, map, trips } = on(page);
    const { buttons, replay } = lookBack.locators;
    await trips.do.open(RIDDEN_TRIP.name);
    await expect(buttons.replay).toBeVisible();
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 60_000);
    await buttons.replay.click();
    await expect(replay.play).toHaveAccessibleName('Pause');
    await page.clock.fastForward(1000);
    await expect(replay.status).toHaveText(/^Day 1 of 4 · .* · 171 km$/);
    await expect(replay.picture).toHaveCount(0);
    await expect(async () => {
      await page.clock.fastForward(1000);
      await expect(replay.picture).toBeVisible({ timeout: 50 });
    }).toPass({ intervals: [10] });

    await replay.play.press('Enter');
    await expect(replay.play).toHaveAccessibleName('Play');
    const pausedAt = await replay.place.inputValue();
    await page.clock.fastForward(2500);
    await page.clock.fastForward(2500);
    await expect(replay.place).toHaveValue(pausedAt);
    await replay.place.press('PageUp');
    await expect(map()).toHaveAttribute('data-replayed', RIDDEN_TRIP.days[1].id);
    // Whoever moves it hears it from the slider alone.
    await expect(replay.place).toHaveAttribute('aria-valuetext', /^0:\d\d · Day 2 of 4/);
    await expect(replay.status).toHaveText(/^Day 1 of 4/);
    await replay.place.press('End');
    await replay.place.press('ArrowLeft');
    await expect(replay.place).toHaveValue('44');
    await replay.play.click();
    // The first jump begins to play, the second is over the end.
    await page.clock.fastForward(1000);
    await page.clock.fastForward(1000);
    await expect(replay.status).toHaveText('That was it: 314 km');
    await expect(replay.play).toHaveAccessibleName('Play');

    // The trip behind it stays open.
    await page.keyboard.press('Escape');
    await expect(replay.root).toBeHidden();
    await expect(buttons.replay).toBeFocused();
    await expect(lookBack()).toBeVisible();
    // Over the plan there is nothing to replay.
    await buttons.replay.click();
    await lookBack.do.showPlan();
    await expect(replay.root).toBeHidden();
  },
);

staticTest(
  'a replay begins with the selected day, and marks the one it is at',
  async ({ on, page }) => {
    await page.goto('/');
    const { lookBack, map, trips } = on(page);
    const { buttons, days, replay } = lookBack.locators;
    await trips.do.open(RIDDEN_TRIP.name);
    await days.nth(1).click();
    await expect(map()).toHaveAttribute('data-selected-line', RIDDEN_TRIP.days[1].id);
    await buttons.replay.click();
    await expect(replay.text).toHaveText(/^Day 2 of 4/);
    await expect(days.nth(1)).toHaveAttribute('aria-pressed', 'true');

    await replay.place.press('Home');
    await expect(replay.text).toHaveText(/^Day 1 of 4/);
    await expect(days.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(days.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await expect(map()).toHaveAttribute('data-selected-line', '');
    await page.keyboard.press('Escape');
    await expect(days.first()).toHaveAttribute('aria-pressed', 'false');
    await expect(days.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(map()).toHaveAttribute('data-selected-line', RIDDEN_TRIP.days[1].id);
  },
);

staticTest(
  'without movement a replay goes from day to day, with the pictures of each',
  async ({ on, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const { a11y, lookBack, trips } = on(page);
    const { buttons, replay } = lookBack.locators;
    await trips.do.open(RIDDEN_TRIP.name);
    await buttons.replay.click();
    await expect(replay.place).toBeFocused();
    await expect(replay.play).toBeHidden();
    await expect(replay.text).toHaveText(/^Day 1 of 4/);
    await expect(replay.pictures).toHaveCount(1);
    await a11y.check('a replay without movement');
    await replay.place.press('ArrowRight');
    await expect(replay.text).toHaveText(/^Day 2 of 4/);
    await expect(replay.place).toHaveAttribute('aria-valuetext', /^Day 2 of 4/);
    await expect(replay.pictures).toHaveCount(1);
  },
);

staticTest(
  'a video is made with home hidden, can be cancelled, and plays',
  async ({ context, on, page }) => {
    // What is written into the pictures can else be read by eye only.
    await page.addInitScript(() => {
      const written = new Set<string>();
      Object.assign(window, { writtenOnCanvas: written });
      const context = CanvasRenderingContext2D.prototype;
      context.fillText = new Proxy<typeof context.fillText>(Reflect.get(context, 'fillText'), {
        apply(fillText, self, place: Parameters<typeof context.fillText>) {
          written.add(place[0]);
          Reflect.apply(fillText, self, place);
        },
      });
    });
    await page.goto('/');
    const { a11y, lookBack, trips } = on(page);
    const { buttons, make, takeAlong } = lookBack.locators;
    await trips.do.open(RIDDEN_TRIP.name);
    await buttons.takeAlong.click();
    await takeAlong.video.click();
    await expect(make.hideHome).toBeChecked();
    await expect(make.hint).toHaveText('Without time and climb.');
    await a11y.check('what a video is made of');
    await make.homeRadius.selectOption({ label: '10 km' });

    // It takes as long as it plays, but for a clock that jumps.
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 60_000);
    await make.submit.click();
    await expect(async () => {
      await page.clock.fastForward(1000);
      await expect(make.progress).toHaveText(/^Making the video: \d+%$/, { timeout: 100 });
    }).toPass({ intervals: [10] });
    await make.cancel.click();
    await expect(make.submit).toBeFocused();

    // The link has run out, and is asked for anew.
    await page.route(PHOTO_URL, (route) => route.fulfill({ status: 403, body: '' }), { times: 1 });
    await make.square.check();
    await make.submit.click();
    await expect(async () => {
      await page.clock.fastForward(5000);
      await expect(make.handOver).toBeVisible({ timeout: 100 });
    }).toPass({ intervals: [10] });
    await expect(make.status).toHaveText('The video is ready.');
    await page.clock.resume();
    await a11y.check('a video that is ready');
    const saving = page.waitForEvent('download');
    await make.handOver.click();
    const file = await saving;
    expect(file.suggestedFilename()).toMatch(/^Vosges_in_June\.(mp4|webm)$/);

    const written = await page.evaluate(() => [
      ...(window as unknown as { writtenOnCanvas: Set<string> }).writtenOnCanvas,
    ]);
    expect(written).toContain('© OpenStreetMap contributors');
    const [firstDay, ...others] = written.filter((text) => text.startsWith('Day 1'));
    expect(others).toEqual([]);
    const [, kilometres] =
      /^Day 1 of 4 · Start – Hotel at the Gate · (\d+) km$/.exec(firstDay) ?? [];
    // The whole line of the ride has 143.
    expect(Number(kilometres)).toBeLessThan(138);
    expect(written.join()).not.toContain('Frankfurt');

    // The page of the app plays no video, so that another one has to.
    const player = await context.newPage();
    const bytes = await readFile(await file.path());
    const type = file.suggestedFilename().split('.').pop();
    const played = await player.evaluate(
      async (source) => {
        const element = document.createElement('video');
        element.muted = true;
        element.src = source;
        await element.play();
        await new Promise((ended) => element.addEventListener('ended', ended));
        const canvas = document.createElement('canvas').getContext('2d')!;
        canvas.drawImage(element, 0, 0, 100, 100);
        const { videoWidth: width, videoHeight: height } = element;
        const [red, , blue] = canvas.getImageData(2, 97, 1, 1).data;
        return { width, height, ground: { red, blue } };
      },
      `data:video/${type};base64,${bytes.toString('base64')}`,
    );
    expect(played).toMatchObject({ width: 1080, height: 1080 });
    // Dark and a little blue, as below a picture to share: neither empty nor the photo.
    expect(played.ground.blue).toBeGreaterThan(played.ground.red + 10);
    expect(played.ground.blue).toBeLessThan(100);
  },
);
