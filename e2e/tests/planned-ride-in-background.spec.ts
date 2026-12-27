import type { Page } from '@playwright/test';
import { expect, json, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { FAILED } from '../fixtures/api-responses';
import { VIA, gate, messagesIn, type On } from '../fixtures/planner-journeys';
import { RECORDING, acceptRide } from '../fixtures/ride-upload';

// An upload takes a while, and nothing keeps the rider waiting beside it.

const english = messagesIn('en');

const ALB = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });
const LAKE = mockPlan({
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Around the lake',
  updatedAt: '2026-07-01T00:00:00.000Z',
});
const RIDE = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Evening ride' });
const OTHER_RECORDING = { ...RECORDING, name: 'lake.gpx' };

async function openAlb(page: Page, on: On) {
  await page.goto('/');
  await on(page).plans.do.open(ALB.name);
}

staticTest.use({ mockAccount: { tours: [], plans: [ALB, LAKE] } });

staticTest.describe('an upload that finishes while the dialog shows another ride', () => {
  for (const { kind, files } of [
    { kind: 'one file', files: [RECORDING] },
    { kind: 'a batch', files: [RECORDING, OTHER_RECORDING] },
  ]) {
    staticTest(`leaves that ride and its plan alone: ${kind}`, async ({ on, page, planApi }) => {
      const stored = gate();
      const uploads = await acceptRide(page, { ride: RIDE, before: stored.opened });
      const { upload } = on(page).modal;
      await page.goto('/');
      await on(page).main.do.openUpload();
      await upload.do.pickFiles(files);
      await upload.do.submit();
      await expect.poll(() => uploads.length).toBe(1);
      await upload.do.close();

      await on(page).plans.do.open(ALB.name);
      await on(page).planner.do.uploadRide();
      await upload.do.pickFile({ ...RECORDING, name: 'alb.gpx' });
      stored.open();

      await expect(on(page).main.locators.toasts).toHaveCount(1);
      await expect(on(page).list.row(RIDE.name)()).toHaveCount(1);
      expect(uploads).toHaveLength(files.length);
      await expect(upload()).toBeVisible();
      await expect(upload.locators.batchRows).toContainText('alb.gpx');
      await expect(upload.locators.name).toHaveValue(ALB.name);
      await expect(upload.locators.buttons.submit).toBeEnabled();
      expect(planApi.stored()).toEqual([ALB, LAKE]);
    });
  }

  staticTest('still takes the plan it was started for', async ({ on, page, planApi }) => {
    const stored = gate();
    const uploads = await acceptRide(page, { ride: RIDE, before: stored.opened });
    const { upload } = on(page).modal;
    await openAlb(page, on);
    await on(page).planner.do.uploadRide();
    await upload.do.pickFile(RECORDING);
    await upload.do.submit();
    await expect.poll(() => uploads.length).toBe(1);
    await upload.do.close();

    await on(page).main.do.openUpload();
    stored.open();

    await expect.poll(() => planApi.stored()).toEqual([LAKE]);
    await expect(on(page).planner()).toBeHidden();
    await expect(upload()).toBeVisible();
  });
});

staticTest.describe('a rider who has gone on when the ride is stored', () => {
  const READ = mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal run' });
  staticTest.use({ mockAccount: { tours: [READ], plans: [ALB, LAKE] } });

  async function leaveUpload(page: Page, on: On, stored: Promise<void>) {
    const { upload } = on(page).modal;
    await acceptRide(page, { ride: RIDE, before: stored, tours: [READ] });
    await page.goto('/');
    await expect(on(page).list.row(READ.name)()).toBeVisible();
    await on(page).main.do.openUpload();
    await upload.do.pickFile(RECORDING);
    await upload.do.submit();
    await upload.do.close();
  }

  async function markCardAsRidden(page: Page, on: On, stored: Promise<void>) {
    const { buttons } = on(page).planCard.locators;
    await acceptRide(page, { ride: RIDE, before: stored, tours: [READ] });
    await page.goto('/');
    await on(page).plans.do.pick(ALB.name);
    await expect(buttons.menu).toBeEnabled();
    await buttons.menu.click();
    await buttons.markDone.click();
    await on(page).modal.confirm.do.confirm();
  }

  staticTest('keeps the tour that is read', async ({ on, page }) => {
    const stored = gate();
    await leaveUpload(page, on, stored.opened);
    await on(page).list.row(READ.name).do.click();
    await expect(on(page).detail.locators.name).toHaveText(READ.name);

    stored.open();

    await expect(on(page).main.locators.toasts).toHaveText(english['toast.tourUploaded']);
    await expect(on(page).list.locators.rows).toHaveCount(2);
    await expect(on(page).detail.locators.name).toHaveText(READ.name);
  });

  staticTest('gets the new one while the dialog waits over another', async ({ on, page }) => {
    const stored = gate();
    await acceptRide(page, { ride: RIDE, before: stored.opened, tours: [READ] });
    const { upload } = on(page).modal;
    await page.goto('/');
    await on(page).list.row(READ.name).do.click();
    await on(page).main.do.openUpload();
    await upload.do.pickFile(RECORDING);
    await upload.do.submit();

    stored.open();

    await expect(upload()).toBeHidden();
    await expect(on(page).detail.locators.name).toHaveText(RIDE.name);
  });

  staticTest('keeps the tour opened while the list loads anew', async ({ on, page }) => {
    await acceptRide(page, { ride: RIDE, tours: [READ] });
    const listed = gate();
    let isStored = false;
    await page.route('**/api/v1/tours', async (route) => {
      if (route.request().method() === 'POST') isStored = true;
      else if (isStored) await listed.opened;
      return route.fallback();
    });
    const { upload } = on(page).modal;
    await page.goto('/');
    await expect(on(page).list.row(READ.name)()).toBeVisible();
    await on(page).main.do.openUpload();
    await upload.do.pickFile(RECORDING);
    await upload.do.submit();
    await expect(upload()).toBeHidden();
    await on(page).list.row(READ.name).do.click();

    listed.open();

    await expect(on(page).list.locators.rows).toHaveCount(2);
    await expect(on(page).main.locators.toasts).toHaveCount(0);
    await expect(on(page).detail.locators.name).toHaveText(READ.name);
  });

  for (const { kind, start, said } of [
    { kind: 'an upload', start: leaveUpload, said: 'toast.tourUploaded' },
    { kind: 'a plan marked as ridden', start: markCardAsRidden, said: 'toast.planDone' },
  ]) {
    staticTest(`types on in the search: ${kind}`, async ({ on, page }) => {
      const stored = gate();
      const { search } = on(page).list.locators;
      await start(page, on, stored.opened);
      await on(page).list.do.search('coast');
      await expect(on(page).search.locators.names).toHaveText([READ.name]);

      stored.open();

      await expect(on(page).main.locators.toasts).toHaveText(english[said]);
      await expect(on(page).list.locators.count).toHaveText('2');
      await expect(search).toBeFocused();
      await expect(on(page).detail()).toBeHidden();
    });
  }

  staticTest('keeps a selection of plans', async ({ on, page }) => {
    const stored = gate();
    await markCardAsRidden(page, on, stored.opened);
    await on(page).list.do.enterSelectMode();
    await on(page).plans.row(LAKE.name).click();

    stored.open();

    await expect(on(page).main.locators.toasts).toHaveText(english['toast.planDone']);
    await expect(on(page).list.locators.count).toHaveText('2');
    await expect(on(page).list.locators.selection.count).toHaveText('1 selected');
    await expect(on(page).plans.row(LAKE.name)).toHaveAttribute('aria-checked', 'true');
    await expect(on(page).detail()).toBeHidden();
  });
});

staticTest('a ride that arrives before the answer is there once', async ({ on, page, planApi }) => {
  const stored = gate();
  const uploads = await acceptRide(page, { ride: RIDE, before: stored.opened });
  const { confirm, upload } = on(page).modal;
  await openAlb(page, on);
  await on(page).planner.do.uploadRide();
  await upload.do.pickFile(RECORDING);
  await upload.do.submit();
  await upload.do.close();
  await on(page).planner.do.askToMarkAsRidden();
  await expect(confirm()).toBeVisible();

  stored.open();
  await expect(on(page).list.row(RIDE.name)()).toHaveCount(1);
  await confirm.do.confirm();

  await expect(confirm()).toBeHidden();
  expect(uploads).toHaveLength(1);
  expect(planApi.stored()).toEqual([LAKE]);
});

staticTest('a plan changed while its ride uploads stays as new', async ({ on, page, planApi }) => {
  const stored = gate();
  await acceptRide(page, { ride: RIDE, before: stored.opened });
  const { locators } = on(page).planner;
  await openAlb(page, on);
  await on(page).planner.do.markAsRidden();

  await on(page).planner.do.tapMap(VIA);
  await expect(locators.stops).toHaveCount(3);
  stored.open();

  await expect(on(page).main.locators.toasts).toHaveText(english['toast.planDone']);
  await expect(locators.offered.delete).not.toBeAttached();
  await expect(locators.stops).toHaveCount(3);
  expect(planApi.stored()).toEqual([LAKE]);
  await on(page).planner.do.save();
  await expect(locators.save.status).toHaveText(english['toast.planSaved']);
  expect(planApi.stored()).toHaveLength(2);
});

staticTest.describe('a plan saved again while its ride uploads', () => {
  async function uploadRideInBackground(page: Page, on: On) {
    const { upload } = on(page).modal;
    await openAlb(page, on);
    await on(page).planner.do.uploadRide();
    await upload.do.pickFile(RECORDING);
    await upload.do.submit();
    await upload.do.close();
    await on(page).planner.do.setName('Alb next year');
  }

  staticTest('stays planned', async ({ on, page, planApi }) => {
    const ride = gate();
    await acceptRide(page, { ride: RIDE, before: ride.opened });
    await uploadRideInBackground(page, on);
    await on(page).planner.do.save();
    await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
    await on(page).planner.do.close();

    ride.open();

    await expect(on(page).list.row(RIDE.name)()).toBeVisible();
    await expect(on(page).detail()).toBeHidden();
    await expect(on(page).tabs.locators.done).toHaveAttribute('aria-selected', 'true');
    await expect(on(page).plans.row('Alb next year')).toHaveCount(1);
    expect(planApi.stored().map(({ name }) => name)).toEqual(['Alb next year', LAKE.name]);
  });

  staticTest('stays planned when the save ends last', async ({ on, page, planApi }) => {
    const ride = gate();
    const save = gate();
    await acceptRide(page, { ride: RIDE, before: ride.opened });
    await page.route(`**/api/v1/plans/${ALB.id}`, async (route) => {
      if (route.request().method() === 'PUT') await save.opened;
      return route.fallback();
    });
    await uploadRideInBackground(page, on);
    await on(page).planner.do.save();

    const rideStored = page.waitForResponse(
      (answer) => answer.request().method() === 'POST' && answer.url().endsWith('/tours'),
    );
    ride.open();
    await rideStored;
    save.open();

    await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
    await expect(on(page).list.locators.count).toHaveText('1');
    await expect(on(page).planner.locators.offered.delete).toBeAttached();
    expect(planApi.stored().map(({ name }) => name)).toEqual(['Alb next year', LAKE.name]);
  });
});

staticTest('a renamed plan ridden after closing it leaves no draft', async ({ on, page }) => {
  const stored = gate();
  await acceptRide(page, { ride: RIDE, before: stored.opened });
  const { locators } = on(page).planner;
  await openAlb(page, on);
  await on(page).planner.do.setName('Alb by night');
  await on(page).planner.do.markAsRidden();
  await on(page).planner.do.close();
  await expect(locators.offer).toHaveText(english['planner.resume']);

  stored.open();

  await expect(on(page).main.locators.toasts).toHaveText(english['toast.planDone']);
  await expect(locators.offer).toHaveText(english['planner.open']);
});

staticTest('the ride carries the name the plan has now', async ({ on, page }) => {
  const { upload } = on(page).modal;
  await openAlb(page, on);
  await on(page).planner.do.uploadRide();
  await expect(upload.locators.name).toHaveValue(ALB.name);
  await upload.do.close();
  await on(page).planner.do.setName('Alb by night');

  await on(page).planner.do.uploadRide();
  await expect(upload.locators.name).toHaveValue('Alb by night');

  // A name typed in the dialog is the rider's.
  await upload.do.setName('With Anna');
  await upload.do.close();
  await on(page).planner.do.setName('Alb by day');
  await on(page).planner.do.uploadRide();
  await expect(upload.locators.name).toHaveValue('With Anna');
});

staticTest('a dialog open when the plan becomes a ride keeps its place', async ({ on, page }) => {
  const stored = gate();
  await acceptRide(page, { ride: RIDE, before: stored.opened });
  const { profile } = on(page).modal;
  await openAlb(page, on);
  await on(page).planner.do.markAsRidden();
  await on(page).main.do.openProfile();
  await expect(profile()).toBeVisible();
  const depth = () => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0);
  expect(await depth()).toBe(2);

  stored.open();

  await expect(on(page).planner()).toBeHidden();
  await expect(on(page).list.row(RIDE.name)()).toHaveCount(1);
  await expect(profile()).toBeVisible();
  await expect(on(page).detail()).toBeHidden();
  await expect(profile().locator(':focus')).toHaveCount(1);
  await expect(on(page).tabs.locators.done).toHaveAttribute('aria-selected', 'true');
  // Only the dialog is left for Back to close.
  await expect.poll(depth).toBe(1);
  await page.goBack();
  await expect(profile()).toBeHidden();
  expect(await depth()).toBe(0);
});

staticTest.describe('while the API fails', () => {
  staticTest.use({
    allowedConsoleErrors: { matching: [/status of 500 .*\/api\/v1\/(tours|plans)/] },
  });

  staticTest('a ride not stored after closing is said to, for its plan', async ({ on, page }) => {
    const answers = gate();
    await page.route('**/api/v1/tours', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await answers.opened;
      return json(route, { status: 500, body: FAILED });
    });
    await openAlb(page, on);
    await on(page).planner.do.markAsRidden();
    await on(page).planner.do.close();
    await on(page).planner.do.open();

    answers.open();

    await expect(on(page).main.locators.alerts).toHaveText(
      `${ALB.name}: ${english['errors.unexpected']}`,
    );
    // The plan on screen now is another one.
    await expect(on(page).planner.locators.save.error).toBeHidden();
  });

  staticTest('an upload that failed behind a closed dialog is said to', async ({ on, page }) => {
    const answers = gate();
    await page.route('**/api/v1/tours', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await answers.opened;
      return json(route, { status: 500, body: FAILED });
    });
    const { upload } = on(page).modal;
    await openAlb(page, on);
    await on(page).planner.do.uploadRide();
    await upload.do.pickFile(RECORDING);
    await upload.do.submit();
    await upload.do.close();

    answers.open();

    await expect(on(page).main.locators.alerts).toHaveText(
      `${RECORDING.name}: ${english['errors.unexpected']}`,
    );
  });
});
