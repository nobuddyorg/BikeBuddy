import type { Page, Route } from '@playwright/test';
import { expect, json, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { FAILED, placesAnswer } from '../fixtures/api-responses';
import type { PlanApi } from '../fixtures/plan-api';
import {
  DESTINATION,
  PLACES_URL,
  START,
  gate,
  failReads,
  loseAnswersToChanges,
  loseAnswersToNewPlans,
  messagesIn,
  planRoute,
  sentLookups,
  type On,
  type Lookup,
} from '../fixtures/planner-journeys';

// The API can take seconds, after a cold start or on a phone's network: the rider has moved on.

const english = messagesIn('en');

const ALB = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });
const TOUR = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Evening ride' });

/** Answers opening ALB only after `before`; resolves once the page has that answer. */
async function openSlowly(page: Page, before: Promise<void>) {
  const url = `**/api/v1/plans/${ALB.id}`;
  await page.route(url, async (route) => {
    await before;
    return route.fallback();
  });
  return page.waitForResponse(url);
}

staticTest.use({ mockAccount: { tours: [TOUR], plans: [ALB] } });

staticTest.describe('a saved plan that arrives late', () => {
  staticTest('never replaces a draft begun meanwhile', async ({ on, page }) => {
    const answer = gate();
    const { locators } = on(page).planner;
    await page.goto('/');
    const arrived = openSlowly(page, answer.opened);
    await on(page).plans.do.pick(ALB.name);
    await on(page).planner.do.open();
    await on(page).planner.do.tapMap(START);
    await on(page).planner.do.tapMap(DESTINATION);
    await expect(locators.result.root).toBeVisible();
    await on(page).planner.do.close();

    answer.open();
    await (await arrived).finished();

    await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
    await expect(on(page).planner()).toBeHidden();
    await expect(locators.buttons.open).toHaveText(english['planner.resume']);
    await on(page).planner.do.open();
    await expect(locators.save.name).toHaveValue('');
    await expect(locators.stops).toHaveCount(2);
  });

  staticTest('stays closed behind a dialog opened meanwhile', async ({ on, page }) => {
    const answer = gate();
    await page.goto('/');
    const arrived = openSlowly(page, answer.opened);
    await on(page).plans.do.pick(ALB.name);
    await on(page).main.do.openHelp();

    answer.open();
    await (await arrived).finished();

    await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
    await expect(on(page).planner()).toBeHidden();
    await expect(on(page).modal.help()).toBeVisible();
  });

  for (const { name, turnAway } of [
    {
      name: 'stays closed when the rider has turned to the done tours',
      turnAway: (page: Page, on: On) => on(page).tabs.do.showDone(),
    },
    {
      name: 'stays closed behind a selection begun meanwhile',
      turnAway: (page: Page, on: On) => on(page).list.do.enterSelectMode(),
    },
  ]) {
    staticTest(name, async ({ on, page }) => {
      const answer = gate();
      await page.goto('/');
      const arrived = openSlowly(page, answer.opened);
      await on(page).plans.do.pick(ALB.name);
      await turnAway(page, on);

      answer.open();
      await (await arrived).finished();

      await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
      await expect(on(page).planner()).toBeHidden();
    });
  }

  staticTest.describe('on a phone', () => {
    staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    staticTest('leaves the tour opened meanwhile its map', async ({ on, page }) => {
      const answer = gate();
      await page.goto('/');
      const arrived = openSlowly(page, answer.opened);
      await on(page).plans.do.pick(ALB.name);
      await on(page).tabs.do.showDone();
      await on(page).list.row(TOUR.name).do.tap();

      answer.open();
      await (await arrived).finished();

      await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
      await expect(on(page).planner()).toBeHidden();
      await expect(on(page).detail.locators.name).toHaveText(TOUR.name);
      await expect(on(page).map()).toBeVisible();
    });
  });
});

staticTest.describe('a save', () => {
  staticTest('outlives an older answer to the list', async ({ on, page, planApi }) => {
    const answer = gate();
    let listRequests = 0;
    await page.route('**/api/v1/plans', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      listRequests += 1;
      const readBefore = planApi.list();
      if (listRequests === 1) await answer.opened;
      return json(route, readBefore);
    });
    await planRoute(page, on);
    await on(page).planner.do.setName('Harz');
    await on(page).planner.do.save();
    await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);

    answer.open();
    await expect.poll(() => listRequests).toBe(2);

    await on(page).planner.do.close();
    await expect(on(page).plans.locators.rows).toContainText(['Harz', ALB.name]);
  });

  staticTest('before the names arrive keeps them for the session', async ({ on, page }) => {
    const answer = gate();
    const lookups = sentLookups(page);
    await page.route(PLACES_URL, async (route) => {
      const { at } = route.request().postDataJSON() as Lookup;
      if (!at) return route.fallback();
      await answer.opened;
      return json(route, { body: placesAnswer([{ name: 'Waldweg', detail: 'Bayern', ...at }]) });
    });
    const { locators } = on(page).planner;
    await planRoute(page, on);
    await on(page).planner.do.setName('Harz');
    await on(page).planner.do.save();
    await expect(locators.save.status).toHaveText(english['toast.planSaved']);
    answer.open();
    await expect(locators.stopPlaces).toHaveText(['Waldweg', 'Waldweg']);
    await on(page).planner.do.close();

    await on(page).plans.do.open('Harz');

    await expect(locators.stopPlaces).toHaveText(['Waldweg', 'Waldweg']);
    expect(lookups).toHaveLength(2);
  });

  staticTest.describe('without an answer', () => {
    staticTest.use({
      allowedConsoleErrors: {
        matching: [/status of (500|409) .*\/api\/v1\/plans/, /ERR_FAILED/, /Failed to fetch/],
      },
    });

    /** Renames ALB, which is stored, though the rider is told that the network failed. */
    async function renameUnanswered(page: Page, on: On, planApi: PlanApi) {
      await page.goto('/');
      await on(page).plans.do.open(ALB.name);
      const answerAgain = await loseAnswersToChanges(page, planApi);
      await on(page).planner.do.setName('Alb by night');
      await on(page).planner.do.save();
      await expect(on(page).planner.locators.save.error).toHaveText(english['errors.network']);
      await answerAgain();
      expect(planApi.stored().map(({ name }) => name)).toEqual(['Alb by night']);
    }

    staticTest('is no change of another device', async ({ on, page, planApi }) => {
      const { locators } = on(page).planner;
      await renameUnanswered(page, on, planApi);

      await on(page).planner.do.save();

      await expect(locators.save.status).toHaveText(english['toast.planSaved']);
      await expect(locators.save.error).toBeHidden();
      await expect(locators.save.savedActions).toBeVisible();
      expect(planApi.stored().map(({ name }) => name)).toEqual(['Alb by night']);
    });

    staticTest('is none after further changes either', async ({ on, page, planApi }) => {
      const { locators } = on(page).planner;
      const url = '**/api/v1/plans/*';
      const hangUp = (route: Route) => route.abort();
      await renameUnanswered(page, on, planApi);
      // This one does not even reach the API.
      await page.route(url, hangUp);
      await on(page).planner.do.setName('Alb by dusk');
      await on(page).planner.do.save();
      await expect(locators.save.error).toHaveText(english['errors.network']);
      await page.unroute(url, hangUp);

      await on(page).planner.do.setName('Alb by day');
      await on(page).planner.do.save();

      await expect(locators.save.status).toHaveText(english['toast.planSaved']);
      await expect(locators.save.error).toBeHidden();
      await expect(locators.save.savedActions).toBeVisible();
      expect(planApi.stored().map(({ id, name }) => [id, name])).toEqual([[ALB.id, 'Alb by day']]);
    });

    staticTest('is none while the stored plan cannot be read', async ({ on, page, planApi }) => {
      const { locators } = on(page).planner;
      await renameUnanswered(page, on, planApi);
      await on(page).planner.do.setName('Alb by day');
      const readAgain = await failReads(page);
      await on(page).planner.do.save();
      await expect(locators.save.error).toHaveText(english['errors.network']);
      await readAgain();

      await on(page).planner.do.save();

      await expect(locators.save.status).toHaveText(english['toast.planSaved']);
      expect(planApi.stored().map(({ name }) => name)).toEqual(['Alb by day']);
    });

    staticTest('hides no change of another device', async ({ on, page, planApi }) => {
      const { locators } = on(page).planner;
      await renameUnanswered(page, on, planApi);
      const [alb] = planApi.stored();
      planApi.change(alb.id, { ...alb, name: 'Alb from the laptop' });
      await on(page).planner.do.setName('Alb by day');

      await on(page).planner.do.save();

      await expect(locators.save.error).toHaveText(english['errors.planChanged']);
      expect(planApi.stored().map(({ name }) => name)).toEqual(['Alb from the laptop']);
    });

    staticTest('of a new plan is not stored twice', async ({ on, page, planApi }) => {
      const { locators } = on(page).planner;
      await saveUnanswered(page, on, planApi);

      await on(page).planner.do.setName('Harz by night');
      await on(page).planner.do.save();

      await expect(locators.save.status).toHaveText(english['toast.planSaved']);
      expect(planApi.stored().map(({ name }) => name)).toEqual([ALB.name, 'Harz by night']);

      // The next one is a plan of its own.
      await on(page).planner.do.startNewPlan();
      await on(page).planner.do.tapMap(START);
      await on(page).planner.do.tapMap(DESTINATION);
      await expect(locators.result.root).toBeVisible();
      await on(page).planner.do.setName('Eifel');
      await on(page).planner.do.save();
      await expect(locators.save.status).toHaveText(english['toast.planSaved']);
      expect(planApi.stored()).toHaveLength(3);
    });

    /** Saves a new plan which is stored, though the rider is told that the network failed. */
    async function saveUnanswered(page: Page, on: On, planApi: PlanApi) {
      const { locators } = on(page).planner;
      const answerAgain = await loseAnswersToNewPlans(page, planApi);
      await planRoute(page, on);
      await on(page).planner.do.setName('Harz');
      await on(page).planner.do.save();
      await expect(locators.save.error).toHaveText(english['errors.network']);
      await answerAgain();
    }

    staticTest(
      'of a new plan, then changed on another device, keeps both',
      async ({ on, page, planApi }) => {
        const { locators } = on(page).planner;
        await saveUnanswered(page, on, planApi);
        const harz = planApi.stored()[1];
        planApi.change(harz.id, { ...harz, name: 'Harz from the laptop' });

        await on(page).planner.do.save();

        await expect(locators.save.error).toHaveText(english['errors.planChanged']);
        expect(planApi.stored()[1].name).toBe('Harz from the laptop');
        await on(page).planner.do.save();
        await expect(locators.save.status).toHaveText(english['toast.planSaved']);
        expect(planApi.stored().map(({ name }) => name)).toEqual([
          ALB.name,
          'Harz from the laptop',
          'Harz',
        ]);
      },
    );

    staticTest(
      'of a new plan is a failure while what it stored cannot be read',
      async ({ on, page, planApi }) => {
        const { locators } = on(page).planner;
        await saveUnanswered(page, on, planApi);
        const url = '**/api/v1/plans/*';
        const fail = (route: Route) => json(route, { status: 500, body: FAILED });
        await page.route(url, fail);

        await on(page).planner.do.save();

        await expect(locators.save.error).toHaveText(english['errors.unexpected']);
        await page.unroute(url, fail);
        await on(page).planner.do.save();
        await expect(locators.save.status).toHaveText(english['toast.planSaved']);
        expect(planApi.stored()).toHaveLength(2);
      },
    );

    staticTest('is said to once the planner is closed', async ({ on, page }) => {
      const answer = gate();
      await page.route('**/api/v1/plans', async (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        await answer.opened;
        return json(route, { status: 500, body: FAILED });
      });
      const { locators } = on(page).planner;
      await planRoute(page, on);
      await on(page).planner.do.setName('Harz');
      await on(page).planner.do.save();
      await on(page).planner.do.close();

      answer.open();

      await expect(on(page).main.locators.alerts).toHaveText(
        `Harz: ${english['errors.unexpected']}`,
      );
      await expect(locators.buttons.open).toHaveText(english['planner.resume']);
    });
  });
});

staticTest.describe('unsaved stops', () => {
  staticTest('are asked about before the app loads anew', async ({ on, page }) => {
    const { confirm, profile } = on(page).modal;
    const { locators } = on(page).planner;
    await page.route('**/api/v1/me', (route) =>
      route.request().method() === 'PATCH' ? json(route, { body: {} }) : route.fallback(),
    );
    await planRoute(page, on);

    await on(page).main.do.reloadByLogo();
    await expect(confirm.locators.message).toHaveText(english['planner.discardMessage']);
    await confirm.do.dismiss();
    await expect(locators.stops).toHaveCount(2);

    await on(page).main.do.openProfile();
    await profile.do.switchLanguage({ search: 'Deu', code: 'de' });
    await expect(confirm.locators.message).toHaveText(english['planner.discardMessage']);
    await confirm.do.dismiss();
    await profile.do.close();
    await expect(locators.stops).toHaveCount(2);
    await expect(locators.title).toHaveText(english['planner.title']);

    await on(page).main.do.reloadByLogo();
    await confirm.do.confirm();
    await expect(on(page).planner()).toBeHidden();
    await expect(locators.buttons.open).toHaveText(english['planner.open']);
  });

  staticTest('all removed take their name with them', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await planRoute(page, on);
    await on(page).planner.do.setName('Alps');
    await on(page).planner.do.makeRoundTrip();
    await on(page).planner.do.removeStop(1);
    await on(page).planner.do.removeStop(0);
    await expect(locators.title).toBeFocused();
    await on(page).planner.do.close();
    await expect(locators.buttons.open).toHaveText(english['planner.open']);

    await on(page).planner.do.open();
    await on(page).planner.do.tapMap(START);
    await on(page).planner.do.tapMap(DESTINATION);

    await expect(locators.save.name).toHaveValue('');
    await expect(locators.roundTrip).not.toBeChecked();
  });

  staticTest.describe('when the session ends', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 401/] } });

    staticTest('stay on screen until the rider signs in', async ({ on, page }) => {
      const { locators } = on(page).planner;
      await planRoute(page, on);
      await page.route('**/api/v1/plans', (route) =>
        json(route, { status: 401, body: { error: 'errors.unauthorized' } }),
      );

      await on(page).planner.do.save();

      await expect(on(page).main.locators.buttons.login).toBeVisible();
      await expect(on(page).planner()).toBeVisible();
      await expect(locators.stops).toHaveCount(2);
      await expect(locators.buttons.downloadGpx).toBeEnabled();
      await on(page).a11y.check('unsaved plan after the session ended');
      await on(page).planner.do.setName('Alps');
      // Closed, nothing of it shows for the next person at this browser.
      await on(page).planner.do.close();
      await expect(on(page).main.locators.authPrompt).toBeVisible();
      await on(page).main.locators.buttons.login.click();
      await expect(on(page).planner()).toBeVisible();
      await expect(locators.save.name).toHaveValue('Alps');
      await expect(locators.stops).toHaveCount(2);
    });

    staticTest('while closed come back too', async ({ on, page }) => {
      const { locators } = on(page).planner;
      await planRoute(page, on);
      await on(page).planner.do.close();
      await page.route(`**/api/v1/plans/${ALB.id}`, (route) =>
        json(route, { status: 401, body: { error: 'errors.unauthorized' } }),
      );

      await on(page).plans.do.pick(ALB.name);
      await on(page).modal.confirm.do.confirm();
      await expect(on(page).main.locators.buttons.login).toBeVisible();
      await on(page).main.locators.buttons.login.click();

      await expect(on(page).planner()).toBeVisible();
      await expect(locators.stops).toHaveCount(2);
    });
  });
});
