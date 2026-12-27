import { expect, staticTest } from '../fixtures/api-mocks';
import { expectNoAxeViolations } from '../axe';
import { boxOf, takesEveryTap } from '../geometry';
import { roadTest } from '../fixtures/road-test';
import {
  accountWith,
  openPlan,
  openTrip,
  saveTripElsewhere,
  storedTrip,
} from '../fixtures/trip-journeys';
import { idOf, PREPARED, TWELVE_DAYS, WEEKEND } from '../fixtures/trips';

// What to pack, what it costs, and the links to what was booked: line by line in the trip itself.

const PHONE = { width: 390, height: 844 };
const PACKED = {
  ...WEEKEND,
  list: [
    { id: idOf(90, 1), text: 'Tent', group: 'Camping', done: true as const },
    { id: idOf(90, 2), text: 'Passport', group: 'Papers' },
  ],
};

staticTest.use({
  mockAccount: accountWith(PREPARED, PACKED, TWELVE_DAYS),
  hasTouch: true,
  allowedConsoleErrors: { matching: [/status of 409/] },
});

staticTest(
  'a packing list is started, ticked, changed and taken over from another trip',
  async ({ collectionApi, on, page }) => {
    const { line, locators, tick, do: act } = on(page).tripLists;
    const { groups, items, progress, ...list } = locators.list;
    const stored = () => storedTrip(collectionApi, TWELVE_DAYS).list ?? [];
    await page.setViewportSize(PHONE);
    await openTrip(page, { on, trip: TWELVE_DAYS });
    await act.open('list');
    await list.start.click();
    await expect(items).toHaveCount(12);
    await expect(list.start).toBeHidden();
    await expect(list.takeOver).toBeHidden();
    await expect(tick('Driving licence')).toBeFocused();
    // The page is at its top, so nothing under the notice could be scrolled free.
    await expect(on(page).main.locators.toasts).toHaveCount(1);
    const renameFirst = groups.first().getByRole('button', { name: 'Rename group' });
    expect(await takesEveryTap(renameFirst)).toBe(true);

    // The form stays at the end of its group for the next one.
    await act.toggleAdding('Luggage');
    await expect(list.addText).toBeFocused();
    await act.addItem('Stove');
    await expect(groups.last()).toContainText('Stove');
    await expect(list.addText).toHaveValue('');
    await expect(list.addText).toBeFocused();
    await expectNoAxeViolations(page, 'a group of the packing list being added to');
    await act.toggleAdding('Luggage');
    await expect(list.addText).toBeHidden();
    await tick('Stove').check();
    await expect(progress).toHaveText('1 of 13 ticked');
    await expect(tick('Stove')).toBeFocused();

    await act.edit('Rain gear');
    await expect(list.editText).toBeFocused();
    await expectNoAxeViolations(page, 'an item of the packing list being changed');
    // Another device moves it to another group meanwhile.
    await expect.poll(() => stored().some(({ done }) => done)).toBe(true);
    const other = stored().map((item) =>
      item.text === 'Rain gear' ? { ...item, group: 'Clothes' } : item,
    );
    saveTripElsewhere(collectionApi, { trip: TWELVE_DAYS, change: { list: other } });
    await tick('Stove').uncheck();
    await expect(groups).toHaveCount(4);
    await tick('Stove').check();
    await list.editText.fill('Rain gear for two');
    await list.save.click();
    await expect(line('Rain gear for two').getByRole('button')).toBeFocused();
    await expect(groups.filter({ hasText: 'Clothes' })).toContainText('Rain gear for two');
    await act.edit('Charging cable');
    await list.remove.click();
    await expect(line('Charging cable')).toBeHidden();
    await on(page).main.do.undo();
    await expect(line('Charging cable')).toBeVisible();
    await expect(on(page).tripLists('list').locator(':focus')).toHaveCount(1);

    await groups.last().getByRole('button', { name: 'Rename group' }).click();
    await list.rename.fill('Bags');
    await list.saveGroup.click();
    await expect(groups.last().getByRole('heading')).toHaveText('Bags');

    // A new group begins with its first item, and goes on in that group.
    await act.addGroup({ text: 'Tent', group: 'Camping' });
    await expect(groups).toHaveCount(5);
    await expect(groups.last()).toContainText('Tent');
    await act.addItem('Mat');
    await expect(groups.last().getByRole('listitem')).toHaveCount(2);
    await expect.poll(() => stored().find(({ text }) => text === 'Mat')?.group).toBe('Camping');
    // Tapped, the word is changed and only the box ticks.
    await act.edit('Mat');
    await expect(list.editText).toHaveValue('Mat');
    await expect(list.addText).toBeHidden();
    expect(stored().filter(({ done }) => done)).toHaveLength(1);
    await act.close('list');
    await expect(on(page).tripLists('list')).toBeHidden();
  },
);

staticTest(
  'the list of another trip is taken over while there is none yet',
  async ({ collectionApi, on, page }) => {
    const { locators, tick, do: act } = on(page).tripLists;
    const { items, message, newGroup, sources, takeOver } = locators.list;
    const stored = () => storedTrip(collectionApi, TWELVE_DAYS).list ?? [];
    await openTrip(page, { on, trip: TWELVE_DAYS });
    await act.open('list');
    await expect(newGroup).toBeVisible();
    await takeOver.click();
    await sources.filter({ hasText: PACKED.name }).click();
    await expect(message).toHaveText('2 items taken over');
    await expect(takeOver).toBeHidden();
    await expect(items).toHaveCount(2);
    await expect(tick('Tent')).toBeFocused();
    await expect(tick('Tent')).not.toBeChecked();
    await expect.poll(() => stored().find(({ text }) => text === 'Tent')?.group).toBe('Camping');
  },
);

staticTest(
  'the costs add up what is planned and paid, each currency on its own',
  async ({ collectionApi, on, page }) => {
    const { line, locators, do: act } = on(page).tripLists;
    const { rows, sums, ...costs } = locators.costs;
    await openTrip(page, { on, trip: PREPARED });
    await act.open('costs');
    // The price of the hotel, and 668 km with 5 litres on 100 km at 1.80.
    await expect(sums.first()).toContainText('Planned: 348.14 EUR');
    await expect(sums.first()).toContainText('174.07 EUR per person');
    await expect(sums.last()).toContainText('Paid: 40 CHF');
    await expect(rows).toHaveCount(3);

    await costs.add.click();
    await costs.name.fill('Ferry');
    await costs.planned.fill('12.345');
    await costs.save.click();
    await expect(costs.name).toBeVisible();
    await costs.planned.fill('60,50');
    await costs.plannedCurrency.fill('chf');
    await expectNoAxeViolations(page, 'a cost being added');
    await costs.save.click();
    await expect(line('Ferry')).toContainText('Planned: 60.50 CHF');
    await expect(sums.last()).toContainText('Planned: 100.50 CHF');

    await act.edit('Hotel on the Canal');
    await expect(costs.name).toBeHidden();
    await costs.planned.fill('300');
    await costs.paid.fill('');
    await costs.save.click();
    await expect(sums.first()).toContainText('Planned: 360.14 EUR');
    await expect(sums.first()).not.toContainText('Paid');
    await expect
      .poll(() => {
        const { stays, costs: saved } = storedTrip(collectionApi, PREPARED);
        return [stays[0].price?.amount, saved?.lines?.map(({ name }) => name)];
      })
      .toEqual([300, ['Toll', 'Ferry']]);

    await act.edit('Hotel on the Canal');
    const [canal, ...others] = storedTrip(collectionApi, PREPARED).stays;
    const dearer = { ...canal, price: { amount: 320, currency: 'EUR' } };
    saveTripElsewhere(collectionApi, { trip: PREPARED, change: { stays: [dearer, ...others] } });
    await costs.settings.click();
    await costs.people.fill('3');
    await costs.saveSettings.click();
    await expect(sums.last()).toContainText('33.50 CHF per person');
    await expect(sums.first()).toContainText('Planned: 380.14 EUR');
    // The form still shows the older price, which nobody typed.
    await costs.paid.fill('20');
    await costs.save.click();
    await expect(sums.first()).toContainText('Paid: 20 EUR');
    await expect(sums.first()).toContainText('Planned: 380.14 EUR');

    await act.edit('Toll');
    await costs.remove.click();
    await expect(rows).toHaveCount(3);
    await on(page).main.do.undo();
    await expect(line('Toll')).toBeVisible();
  },
);

staticTest('papers are links, and only safe ones', async ({ collectionApi, on, page }) => {
  const { line, locators, do: act } = on(page).tripLists;
  const { rows, links, ...papers } = locators.papers;
  const urls = () => storedTrip(collectionApi, PREPARED).papers?.map(({ url }) => url);
  await openTrip(page, { on, trip: PREPARED });
  await act.open('papers');
  await expect(links).toHaveAttribute('href', 'https://tickets.example/1');
  await expect(links).toHaveAttribute('rel', 'noopener noreferrer');

  await papers.add.click();
  await papers.name.fill('Insurance');
  await papers.url.fill('javascript:alert(1)');
  await papers.save.click();
  await expect(rows).toHaveCount(1);
  expect(await papers.url.evaluate((input: HTMLInputElement) => input.validationMessage)).toContain(
    'https',
  );
  await papers.url.fill('https://insurance.example/card');
  await expectNoAxeViolations(page, 'a paper being added');
  await papers.save.click();
  await expect(line('Insurance')).toContainText('insurance.example');

  // Another device gives it another link while its name is changed here.
  await expect.poll(() => urls()?.length).toBe(2);
  await act.edit('Ferry ticket');
  const [ticket, ...others] = storedTrip(collectionApi, PREPARED).papers ?? [];
  const moved = { ...ticket, url: 'https://tickets.example/2' };
  saveTripElsewhere(collectionApi, { trip: PREPARED, change: { papers: [moved, ...others] } });
  await papers.name.fill('Ferry');
  await papers.save.click();
  await expect(line('Ferry')).toBeVisible();
  await expect(links.first()).toHaveAttribute('href', 'https://tickets.example/2');

  await act.edit('Ferry');
  await papers.remove.click();
  await expect(links).toHaveCount(1);
  await expect.poll(urls).toEqual(['https://insurance.example/card']);
});

staticTest('what was typed is saved before another line opens', async ({ on, page }) => {
  const { line, locators, do: act } = on(page).tripLists;
  const { costs, list, papers } = locators;
  await page.setViewportSize(PHONE);
  await openTrip(page, { on, trip: PACKED });
  await act.open('list');
  await act.toggleAdding('Camping');
  await list.addText.fill('Stove');
  await act.edit('Passport');
  await expect(list.editText).toHaveValue('Passport');
  await expect(line('Stove')).toBeVisible();
  // Its only item goes to another group, which takes its own group away.
  await list.editGroup.fill('Camping');
  await act.toggleAdding('Papers');
  await expect(list.groups).toHaveCount(1);
  await expect(list.addText).toBeHidden();
  // Nothing was typed, so nothing is asked.
  await list.newGroup.click();
  await act.edit('Tent');
  await expect(list.editText).toHaveValue('Tent');
  await act.close('list');

  await act.open('costs');
  await costs.add.click();
  await costs.name.fill('Toll');
  await costs.planned.fill('12,50');
  await act.edit('Hotel at the Gate');
  await expect(line('Toll')).toContainText('12.50 EUR');
  await costs.planned.fill('about ninety');
  await act.edit('Toll');
  await expect(costs.planned).toHaveValue('about ninety');
  await expect(costs.planned).toBeFocused();
  await costs.planned.fill('1,234.50');
  await act.edit('Toll');
  await expect(costs.name).toHaveValue('Toll');
  await expect(line('Hotel at the Gate')).toContainText('1,234.50 EUR');
  await act.close('costs');

  await act.open('papers');
  await papers.add.click();
  await papers.name.fill('Insurance');
  await papers.url.fill('https://insurance.example/card');
  await papers.save.click();
  await act.edit('Insurance');
  await papers.name.fill('Green card');
  await papers.add.click();
  await expect(papers.name).toHaveValue('');
  await expect(line('Green card')).toBeVisible();
});

roadTest.describe('without a network', () => {
  roadTest.use({
    mockAccount: accountWith(PACKED),
    allowedConsoleErrors: { matching: [/net::ERR_INTERNET_DISCONNECTED/, /Failed to fetch/] },
  });

  roadTest('ticks are kept and sent later', async ({ collectionApi, network, on, page }) => {
    const { locators, tick, do: act } = on(page).tripLists;
    const passport = () => storedTrip(collectionApi, PACKED).list?.[1].done === true;
    await openPlan(page, { on, trip: PACKED });
    await on(page).device.do.keepOpenTrip();
    await network.cut();
    await on(page).device.do.startApp();
    await on(page).today.do.showPlan();
    await act.open('list');
    await tick('Passport').check();
    await expect(locators.list.progress).toHaveText('2 of 2 ticked');
    expect(passport()).toBe(false);
    await network.restore();
    await expect.poll(passport).toBe(true);
    await expect(tick('Passport')).toBeChecked();
  });
});

staticTest.describe('in German, on a narrow phone', () => {
  staticTest.use({ locale: 'de-DE', viewport: { width: 320, height: 640 } });

  staticTest('a long button and a hotel without a price stay legible', async ({ on, page }) => {
    const { line, locators, do: act } = on(page).tripLists;
    const { takeOver } = locators.list;
    await openTrip(page, { on, trip: TWELVE_DAYS });
    await act.open('list');
    const label = takeOver.evaluate((button) => {
      const text = document.createRange();
      text.selectNodeContents(button);
      return text.getBoundingClientRect().right;
    });
    const { x, width } = await boxOf(takeOver);
    expect(await label).toBeLessThanOrEqual(x + width - 12);
    await act.close('list');

    await act.open('costs');
    const [short, long] = ['Hotel Basel', 'Hotel Freudenstadt'].map((name) => boxOf(line(name)));
    expect((await long).height).toBe((await short).height);
  });
});
