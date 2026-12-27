import type { Locator, Page } from '@playwright/test';
import { expect, json, mockPlan, staticTest } from '../fixtures/api-mocks';
import { FAILED } from '../fixtures/api-responses';
import { PLAN_URL, gate } from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';

// Used with gloves and on the move: every control is a comfortable target, and what belongs
// together stands apart from the rest.

const MIN_TARGET_PX = 44;
const MIN_GROUP_GAP_PX = 20;
// Layout rounds to fractions of a pixel.
const ROUNDING_PX = 0.5;

const PLAN = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });

/** The controls smaller than a target, by their text or accessible name. */
async function tooSmall(controls: Locator[]) {
  const measured = await Promise.all(
    controls.map(async (control) => {
      const { width, height } = await boxOf(control);
      return { control: await control.ariaSnapshot(), side: Math.min(width, height) };
    }),
  );
  return measured.filter(({ side }) => side < MIN_TARGET_PX - ROUNDING_PX);
}

async function gapBetween(upper: Locator, lower: Locator) {
  const above = await boxOf(upper);
  return (await boxOf(lower)).y - (above.y + above.height);
}

/** Doubles every font size, as a browser's text-only zoom does. */
const doubleText = (page: Page) =>
  page.evaluate(() => {
    const double = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule && rule.style.fontSize.endsWith('px')) {
          rule.style.fontSize = `${2 * parseFloat(rule.style.fontSize)}px`;
        }
        if (rule instanceof CSSMediaRule) double(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) double(sheet.cssRules);
  });

/** Those whose text or box runs out of the panel or of themselves. */
async function cutOff(controls: Locator[], panel: Locator) {
  const { x, width } = await boxOf(panel);
  const measured = await Promise.all(
    controls.map(async (control) => {
      const box = await boxOf(control);
      const spills = await control.evaluate((element) => element.scrollWidth > element.clientWidth);
      const inside = box.x >= x && box.x + box.width <= x + width + ROUNDING_PX;
      return { control: await control.ariaSnapshot(), cut: spills || !inside };
    }),
  );
  return measured.filter(({ cut }) => cut);
}

staticTest.use({ mockAccount: { tours: [], plans: [PLAN] } });

for (const { layout, viewport } of [
  { layout: 'a desktop', viewport: { width: 1280, height: 720 } },
  { layout: 'a phone', viewport: { width: 390, height: 844 } },
  { layout: 'a small phone', viewport: { width: 320, height: 568 } },
]) {
  staticTest.describe(`the planner on ${layout}`, () => {
    staticTest.use({ viewport });

    staticTest('has targets large enough for a thumb', async ({ on, page }) => {
      const { places } = on(page);
      const { locators } = on(page).planner;
      const { planned, done } = on(page).tabs.locators;
      await page.goto('/');
      await on(page).tabs.do.showPlanned();
      expect(
        await tooSmall([places.locators.buttons.add, planned, done, on(page).plans.row(PLAN.name)]),
      ).toEqual([]);
      await on(page).plans.do.open(PLAN.name);
      await on(page).planner.do.searchPlace('Rüdesheim');
      await expect(locators.search.places).toHaveCount(2);
      await on(page).planner.do.openOptions();
      await on(page).planner.do.setName('Alb by night');
      await expect(locators.buttons.save).toBeVisible();

      const controls = [
        ...(await locators.visibleButtons.all()),
        ...(await locators.checkboxLabels.all()),
        locators.search.input,
        locators.motorwayLimit,
        locators.save.name,
      ];

      // Close, menu, search, 2 places, 2 on each stop, map centre, reverse and save.
      expect(controls).toHaveLength(12 + 2 + 3);
      expect(await tooSmall(controls)).toEqual([]);
      const { newPlan, saveAsNew, markAsRidden, deletePlan } = locators.buttons;
      await on(page).planner.do.openMenu();
      expect(await tooSmall([newPlan, saveAsNew, markAsRidden, deletePlan])).toEqual([]);
    });

    staticTest.describe('when the plans do not load', () => {
      staticTest.use({ allowedConsoleErrors: { matching: [/status of 500 .*\/plans/] } });

      staticTest('has a retry button large enough too', async ({ on, page }) => {
        await page.route('**/api/v1/plans', (route) => json(route, { status: 500, body: FAILED }));
        await page.goto('/');
        await on(page).tabs.do.showPlanned();

        expect(await tooSmall([on(page).plans.locators.buttons.retry])).toEqual([]);
      });
    });

    staticTest('keeps its groups apart', async ({ on, page }) => {
      const { locators } = on(page).planner;
      await page.goto('/');
      await on(page).plans.do.open(PLAN.name);
      await expect(locators.result.root).toBeVisible();

      const gaps = {
        'stops to name': await gapBetween(locators.buttons.addMapCentre, locators.save.form),
        'name to options': await gapBetween(locators.save.name, locators.options),
        'options to credits': await gapBetween(locators.options, locators.reportMapError),
      };

      for (const [groups, gap] of Object.entries(gaps)) {
        expect(gap, groups).toBeGreaterThanOrEqual(MIN_GROUP_GAP_PX - ROUNDING_PX);
      }
    });

    staticTest('keeps the save button in place while a route is found', async ({ on, page }) => {
      const answer = gate();
      await page.route(PLAN_URL, async (route) => {
        await answer.opened;
        return route.fallback();
      });
      const { locators } = on(page).planner;
      await page.goto('/');
      await on(page).plans.do.open(PLAN.name);
      await on(page).planner.do.setName('Alb by night');
      const placeOfSave = async () => (await boxOf(locators.buttons.save)).y;
      const before = await placeOfSave();

      await on(page).planner.do.makeRoundTrip();
      await expect(locators.busy).toBeVisible();
      await expect(locators.result.root).toBeHidden();
      expect(await placeOfSave()).toBeCloseTo(before, 0);

      answer.open();
      await expect(locators.result.root).toBeVisible();
      await expect(locators.busy).toBeHidden();
      expect(await placeOfSave()).toBeCloseTo(before, 0);
    });

    for (const locale of ['de-DE', 'fr-FR']) {
      staticTest.describe(`in ${locale}`, () => {
        staticTest.use({ locale });

        staticTest('has room for text twice the size', async ({ on, page }) => {
          const { locators } = on(page).planner;
          await page.goto('/');
          await on(page).plans.do.open(PLAN.name);
          await doubleText(page);

          const close = await boxOf(locators.buttons.close);
          const menu = await boxOf(locators.buttons.menu);
          expect(close.x + close.width, 'menu and close').toBeLessThanOrEqual(menu.x);
          expect(await cutOff(await locators.visibleButtons.all(), on(page).planner())).toEqual([]);
          const title = await boxOf(locators.title);
          expect(title.height, 'the name stays in its head').toBeLessThanOrEqual(60);

          await on(page).planner.do.close();
          const { planned, done } = on(page).tabs.locators;
          expect(await cutOff([planned, done], on(page).main.locators.sidebar)).toEqual([]);
        });
      });
    }
  });
}
