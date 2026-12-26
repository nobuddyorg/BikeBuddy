import { expect, type Locator, type Page } from '@playwright/test';
import { boxOf } from '../geometry';
import { touchGesture } from './touch-gesture';

const DRAG_STEPS = 8;

interface RowDrag {
  /** What the row is taken by. */
  grip: Locator;
  /** The row whose place it gets. */
  target: Locator;
}

const middleOf = async (locator: Locator) => {
  const { x, y, width, height } = await boxOf(locator);
  return { x: x + width / 2, y: y + height / 2 };
};

async function dragPath({ grip, target }: RowDrag) {
  // The row may be drawn anew just then, by a route that comes in.
  await expect(() => grip.scrollIntoViewIfNeeded()).toPass();
  return { start: await middleOf(grip), end: await middleOf(target) };
}

/** Drags a row of this list to the place of another, with the mouse. */
export async function dragRow(page: Page, { list, ...drag }: RowDrag & { list: Locator }) {
  const { start, end } = await dragPath(drag);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, end.y, { steps: DRAG_STEPS });
  await page.mouse.up();
  // Until then the next click is taken for the release's own.
  await expect(list).not.toHaveAttribute('data-click-guard');
}

/** The same with a finger, which needs `hasTouch`. */
export async function touchDragRow(page: Page, drag: RowDrag) {
  const { start, end } = await dragPath(drag);
  await touchGesture(page, async (send) => {
    await send({ type: 'touchStart', at: start });
    for (let step = 1; step <= DRAG_STEPS; step++) {
      const y = start.y + ((end.y - start.y) * step) / DRAG_STEPS;
      await send({ type: 'touchMove', at: { x: start.x, y } });
    }
    await send({ type: 'touchEnd' });
  });
}
