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
  /** Puts rides and planned routes into the open collection. */
  items: {
    (): Locator;
    /** The checkbox of the ride or the plan with this name. */
    choice(name: string): Locator;
    locators: {
      planned: Locator;
      ridden: Locator;
      search: Locator;
      choices: Locator;
      none: Locator;
      close: Locator;
    };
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
    /** `marks`: the stars and ticks in sight. */
    locators: { photos: Locator; marks: Locator; status: Locator; none: Locator; close: Locator };
    /** The part for a picture of the rider's own, only where a cover is chosen. */
    own: {
      (): Locator;
      locators: { picture: Locator; upload: Locator; remove: Locator; status: Locator };
      do: { upload: (file: string) => Promise<void> };
    };
  };
}

export function initCollectionDialogs(page: Page): CollectionDialogs {
  const collections = page.locator('#collection-picker-list').getByTestId('collection-choice');
  const itemChoices = page.locator('#items-list').getByTestId('item-choice');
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
    items: Object.assign(() => page.locator('#collection-items-modal'), {
      choice: (name: string) => itemChoices.filter({ hasText: name }).getByRole('checkbox'),
      locators: {
        planned: page.locator('#items-tab-planned'),
        ridden: page.locator('#items-tab-done'),
        search: page.locator('#items-search'),
        choices: itemChoices,
        none: page.locator('#items-none'),
        close: page.locator('#btn-close-items'),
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
        marks: page
          .locator('#highlight-tours')
          .getByTestId('highlight-mark')
          .filter({ visible: true }),
        status: page.locator('#highlight-status'),
        none: page.locator('#highlight-none'),
        close: page.locator('#btn-close-highlights'),
      },
      own: Object.assign(() => page.locator('#own-cover'), {
        locators: {
          picture: page.locator('#own-cover-picture img'),
          upload: page.locator('#btn-upload-cover'),
          remove: page.locator('#btn-remove-cover'),
          status: page.locator('#own-cover-status'),
        },
        do: {
          upload: async (file: string) => {
            const chooser = page.waitForEvent('filechooser');
            await page.locator('#btn-upload-cover').click();
            await (await chooser).setFiles(file);
          },
        },
      }),
    }),
  };
}
