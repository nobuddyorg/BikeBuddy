import type { Locator } from '@playwright/test';

/** Chooses from the menu in the head of a tour or a plan, which it opens first unless it is open. */
export function initPanelMenu(trigger: Locator) {
  const open = async () => {
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
  };
  return {
    open,
    choose: async (entry: Locator) => {
      await open();
      await entry.click();
    },
  };
}
