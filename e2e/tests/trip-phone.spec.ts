import type { Page } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { boxOf, takesEveryTap } from '../geometry';

// Planning on a phone: everything within reach of a finger and nothing beside the page, down to the
// narrowest one.

const ALL = accountWith(WEEKEND, TWELVE_DAYS);
const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 700 };
const FINGER_PX = 44;

/** What sticks out of the page, or is too small to be hit with a finger. */
const outOfReach = (page: Page) =>
  page.evaluate((fingerPx) => {
    const nameOf = (element: Element) =>
      `${element.getAttribute('data-testid') ?? element.id}: ${element.textContent?.trim().slice(0, 30)}`;
    const shown = [...document.querySelectorAll('#trip-panel :is(button, select, input, summary)')]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      // The whole line of a checkbox can be tapped.
      .map((element) => (element.matches('[type=checkbox]') ? element.closest('label')! : element));
    const boxes = shown.map((element) => ({
      name: nameOf(element),
      box: element.getBoundingClientRect(),
    }));
    return {
      wider: document.documentElement.scrollWidth > window.innerWidth,
      beside: boxes
        .filter(({ box }) => box.left < 0 || box.right > window.innerWidth)
        .map(({ name }) => name),
      small: boxes
        .filter(({ box }) => Math.round(Math.min(box.width, box.height)) < fingerPx)
        .map(({ name }) => name),
    };
  }, FINGER_PX);

for (const viewport of [PHONE, NARROW]) {
  staticTest.describe(`${viewport.width} pixels wide`, () => {
    staticTest.use({ mockAccount: ALL, viewport, hasTouch: true });

    staticTest('has everything in reach', async ({ on, page }) => {
      const nothing = { wider: false, beside: [], small: [] };
      await openTrip(page, { on, trip: TWELVE_DAYS });
      const day = on(page).tripDay(10);
      await day.do.toggle();
      await day.do.openRoads();
      expect(await outOfReach(page)).toEqual(nothing);
      await on(page).tripNight(2).locators.hotel.tap();
      await expect(on(page).tripNight(2).locators.details).toBeVisible();
      expect(await outOfReach(page)).toEqual(nothing);
    });

    staticTest('keeps an opened day below the map', async ({ on, page }) => {
      await openTrip(page, { on, trip: TWELVE_DAYS });
      const { head } = on(page).tripDay(9).locators;
      await head.tap();
      await expect(head).toHaveAttribute('aria-expanded', 'true');
      await expect(head).toBeInViewport({ ratio: 1 });
      const [map, day] = await Promise.all([on(page).map(), head].map((one) => one.boundingBox()));
      expect(day!.y).toBeGreaterThanOrEqual(map!.y + map!.height);
    });
  });
}

staticTest.describe('in German, with a hotel booked for another day', () => {
  const [gate, ...others] = WEEKEND.stays;
  staticTest.use({
    mockAccount: accountWith({
      ...WEEKEND,
      stays: [{ ...gate, bookedFrom: '2090-06-05' }, ...others],
    }),
    ...{ viewport: PHONE, hasTouch: true, locale: 'de-DE' },
  });

  staticTest('a long action leaves its hint the width of the page', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const hint = on(page).trip.locators.hints.filter({ hasText: gate.name });
    const [row, text] = [await boxOf(hint), await boxOf(hint.getByText(gate.name))];
    expect(text.width).toBeGreaterThan(row.width * 0.8);
  });
});

staticTest.describe('in French, on the narrowest', () => {
  const NAME = 'Quatre semaines à travers les Alpes, les Dolomites et la Forêt-Noire en 2090';
  staticTest.use({
    mockAccount: accountWith({ ...WEEKEND, name: NAME }, TWELVE_DAYS),
    ...{ viewport: NARROW, hasTouch: true, locale: 'fr-FR' },
  });

  staticTest('keeps an idea within reach, and asks for its day', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { choice, ideas } = on(page).trip.locators;
    await expect(ideas.last()).toBeVisible();
    expect((await outOfReach(page)).small).toEqual([]);

    await ideas.last().getByTestId('trip-idea-to-day').tap();
    await expect(choice.answers.first()).toContainText('Jour 1');
    // "Jour 1" on one line, however long the hotels beside it are.
    const lines = await choice.answers.evaluateAll((answers) =>
      answers.map(({ firstElementChild }) => {
        const range = document.createRange();
        range.selectNodeContents(firstElementChild!);
        return range.getClientRects().length;
      }),
    );
    expect(new Set(lines)).toEqual(new Set([1]));
  });

  staticTest('shows two whole lines of it at 200 % text size', async ({ on, page }) => {
    await openTrip(page, { on, trip: { ...WEEKEND, name: NAME } });
    await page.addStyleTag({ content: 'html { font-size: 200%; }' });

    const title = await on(page).trip.locators.title.evaluate((heading) => {
      const { fontSize, lineHeight } = getComputedStyle(heading);
      return { fontSize, lines: heading.clientHeight / parseFloat(lineHeight) };
    });

    expect(title).toEqual({ fontSize: '36px', lines: 2 });
  });

  staticTest('gives a long name the whole width below its buttons', async ({ on, page }) => {
    await openTrip(page, { on, trip: { ...WEEKEND, name: NAME } });
    const { title } = on(page).trip.locators;
    await expect(title).toHaveText(NAME);
    const [close, name] = await Promise.all([
      on(page).trip.locators.buttons.close.boundingBox(),
      title.evaluate((heading) => {
        const range = document.createRange();
        range.selectNodeContents(heading);
        const boxes = [...range.getClientRects()].filter(({ width }) => width > 0);
        return boxes.map(({ top, right }) => ({ top, right }));
      }),
    ]);
    const under = name.filter(({ top }) => top >= close!.y + close!.height - 8);
    expect(Math.max(...under.map(({ right }) => right))).toBeGreaterThan(close!.x - 40);
    const beside = name.filter((line) => !under.includes(line));
    const { undo } = on(page).trip.locators.buttons;
    const { x } = (await undo.boundingBox())!;
    for (const { right } of beside) expect(right).toBeLessThanOrEqual(x);
  });
});

staticTest.describe('with a finger', () => {
  staticTest.use({ mockAccount: ALL, viewport: PHONE, hasTouch: true });

  staticTest('drags a day by its grip', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    await on(page).tripDay(1).do.touchDragTo(on(page).tripDay(2)());
    await expect
      .poll(() => storedTrip(collectionApi, WEEKEND).days.map(({ id }) => id))
      .toEqual([2, 1, 3].map((number) => dayOf(WEEKEND, number).id));
  });

  staticTest('moves and takes back without dragging', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { main, trip } = on(page);
    await on(page).tripDay(3).locators.menuButton.tap();
    await on(page).tripDay(3).entry('delete').tap();
    await expect(trip.locators.days).toHaveCount(2);
    // As high as a menu can be, below the notice.
    await page.setViewportSize({ width: 360, height: 640 });
    await on(page).tripDay(2).locators.menuButton.tap();
    expect(await takesEveryTap(on(page).menuSheet.locators.close)).toBe(true);
    await on(page).menuSheet.locators.close.tap();
    await main.locators.toastActions.tap();
    await expect(trip.locators.days).toHaveCount(3);
  });
});

staticTest.describe('in a low window, as with 200 % zoom', () => {
  staticTest.use({ mockAccount: ALL, viewport: { width: 720, height: 450 } });

  staticTest('the menu of a trip can be read to its end', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { buttons } = on(page).trip.locators;
    await buttons.menu.click();
    await buttons.remove.hover();
    await expect(buttons.remove).toBeInViewport({ ratio: 1 });
  });

  staticTest('the map lies over neither the head nor its menu', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { buttons } = on(page).trip.locators;
    await on(page).tripDay(10)().scrollIntoViewIfNeeded();

    expect(await takesEveryTap(buttons.close)).toBe(true);
    await buttons.menu.click();
    expect(await takesEveryTap(on(page).menuSheet.locators.close)).toBe(true);
  });
});

for (const viewport of [PHONE, { width: 360, height: 640 }]) {
  staticTest.describe(`a menu at ${viewport.width}×${viewport.height}`, () => {
    staticTest.use({ mockAccount: ALL, viewport, hasTouch: true });

    staticTest('keeps its name and its cross while it scrolls', async ({ on, page }) => {
      await openTrip(page, { on, trip: TWELVE_DAYS });
      const { menuSheet } = on(page);
      const day = on(page).tripDay(2);
      await day.locators.menuButton.tap();
      const head = await boxOf(menuSheet());
      // A strip of the page stays in sight above it.
      expect(head.y).toBeGreaterThanOrEqual(56);
      const { height } = viewport;
      const lowerEdge = { x: 0, y: height - 4, width: 4, height: 4 };
      const withMoreBelow = await page.screenshot({ clip: lowerEdge });

      await day.entry('delete').scrollIntoViewIfNeeded();
      await menuSheet().evaluate(({ parentElement: menu }) =>
        menu!.scrollTo(0, menu!.scrollHeight),
      );
      expect((await page.screenshot({ clip: lowerEdge })).equals(withMoreBelow)).toBe(false);

      await expect(day.entry('delete')).toBeInViewport({ ratio: 1 });
      expect(await boxOf(menuSheet())).toEqual(head);
      expect(await takesEveryTap(menuSheet.locators.close)).toBe(true);
      await menuSheet.locators.close.tap();
      await expect(menuSheet()).toBeHidden();
    });
  });
}

for (const viewport of [
  { width: 844, height: 390 },
  { width: 1440, height: 900 },
]) {
  staticTest.describe(`beside a map at ${viewport.width}×${viewport.height}`, () => {
    staticTest.use({ mockAccount: ALL, viewport });

    staticTest('the head stays, and its menu has no cross', async ({ on, page }) => {
      await openTrip(page, { on, trip: TWELVE_DAYS });
      const { addDay, close, menu, remove } = on(page).trip.locators.buttons;
      const before = await boxOf(close);

      await addDay.scrollIntoViewIfNeeded();

      expect(await boxOf(close)).toEqual(before);
      expect(await takesEveryTap(close)).toBe(true);
      await menu.click();
      await expect(remove).toBeAttached();
      await expect(on(page).menuSheet.locators.close).toBeHidden();
    });
  });
}
