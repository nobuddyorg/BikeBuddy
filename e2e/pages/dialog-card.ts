import type { Locator } from '@playwright/test';

/** What a dialog shows, without the ground around it. */
export const cardOf = (dialog: Locator) => dialog.locator('> *');
