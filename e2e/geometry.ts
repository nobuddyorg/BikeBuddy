import type { Locator } from '@playwright/test';

/** The element's box on the page; throws if it is not rendered, so a spec needs no conditional. */
export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`not rendered: ${locator.toString()}`);
  return box;
}

/** Whether the element is what a tap hits across its whole face, up to its rounded corners. */
export const takesEveryTap = (locator: Locator) =>
  locator.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const inset = 4;
    const across = [left + inset, (left + right) / 2, right - inset];
    const down = [top + inset, (top + bottom) / 2, bottom - inset];
    return across.every((x) =>
      down.every((y) => element.contains(document.elementFromPoint(x, y))),
    );
  });

/** How many pixels above each other a tap reaches the element, through the middle of its face. */
export const tapHeightOf = (locator: Locator) =>
  locator.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const [middleX, middleY] = [(left + right) / 2, (top + bottom) / 2];
    const isHit = (y: number) => element.contains(document.elementFromPoint(middleX, y));
    let [first, last] = [middleY, middleY];
    while (isHit(first - 1)) first -= 1;
    while (isHit(last + 1)) last += 1;
    return last - first + 1;
  });

export type Box = Awaited<ReturnType<typeof boxOf>>;
