import { Locator, Page } from '@playwright/test';

interface CollectionDialogs {
  /** Puts tours into collections, or starts a new one. */
  picker: {
    /** Points to self (the modal dialog). */
    (): Locator;
    /** The checkbox of the collection with this name. */
    collection(name: string): Locator;
    /** Fills in the name and creates. */
    create(name: string): Promise<void>;
    locators: { name: Locator; create: Locator; status: Locator; error: Locator; close: Locator };
  };
  /** Name and description. */
  edit: {
    (): Locator;
    locators: { name: Locator; description: Locator; save: Locator; close: Locator };
  };
  /** What the rider writes about a tour. */
  text: {
    (): Locator;
    locators: { heading: Locator; body: Locator; quote: Locator; save: Locator; close: Locator };
  };
  /** Every photo of the collection. */
  highlights: {
    (): Locator;
    locators: { photos: Locator; status: Locator; none: Locator; close: Locator };
  };
}

export function initCollectionDialogs(page: Page): CollectionDialogs {
  const collections = page.locator('#collection-picker-list').getByTestId('collection-choice');
  const newName = page.locator('#collection-picker-name');
  const create = page.locator('#btn-create-collection');
  return {
    picker: Object.assign(() => page.locator('#collection-picker-modal'), {
      collection: (name: string) => collections.filter({ hasText: name }).getByRole('checkbox'),
      create: async (name: string) => {
        await newName.fill(name);
        await create.click();
      },
      locators: {
        name: newName,
        create,
        status: page.locator('#collection-picker-status'),
        error: page.locator('#collection-picker-error'),
        close: page.locator('#btn-close-collection-picker'),
      },
    }),
    edit: Object.assign(() => page.locator('#collection-edit-modal'), {
      locators: {
        name: page.locator('#collection-edit-name'),
        description: page.locator('#collection-edit-description'),
        save: page.locator('#btn-save-collection-edit'),
        close: page.locator('#btn-close-collection-edit'),
      },
    }),
    text: Object.assign(() => page.locator('#tour-text-modal'), {
      locators: {
        heading: page.locator('#tour-text-heading'),
        body: page.locator('#tour-text-body'),
        quote: page.locator('#tour-text-quote'),
        save: page.locator('#btn-save-tour-text'),
        close: page.locator('#btn-close-tour-text'),
      },
    }),
    highlights: Object.assign(() => page.locator('#highlight-modal'), {
      locators: {
        photos: page.locator('#highlight-tours').getByTestId('highlight-photo'),
        status: page.locator('#highlight-status'),
        none: page.locator('#highlight-none'),
        close: page.locator('#btn-close-highlights'),
      },
    }),
  };
}
