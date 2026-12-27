import { Locator, Page } from '@playwright/test';

type Screen = 'list' | 'costs' | 'papers';

/** The packing list, the costs and the papers of the open trip. */
interface TripLists {
  /** The dialog of this screen. */
  (screen: Screen): Locator;
  /** The line with this text, on whichever screen is open. */
  line: (text: string) => Locator;
  /** What ticks this item of the packing list. */
  tick: (text: string) => Locator;
  /** High-level interactions. */
  do: {
    /** From the menu of the trip. */
    open(screen: Screen): Promise<void>;
    close(screen: Screen): Promise<void>;
    /** Unfolds the form in a line of the list, the costs or the papers. */
    edit(text: string): Promise<void>;
    /** Unfolds the form at the end of a group; the same button folds it. */
    toggleAdding(group: string): Promise<void>;
    /** In the form that is unfolded. */
    addItem(text: string): Promise<void>;
    addGroup(first: { text: string; group: string }): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** The entry in the menu of the trip. */
    entry(screen: Screen): Locator;
    list: Record<
      | 'groups'
      | 'items'
      | 'progress'
      | 'start'
      | 'takeOver'
      | 'sources'
      | 'message'
      | 'newGroup'
      | 'addText'
      | 'editText'
      | 'editGroup'
      | 'save'
      | 'remove'
      | 'rename'
      | 'saveGroup',
      Locator
    >;
    costs: Record<
      | 'rows'
      | 'sums'
      | 'add'
      | 'name'
      | 'planned'
      | 'plannedCurrency'
      | 'paid'
      | 'save'
      | 'cancel'
      | 'remove'
      | 'settings'
      | 'people'
      | 'saveSettings',
      Locator
    >;
    papers: Record<'rows' | 'links' | 'add' | 'name' | 'url' | 'save' | 'remove', Locator>;
  };
}

const listLocators = (page: Page) => ({
  groups: page.getByTestId('list-group'),
  items: page.getByTestId('list-item'),
  progress: page.locator('#trip-list-progress'),
  start: page.locator('#btn-start-list'),
  takeOver: page.locator('#btn-take-over-list'),
  sources: page.getByTestId('list-source'),
  message: page.locator('#trip-list-message'),
  newGroup: page.locator('#btn-new-list-group'),
  addText: page.locator('#trip-list-add-text'),
  editText: page.locator('#trip-list-edit-text'),
  editGroup: page.locator('#trip-list-edit-group'),
  save: page.locator('#trip-list-edit [type="submit"]'),
  remove: page.locator('#btn-remove-list-item'),
  rename: page.locator('#trip-list-rename-name'),
  saveGroup: page.locator('#trip-list-rename [type="submit"]'),
});

const costsLocators = (page: Page) => ({
  rows: page.getByTestId('cost-row'),
  sums: page.getByTestId('cost-sum'),
  add: page.locator('#btn-add-cost'),
  name: page.locator('#trip-cost-name'),
  planned: page.locator('#trip-cost-planned-amount'),
  plannedCurrency: page.locator('#trip-cost-planned-currency'),
  paid: page.locator('#trip-cost-paid-amount'),
  save: page.locator('#trip-cost-form [type="submit"]'),
  cancel: page.locator('#btn-cancel-cost'),
  remove: page.locator('#btn-remove-cost'),
  settings: page.locator('#trip-cost-settings summary'),
  people: page.locator('#trip-cost-people'),
  saveSettings: page.locator('#trip-cost-settings-form [type="submit"]'),
});

const papersLocators = (page: Page) => ({
  rows: page.getByTestId('paper'),
  links: page.getByTestId('paper').getByRole('link'),
  add: page.locator('#btn-add-paper'),
  name: page.locator('#trip-paper-name'),
  url: page.locator('#trip-paper-url'),
  save: page.locator('#trip-paper-form [type="submit"]'),
  remove: page.locator('#btn-remove-paper'),
});

export function initTripLists(page: Page): TripLists {
  const locators = {
    entry: (screen: Screen) => page.locator(`#btn-trip-${screen}`),
    list: listLocators(page),
    costs: costsLocators(page),
    papers: papersLocators(page),
  };
  const line = (text: string) =>
    locators.list.items
      .or(locators.costs.rows)
      .or(locators.papers.rows)
      .filter({ hasText: text, visible: true });
  const interactions = {
    open: async (screen: Screen) => {
      await page.locator('#btn-trip-menu').click();
      await locators.entry(screen).click();
    },
    close: (screen: Screen) => page.locator(`#btn-close-trip-${screen}`).click(),
    edit: (text: string) => line(text).getByRole('button').click(),
    toggleAdding: (group: string) =>
      locators.list.groups
        .filter({ has: page.getByRole('heading', { name: group }) })
        .getByRole('button', { name: `Add to ${group}` })
        .click(),
    addItem: async (text: string) => {
      await locators.list.addText.fill(text);
      await locators.list.addText.press('Enter');
    },
    addGroup: async ({ text, group }: { text: string; group: string }) => {
      await locators.list.newGroup.click();
      await page.locator('#trip-list-add-group').fill(group);
      await interactions.addItem(text);
    },
  };
  return Object.assign((screen: Screen) => page.locator(`#trip-${screen}-modal`), {
    line,
    tick: (text: string) => line(text).getByRole('checkbox'),
    do: interactions,
    locators,
  });
}
