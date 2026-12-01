import type { Locator } from '@playwright/test';

/** The element's box on the page; throws if it is not rendered, so a spec needs no conditional. */
export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`not rendered: ${locator.toString()}`);
  return box;
}

export type Box = Awaited<ReturnType<typeof boxOf>>;
