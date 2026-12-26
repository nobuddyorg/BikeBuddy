// A network that is gone, and one that is there but answers nothing, as a single bar in the mountains.
import type { Page, Route } from '@playwright/test';

type Handler = (route: Route) => Promise<void>;

export interface Network {
  /** No connection: every request fails at once, and the browser says that it is offline. */
  cut(): Promise<void>;
  /** Requests are sent and stay without an answer; the browser believes it is online. */
  hang(): Promise<void>;
  /** All is well again; what hung is answered now, as it does when the signal is back. */
  restore(): Promise<void>;
}

/**
 * Of the whole context, so it holds for the service worker and other tabs as well. Only a page.route that
 * a test adds after `cut` or `hang` still answers.
 */
export function createNetwork(page: Page): Network {
  const context = page.context();
  let answer = () => {};
  let isAnswered = Promise.resolve();
  const refuse: Handler = (route) => route.abort('internetdisconnected');
  const hold: Handler = async (route) => {
    await isAnswered;
    await route.fallback();
  };
  // The mocks of a page come before those of its context, so one of the context alone would be too late.
  const guard = async (handler: Handler) => {
    await context.route('**/*', handler);
    await page.route('**/*', handler);
  };
  const unguard = async (handler: Handler) => {
    await context.unroute('**/*', handler);
    await page.unroute('**/*', handler);
  };
  return {
    async cut() {
      await guard(refuse);
      await context.setOffline(true);
    },
    async hang() {
      isAnswered = new Promise((resolve) => {
        answer = resolve;
      });
      await guard(hold);
    },
    async restore() {
      answer();
      await unguard(refuse);
      await unguard(hold);
      await context.setOffline(false);
    },
  };
}
