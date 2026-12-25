import type { Page } from '@playwright/test';

export type Point = { x: number; y: number };
type TouchType = 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel';

// Raw CDP touch, not the mouse: gestures branch on pointer type, and a mouse hides ghost clicks.
export async function touchGesture(
  page: Page,
  perform: (
    send: (touch: { type: TouchType; at?: Point; atMs?: number }) => Promise<void>,
  ) => Promise<void>,
) {
  const session = await page.context().newCDPSession(page);
  const startSeconds = Date.now() / 1000;
  await perform(async ({ type, at, atMs = 0 }) => {
    await session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at ? [at] : [],
      timestamp: startSeconds + atMs / 1000,
    });
  });
  await session.detach();
}
