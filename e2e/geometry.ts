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

export type Box = Awaited<ReturnType<typeof boxOf>>;
