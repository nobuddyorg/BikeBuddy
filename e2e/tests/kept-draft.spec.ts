import type { Page } from '@playwright/test';
import { expect, json, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { DEV_USER } from '../fixtures/api-responses';
import type { PlanApi } from '../fixtures/plan-api';
import { fakeEntra, type FakeEntra } from '../fixtures/fake-entra';
import { acceptRide } from '../fixtures/ride-upload';
import {
  PLAN_URL,
  gate,
  loseAnswersToChanges,
  loseAnswersToNewPlans,
  messagesIn,
  planRouteFromHere,
  sentWishes,
  type On,
} from '../fixtures/planner-journeys';

// An unsaved plan outlives the page: a reload, a tab the phone dropped, and a session that ends
// mid-planning, as signing in again leaves the page for Entra and loads it anew.

const english = messagesIn('en');
const TOKEN_URL = '**/oauth2/v2.0/token*';

const ALB = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });

staticTest.use({
  allowedConsoleErrors: { matching: [/status of 401/, /status of 400 .*oauth2\/v2\.0\/token/] },
  mockAccount: { tours: [], plans: [ALB] },
});

let entra: FakeEntra;

staticTest.beforeEach(async ({ on, page }) => {
  entra = await fakeEntra(page);
  await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
  await page.goto('/');
  await on(page).main.locators.buttons.login.click();
  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).plans.row(ALB.name)).toHaveCount(1);
});

/** Refuses one save, as the API does once the session is over. */
async function saveAfterSessionEnded(page: Page, on: On) {
  const refused = '**/api/v1/plans{,/*}';
  await page.route(refused, (route) =>
    json(route, { status: 401, body: { error: 'errors.unauthorized' } }),
  );
  await on(page).planner.do.save();
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  await page.unroute(refused);
}

async function deleteFromList(page: Page, on: On, name: string) {
  await on(page).tabs.do.showPlanned();
  await on(page).list.do.enterSelectMode();
  await on(page).plans.row(name).click();
  await on(page).list.do.deleteSelected();
  await expect(on(page).plans.row(name)).toHaveCount(0);
}

const keptPlan = (page: Page) => page.evaluate(() => sessionStorage.getItem('bb-unsaved-plan'));

/** The page may still be on its way back from the tenant, where nothing can be asked of it. */
const expectNoKeptPlan = async (page: Page) =>
  expect(async () => expect(await keptPlan(page)).toBeNull()).toPass();

staticTest('an unsaved new plan is back after signing in', async ({ on, page, planApi }) => {
  const { locators } = on(page).planner;
  await planRouteFromHere(page, on);
  await saveAfterSessionEnded(page, on);
  await on(page).planner.do.setName('Named while signed out');

  await on(page).main.locators.buttons.login.click();

  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).planner()).toBeVisible();
  await expect(locators.stops).toHaveCount(2);
  await expect(locators.result.distance).toBeVisible();
  await expect(locators.save.name).toHaveValue('Named while signed out');
  await on(page).planner.do.save();
  await expect(locators.save.status).toHaveText(english['toast.planSaved']);
  expect(planApi.stored()).toHaveLength(2);

  // Saved now, so a reload brings nothing back.
  await page.reload();
  await expect(on(page).plans.row('Named while signed out')).toHaveCount(1);
  await expect(on(page).planner()).toBeHidden();
});

staticTest.describe('a reload while signed in', () => {
  staticTest('brings an unsaved plan back as it was', async ({ on, page, planApi }) => {
    const { locators } = on(page).planner;
    await planRouteFromHere(page, on);
    await on(page).planner.do.limitMotorway(5);
    await on(page).planner.do.setName('Eifel');
    await expect(locators.result.root).toBeVisible();
    const wishes = sentWishes(page);

    await page.reload();

    await expect(locators.stops).toHaveCount(2);
    await expect(locators.save.name).toHaveValue('Eifel');
    await expect(locators.motorwayLimit).toHaveValue('5');
    await expect(locators.result.distance).toBeVisible();
    expect(await keptPlan(page)).toBeNull();
    await on(page).planner.do.save();
    await expect(locators.save.status).toHaveText(english['toast.planSaved']);
    expect(planApi.stored().map(({ name }) => name)).toEqual([ALB.name, 'Eifel']);
    // The route came back with the stops.
    expect(wishes).toEqual([]);
  });

  staticTest('leaves a closed plan closed', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await planRouteFromHere(page, on);
    await on(page).planner.do.close();

    await page.reload();

    await expect(locators.offer).toHaveText(english['planner.resume']);
    await expect(on(page).planner()).toBeHidden();
    await on(page).planner.do.open();
    await expect(locators.stops).toHaveCount(2);
  });

  staticTest('keeps no plan that is stored as it is', async ({ on, page }) => {
    await on(page).plans.do.open(ALB.name);

    await page.reload();

    await expect(on(page).plans.row(ALB.name)).toHaveCount(1);
    await expect(on(page).planner()).toBeHidden();
    await expect(on(page).planner.locators.offer).toHaveText(english['planner.open']);
  });

  staticTest('shows the plan to no other rider', async ({ on, page }) => {
    await planRouteFromHere(page, on);
    await on(page).main.do.forgetLocalSettings();
    await page.reload();
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    expect(await keptPlan(page)).not.toBeNull();
    entra.userId = '44444444-4444-4444-8444-444444444444';

    await on(page).main.locators.buttons.login.click();

    await expect(on(page).plans.row(ALB.name)).toHaveCount(1);
    await expect(on(page).planner()).toBeHidden();
    await expect(on(page).planner.locators.offer).toHaveText(english['planner.open']);
    expect(await keptPlan(page)).toBeNull();
  });
});

staticTest('a hidden page keeps its plan, as a phone may drop it', async ({ on, page }) => {
  await planRouteFromHere(page, on);

  await on(page).main.do.hidePage();
  expect(await keptPlan(page)).not.toBeNull();

  await on(page).main.do.showPage();
  expect(await keptPlan(page)).toBeNull();
});

staticTest('a plan saved behind a hidden page is no longer kept', async ({ on, page, planApi }) => {
  const answer = gate();
  await planRouteFromHere(page, on);
  await page.route('**/api/v1/plans', async (route) => {
    await answer.opened;
    return route.fallback();
  });
  await on(page).planner.do.save();
  await on(page).main.do.hidePage();
  expect(await keptPlan(page)).not.toBeNull();

  answer.open();

  await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
  expect(planApi.stored()).toHaveLength(2);
  expect(await keptPlan(page)).toBeNull();
});

staticTest('a plan ridden behind a hidden page is no longer kept', async ({ on, page }) => {
  const stored = gate();
  const ride = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alb by night' });
  await acceptRide(page, { ride, before: stored.opened });
  await on(page).plans.do.open(ALB.name);
  await on(page).planner.do.setName(ride.name);
  await on(page).planner.do.markAsRidden();
  await on(page).main.do.hidePage();
  expect(await keptPlan(page)).not.toBeNull();

  stored.open();

  await expect(on(page).planner()).toBeHidden();
  expect(await keptPlan(page)).toBeNull();
});

staticTest('a plan back behind a hidden page is kept again', async ({ on, page }) => {
  await planRouteFromHere(page, on);
  await page.addInitScript(() =>
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }),
  );

  await page.reload();

  await expect(on(page).planner.locators.stops).toHaveCount(2);
  expect(await keptPlan(page)).not.toBeNull();
  await on(page).main.do.showPage();
  expect(await keptPlan(page)).toBeNull();
});

staticTest('a plan goes with its account, even behind a hidden page', async ({ on, page }) => {
  const answer = gate();
  await page.route('**/api/v1/account', async (route) => {
    await answer.opened;
    return route.fulfill({ status: 204 });
  });
  await planRouteFromHere(page, on);
  await on(page).main.do.openProfile();
  await on(page).modal.profile.do.deleteAccount();
  await on(page).main.do.hidePage();
  expect(await keptPlan(page)).not.toBeNull();

  answer.open();

  await expect(on(page).main.locators.buttons.login).toBeVisible();
  await expect.poll(() => keptPlan(page)).toBeNull();
});

staticTest(
  'a name still being looked up when the account goes leaves no trace',
  async ({ on, page }) => {
    const nameAnswer = gate();
    const deletion = gate();
    const token = gate();
    let isTokenHeld = false;
    await page.route(
      '**/api/v1/places/lookup',
      async (route) => {
        await nameAnswer.opened;
        return route.fallback();
      },
      { times: 1 },
    );
    await page.route('**/api/v1/account', async (route) => {
      await deletion.opened;
      return route.fulfill({ status: 204 });
    });
    const lookup = page.waitForRequest('**/api/v1/places/lookup');
    await planRouteFromHere(page, on);
    await lookup;
    await on(page).main.do.openProfile();
    const deletionSent = page.waitForRequest('**/api/v1/account');
    await on(page).modal.profile.do.deleteAccount();
    await deletionSent;
    await page.route(TOKEN_URL, async (route) => {
      isTokenHeld = true;
      await token.opened;
      return route.fallback();
    });

    // The name of the next stop is asked for once the first has come.
    nameAnswer.open();
    await expect.poll(() => isTokenHeld).toBe(true);
    deletion.open();
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    const answered = page.waitForResponse(TOKEN_URL);
    token.open();
    await answered;

    await expect.poll(() => keptPlan(page)).toBeNull();
    await expect(on(page).main.locators.alerts).toHaveCount(0);
  },
);

staticTest.describe('with an answer that got lost before', () => {
  staticTest.use({
    allowedConsoleErrors: {
      matching: [/status of (401|409)/, /ERR_FAILED/, /Failed to fetch/],
    },
  });

  async function saveUnanswered(page: Page, on: On, planApi: PlanApi) {
    await planRouteFromHere(page, on);
    await on(page).planner.do.setName('Harz');
    const answerAgain = await loseAnswersToNewPlans(page, planApi);
    await on(page).planner.do.save();
    await expect(on(page).planner.locators.save.error).toHaveText(english['errors.network']);
    await answerAgain();
    await saveAfterSessionEnded(page, on);
    await on(page).main.locators.buttons.login.click();
    await expect(on(page).planner.locators.save.name).toHaveValue('Harz');
  }

  staticTest('a new plan is still stored once', async ({ on, page, planApi }) => {
    await saveUnanswered(page, on, planApi);

    await on(page).planner.do.save();

    await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
    expect(planApi.stored().map(({ name }) => name)).toEqual([ALB.name, 'Harz']);
  });

  staticTest('a change is no change of another device', async ({ on, page, planApi }) => {
    const { locators } = on(page).planner;
    await on(page).plans.do.open(ALB.name);
    await on(page).planner.do.setName('Alb by night');
    const answerAgain = await loseAnswersToChanges(page, planApi);
    await on(page).planner.do.save();
    await expect(locators.save.error).toHaveText(english['errors.network']);
    await answerAgain();
    await on(page).planner.do.setName('Alb by day');
    await saveAfterSessionEnded(page, on);
    await on(page).main.locators.buttons.login.click();
    await expect(locators.save.name).toHaveValue('Alb by day');

    await on(page).planner.do.save();

    await expect(locators.save.status).toHaveText(english['toast.planSaved']);
    expect(planApi.stored().map(({ id, name }) => [id, name])).toEqual([[ALB.id, 'Alb by day']]);
  });

  staticTest(
    'a plan deleted while it is saved again stays a draft',
    async ({ on, page, planApi }) => {
      const answer = gate();
      await saveUnanswered(page, on, planApi);
      await page.route('**/api/v1/plans/*', async (route) => {
        await answer.opened;
        return route.fallback();
      });
      const stored = page.waitForResponse(
        (response) => response.request().method() === 'PUT' && response.ok(),
      );
      await on(page).planner.do.save();
      await on(page).planner.do.close();
      await deleteFromList(page, on, 'Harz');

      answer.open();
      await stored;

      await expect.poll(() => planApi.stored(), { timeout: 15_000 }).toHaveLength(1);
      await expect(on(page).plans.row('Harz')).toHaveCount(0);
      await on(page).planner.do.open();
      await expect(on(page).planner.locators.save.name).toHaveValue('Harz');
      await on(page).planner.do.save();
      await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
      expect(planApi.stored().map(({ name }) => name)).toEqual([ALB.name, 'Harz']);
    },
  );

  staticTest('a plan outlives the deletion of what was stored', async ({ on, page, planApi }) => {
    await saveUnanswered(page, on, planApi);
    const first = planApi.stored()[1].id;
    await on(page).planner.do.close();
    await deleteFromList(page, on, 'Harz');
    await on(page).planner.do.open();

    await on(page).planner.do.save();

    await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
    // The deletion waits for Undo to pass.
    await expect
      .poll(() => planApi.stored().map(({ id }) => id), { timeout: 15_000 })
      .not.toContain(first);
    expect(planApi.stored().map(({ name }) => name)).toEqual([ALB.name, 'Harz']);
  });
});

staticTest('changes to a saved plan are back as changes to it', async ({ on, page, planApi }) => {
  await on(page).plans.do.open(ALB.name);
  await on(page).planner.do.setName('Alb by night');
  await saveAfterSessionEnded(page, on);

  await on(page).main.locators.buttons.login.click();

  await expect(on(page).planner.locators.save.name).toHaveValue('Alb by night');
  await expect(on(page).planner.locators.offered.delete).toBeAttached();
  await on(page).planner.do.save();
  await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
  expect(planApi.stored().map(({ id, name }) => [id, name])).toEqual([[ALB.id, 'Alb by night']]);
});

staticTest('a plan is not shown to the next rider at this browser', async ({ on, page }) => {
  await planRouteFromHere(page, on);
  await saveAfterSessionEnded(page, on);
  entra.userId = '44444444-4444-4444-8444-444444444444';
  const someoneElse = { ...DEV_USER, id: 'another-rider', name: 'Someone Else' };
  await page.route('**/api/v1/me', (route) => json(route, { body: someoneElse }));

  await on(page).main.locators.buttons.login.click();

  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).planner()).toBeHidden();
  await expect(on(page).planner.locators.offer).toHaveText(english['planner.open']);
  await expect.poll(() => keptPlan(page)).toBeNull();
});

staticTest('a plan dropped while signed out stays dropped', async ({ on, page }) => {
  await planRouteFromHere(page, on);
  await saveAfterSessionEnded(page, on);
  await on(page).planner.do.startNewPlan();
  await on(page).modal.confirm.do.confirm();
  await expect(on(page).planner.locators.stops).toHaveCount(0);

  await on(page).main.locators.buttons.login.click();

  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).plans.row(ALB.name)).toHaveCount(1);
  await expect(on(page).planner()).toBeHidden();
});

staticTest('a plan dropped before a reload stays dropped', async ({ on, page }) => {
  await planRouteFromHere(page, on);
  await saveAfterSessionEnded(page, on);
  await on(page).planner.do.startNewPlan();
  await on(page).modal.confirm.do.confirm();
  await expect(on(page).planner.locators.stops).toHaveCount(0);

  await page.reload();

  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).plans.row(ALB.name)).toHaveCount(1);
  await expect(on(page).planner()).toBeHidden();
  expect(await keptPlan(page)).toBeNull();
});

staticTest(
  'a plan is back before the profile is, and gone after signing out',
  async ({ on, page }) => {
    const profile = gate();
    await planRouteFromHere(page, on);
    await saveAfterSessionEnded(page, on);
    await page.route('**/api/v1/me', async (route) => {
      await profile.opened;
      return route.fallback();
    });

    await on(page).main.locators.buttons.login.click();
    await expect(on(page).planner.locators.stops).toHaveCount(2);
    const answered = page.waitForResponse('**/api/v1/me');
    profile.open();
    await (await answered).finished();
    await on(page).main.do.logout();
    await on(page).modal.confirm.do.confirm();

    await expect.poll(() => entra.logoutVisits).toBe(1);
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await expect(on(page).planner()).toBeHidden();
    await expectNoKeptPlan(page);
  },
);

staticTest(
  'a session that ends behind the question of the sign-out stays ended',
  async ({ on, page }) => {
    const answer = gate();
    await planRouteFromHere(page, on);
    await page.route(PLAN_URL, async (route) => {
      await answer.opened;
      return json(route, { status: 401, body: { error: 'errors.unauthorized' } });
    });
    const asked = page.waitForRequest(PLAN_URL);
    await on(page).planner.do.makeRoundTrip();
    await asked;
    await on(page).main.do.logout();
    await expect(on(page).modal.confirm()).toBeVisible();
    entra.refreshTokens = 'expired';
    entra.session = 'hidden-from-iframes';

    answer.open();
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await expect(on(page).modal.confirm()).toBeHidden();
    // The rider has not agreed to drop it.
    await expect(on(page).planner.locators.stops).toHaveCount(2);
    await page.unroute(PLAN_URL);
    await page.reload();

    await expect(on(page).main.locators.alerts).toContainText(english['errors.unauthorized']);
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await expect(on(page).main.locators.userMenu).toBeHidden();
  },
);

staticTest('a plan stored while its session ended is there once', async ({ on, page, planApi }) => {
  const answer = gate();
  await planRouteFromHere(page, on);
  await on(page).planner.do.setName('Trip');
  await page.route('**/api/v1/plans', async (route) => {
    if (route.request().method() === 'POST') await answer.opened;
    return route.fallback();
  });
  await on(page).planner.do.save();
  let sessionEnded = true;
  await page.route('**/api/v1/routes/plan', (route) =>
    sessionEnded
      ? json(route, { status: 401, body: { error: 'errors.unauthorized' } })
      : route.fallback(),
  );
  await on(page).planner.do.makeRoundTrip();
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  sessionEnded = false;
  answer.open();
  await expect.poll(() => planApi.stored().map(({ name }) => name)).toEqual([ALB.name, 'Trip']);
  await expect(on(page).planner.locators.offered.delete).toBeAttached();

  await on(page).main.locators.buttons.login.click();

  // Back as a change to the stored plan, no longer as a new one.
  await expect(on(page).planner.locators.offered.delete).toBeAttached();
  await on(page).planner.do.save();
  await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
  expect(planApi.stored().map(({ name }) => name)).toEqual([ALB.name, 'Trip']);
});

staticTest.describe('with a tour open before', () => {
  const ALPINE = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop' });
  staticTest.use({ mockAccount: { tours: [ALPINE], plans: [ALB] } });

  staticTest('a plan begun while the sign-out waits goes too', async ({ on, page }) => {
    const answer = gate();
    await page.route(`**/api/v1/tours/${ALPINE.id}`, async (route) => {
      if (route.request().method() === 'DELETE') await answer.opened;
      return route.fallback();
    });
    await on(page).list.row(ALPINE.name).do.click();
    await on(page).detail.do.deleteTour();
    await on(page).main.do.logout();
    await expect(on(page).modal.profile.locators.buttons.logout).toBeDisabled();
    await page.keyboard.press('Escape');
    await planRouteFromHere(page, on);

    answer.open();

    await expect.poll(() => entra.logoutVisits).toBe(1);
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await expectNoKeptPlan(page);
  });

  for (const { device, viewport } of [
    { device: 'desktop', viewport: { width: 1280, height: 720 } },
    { device: 'phone', viewport: { width: 390, height: 844 } },
  ]) {
    staticTest(`a plan is back with its map on a ${device}`, async ({ on, page }) => {
      await page.setViewportSize(viewport);
      await on(page).list.row(ALPINE.name).do.click();
      await expect(page).toHaveURL(/#\/tour\//);
      await page.reload();
      await expect(on(page).detail.locators.name).toHaveText(ALPINE.name);
      await on(page).detail.do.close();
      await planRouteFromHere(page, on);
      await saveAfterSessionEnded(page, on);

      await on(page).main.locators.buttons.login.click();

      await expect(on(page).main.locators.buttons.login).toBeHidden();
      await expect(on(page).planner.locators.stops).toHaveCount(2);
      await expect(on(page).map()).toBeVisible();
    });
  }
});

staticTest('a plan outlives the change to the language of its rider', async ({ on, page }) => {
  await planRouteFromHere(page, on);
  await saveAfterSessionEnded(page, on);
  await page.route('**/api/v1/me', (route) =>
    json(route, { body: { ...DEV_USER, language: 'de' } }),
  );

  await on(page).main.locators.buttons.login.click();

  await expect(on(page).planner.locators.buttons.save).toHaveText(messagesIn('de')['planner.save']);
  await expect(on(page).planner.locators.stops).toHaveCount(2);
});

staticTest.describe('while the profile does not load', () => {
  staticTest.use({
    allowedConsoleErrors: { matching: [/status of (401|503)/, /\/api\/v1\/me answered 503/] },
  });

  staticTest('a plan still finds its rider', async ({ on, page }) => {
    let failing = true;
    await page.route('**/api/v1/me', (route) =>
      failing
        ? json(route, { status: 503, body: { error: 'errors.unavailable' } })
        : route.fallback(),
    );
    await page.reload();
    await expect(on(page).plans.row(ALB.name)).toHaveCount(1);
    await planRouteFromHere(page, on);
    await saveAfterSessionEnded(page, on);
    failing = false;

    await on(page).main.locators.buttons.login.click();

    await expect(on(page).planner.locators.stops).toHaveCount(2);
  });
});
