import { expect, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import {
  account,
  ALPS,
  english,
  FOREST,
  message,
  RHINE,
  VOSGES,
} from '../fixtures/collection-journeys';
import { boxOf } from '../geometry';

const PLAN = mockPlan({
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Swabian Alb',
  stops: [
    { lat: 48.9, lon: 9.8, name: 'Schwäbisch Gmünd' },
    { lat: 48.5, lon: 10.9, name: 'Föhr' },
  ],
});
// With the one from the Taunus 33.
const EVENINGS = Array.from({ length: 32 }, (_, index) =>
  mockTour({
    id: `11111111-1111-4111-8111-1111111111${10 + index}`,
    name: `Evening ${10 + index}`,
  }),
);
const MANY_EVENINGS = { ...account(), tours: [...account().tours, ...EVENINGS] };
const nothingFor = (word: string) => message('search.nothing', { word });

staticTest.use({ mockAccount: { ...account(), plans: [PLAN] } });

const ON_A_PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

staticTest.describe('on a phone', () => {
  staticTest.use(ON_A_PHONE);

  staticTest(
    'finds rides, plans and collections, and Back from one leads to them',
    async ({ on, page }) => {
      await page.goto('/');
      const { a11y, detail, list, places, search } = on(page);
      const { field, groups, hits, names, status } = search.locators;
      await search.do.open();
      await expect(field).toBeFocused();
      await expect(places()).toBeHidden();

      await field.fill('vosges');
      await expect(groups).toHaveCount(2);
      await expect(groups.first()).toContainText(english['sidebar.tabDone']);
      await expect(groups.last()).toContainText(english['nav.collections']);
      await expect(status).toHaveText(message('search.found.other', { count: 2 }));
      await a11y.check('what the search found');

      await search.hit(VOSGES.name).click();
      await expect(detail.locators.name).toHaveText(VOSGES.name);
      await page.goBack();
      await expect(field).toHaveValue('vosges');
      await expect(search.hit(VOSGES.name)).toBeFocused();
      await search.hit(ALPS.name).click();
      await expect(on(page).collection.locators.title).toHaveText(ALPS.name);
      await page.goBack();
      await expect(search.hit(ALPS.name)).toBeFocused();

      await field.fill('foehr');
      await expect(names).toHaveText([PLAN.name]);
      await expect(hits).toContainText('via Föhr');
      await search.do.close();
      await expect(search.locators.buttons.open).toBeFocused();
      await expect(list.locators.rows).toHaveCount(4);
    },
  );

  staticTest(
    'narrows it down without a word, and offers the last searches until signing out',
    async ({ on, page }) => {
      await page.goto('/');
      const { a11y, main, search } = on(page);
      await search.do.open();
      const { buttons, field, lastSearches, names, newest, nothing, withoutFilters } =
        search.locators;
      await expect(newest).toHaveCount(4);
      await a11y.check('the newest rides, before there is a last search');
      const photos = search().getByRole('checkbox', { name: english['search.photos'] });
      await photos.check();
      await expect(names).toHaveText([VOSGES.name, RHINE.name]);
      await field.fill('hamburg');
      await expect(nothing).toHaveText(english['search.nothingFiltered']);
      await a11y.check('nothing found with a filter');
      await withoutFilters.click();
      await expect(photos).not.toBeChecked();
      await expect(nothing).toHaveText(nothingFor('hamburg'));
      await buttons.startAnew.click();
      await expect(field).toBeFocused();
      await expect(field).toHaveValue('');

      await field.fill('forest');
      await search.hit(FOREST.name).click();
      await page.goBack();
      await buttons.clear.click();
      await expect(newest).toHaveCount(0);
      await expect(lastSearches).toHaveText(['forest']);
      await a11y.check('the last searches');
      await lastSearches.click();
      await expect(names).toHaveText([FOREST.name]);
      await search.do.close();

      await main.do.logout();
      await main.locators.buttons.login.click();
      await search.do.open();
      await expect(lastSearches).toHaveCount(0);
    },
  );

  staticTest('is there from the address, also held sideways', async ({ on, page }) => {
    const { search, tabs } = on(page);
    const { buttons, field, names } = search.locators;
    await page.goto('/?q=june+2026');
    await expect(names).toHaveCount(4);
    await expect(tabs()).toBeHidden();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(tabs()).toBeVisible();
    await expect(names).toHaveCount(4);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(tabs()).toBeHidden();

    await buttons.close.click();

    await expect(tabs()).toBeVisible();
    await expect(page).toHaveURL('/');
    await search.do.open();
    await expect(field).toHaveValue('');
  });
});

staticTest.describe('on a phone, with more than a screen of results', () => {
  staticTest.use({ ...ON_A_PHONE, mockAccount: MANY_EVENINGS });

  staticTest('Back leads to the row it was opened from', async ({ on, page }) => {
    await page.goto('/');
    const { detail, main, search } = on(page);
    const { hits, more } = search.locators;
    await search.do.find('evening');
    await more.click();
    await expect(hits).toHaveCount(33);
    await main.do.scrollWithWheel(5000);
    await hits.last().click();
    await expect(detail()).toBeVisible();

    await page.goBack();

    await expect(hits.last()).toBeFocused();
    await expect(hits.last()).toBeInViewport({ ratio: 0.9 });
  });
});

staticTest.describe('beside the rail', () => {
  staticTest.use({ mockAccount: MANY_EVENINGS });

  staticTest('goes by the keyboard alone', async ({ on, page }) => {
    await page.goto('/');
    const { a11y, detail, list, search, tabs } = on(page);
    const { buttons, field, hits, lastSearches, more, names } = search.locators;
    await field.fill('forest');
    await expect(names).toHaveText([FOREST.name]);
    const [fieldBox, clearBox] = [await boxOf(field), await boxOf(buttons.clear)];
    expect([clearBox.y, clearBox.height]).toEqual([fieldBox.y, fieldBox.height]);
    await expect(list.locators.container).toBeHidden();
    await expect(page).toHaveURL('/?q=forest');
    await field.press('ArrowDown');
    await expect(hits).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(detail.locators.name).toHaveText(FOREST.name);
    await expect(hits).toHaveAttribute('aria-current', 'true');
    await detail.locators.buttons.close.press('Enter');
    await expect(detail()).toBeHidden();
    await expect(hits).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(field).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(field).toHaveValue('');
    await expect(list.locators.container).toBeVisible();
    await expect(list.locators.rows).toHaveCount(36);
    await expect(lastSearches).toHaveText(['forest']);
    await a11y.check('the last searches below the field');
    await page.keyboard.press('Escape');
    await expect(lastSearches).toBeHidden();

    await field.fill('evening');
    await expect(hits).toHaveCount(30);
    await more.press('Enter');
    await expect(hits).toHaveCount(33);
    await expect(hits.nth(30)).toBeFocused();
    await tabs.do.showPlanned();
    await expect(field).toHaveValue('');
    await expect(on(page).plans()).toBeVisible();

    await field.fill('evening');
    await expect(page).toHaveURL('/?q=evening');
    await on(page).main.do.logout();
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await expect(field).toHaveValue('');
    await expect(page).toHaveURL('/');
  });
});
