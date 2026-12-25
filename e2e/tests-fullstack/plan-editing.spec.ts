import { FOUND_PLACES } from '../fixtures/api-responses';
import { VIA, messagesIn } from '../fixtures/planner-journeys';
import { AFTER_UNDO_WINDOW, expect, fullstackTest } from './fullstack-test';
import { devUserPlans } from './store';

// What a rider does to the stops of a saved plan, and to several plans at once, as the store sees it.

const english = messagesIn('en');
const [NAHE, RHINE] = FOUND_PLACES.map(({ name }) => name);

const storedPlans = async () =>
  (await devUserPlans())
    .map(({ name, stops }) => ({ name, latitudes: stops.map(({ lat }) => lat) }))
    .sort((one, other) => one.name.localeCompare(other.name));
const storedPlanNames = async () => (await storedPlans()).map(({ name }) => name);

const [NAHE_LATITUDE, RHINE_LATITUDE] = FOUND_PLACES.map(({ lat }) => lat);

fullstackTest('a dragged order and a replaced stop are stored', async ({ on, page, seed }) => {
  await seed.plan({ name: 'Vineyards' });
  const { do: interact, locators } = on(page).planner;
  await page.goto('/');
  await on(page).plans.do.open('Vineyards');
  await interact.tapMap(VIA);
  await expect(locators.stops).toHaveCount(3);

  await interact.dragStop({ from: 0, to: 2 });
  await expect(locators.stopPlaces.nth(2)).toHaveText(NAHE);
  await interact.selectStop(0);
  await interact.searchPlace('Rüdesheim');
  await interact.pickPlace(1);
  await expect(locators.stopPlaces.first()).toHaveText(RHINE);
  await interact.removeStop(1);
  await expect(locators.result.root).toBeVisible();
  await interact.save();

  await expect(locators.save.status).toHaveText(english['toast.planSaved']);
  expect(await storedPlans()).toEqual([
    { name: 'Vineyards', latitudes: [RHINE_LATITUDE, NAHE_LATITUDE] },
  ]);
});

fullstackTest('a variant is stored beside its plan', async ({ on, page, seed }) => {
  await seed.plan({ name: 'Vineyards' });
  const { do: interact, locators } = on(page).planner;
  await page.goto('/');
  await on(page).plans.do.open('Vineyards');

  await interact.reverse();
  await interact.setName('Vineyards, the other way');
  await expect(locators.result.root).toBeVisible();
  await interact.saveAsNew();

  await expect(locators.save.status).toHaveText(english['toast.planSaved']);
  expect(await storedPlans()).toEqual([
    { name: 'Vineyards', latitudes: [NAHE_LATITUDE, RHINE_LATITUDE] },
    { name: 'Vineyards, the other way', latitudes: [RHINE_LATITUDE, NAHE_LATITUDE] },
  ]);
});

fullstackTest('only the ticked plans are deleted', async ({ on, page, seed }) => {
  await seed.plan({ name: 'Odenwald Loop' });
  await seed.plan({ name: 'Spessart Loop' });
  await seed.plan({ name: 'Taunus Loop' });
  await page.goto('/');
  await on(page).tabs.do.showPlanned();

  await on(page).list.do.enterSelectMode();
  await on(page).plans.row('Odenwald Loop').click();
  await on(page).plans.row('Taunus Loop').click();
  await on(page).list.do.deleteSelected();

  await expect(on(page).plans.locators.names).toHaveText(['Spessart Loop']);
  await expect.poll(storedPlanNames, AFTER_UNDO_WINDOW).toEqual(['Spessart Loop']);
});
