import { expect } from '../fixtures/api-mocks';
import { PASS_CLOSED } from '../fixtures/closure-api';
import { roadTest } from '../fixtures/road-test';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { OVER_A_PASS, WEEKEND } from '../fixtures/trips';
import { rainBetween } from '../fixtures/weather-api';
import { boxOf, takesEveryTap } from '../geometry';
import { contrastOf, luminancesAcross } from '../pixels';

// The weekend on its second day at 08:00: two stops, then a hotel without a phone number.

const HAUT_BARR = 'Château du Haut-Barr';
const SAINTE_ODILE = 'Mont Sainte-Odile';
const HOTEL = 'Hotel on the Canal';
const [firstStop, secondStop] = dayOf(WEEKEND, 2).stops;
const PLAN_REQUEST = '**/api/v1/routes/plan';
const PRESSED = 'aria-pressed';
const REST_DAY = {
  ...WEEKEND,
  id: 'aaaaaaaa-0000-4000-8000-000000000001',
  name: 'A day at the gate',
  days: WEEKEND.days.map((day, index) =>
    index === 1 ? { ...day, stops: [], end: dayOf(WEEKEND, 1).end } : day,
  ),
};
const OPEN_NIGHT = {
  ...WEEKEND,
  id: 'aaaaaaaa-0000-4000-8000-000000000002',
  name: 'Somewhere',
  days: WEEKEND.days.map((day, index) =>
    index === 1 ? { ...day, stops: [], end: { kind: 'open' as const } } : day,
  ),
};

roadTest.use({ mockAccount: accountWith(WEEKEND, REST_DAY, OPEN_NIGHT, OVER_A_PASS) });

roadTest.describe('a trip that runs', () => {
  roadTest('opens on today, with the plan one tap away', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, today, trip } = on(page);
    const { buttons, hotel, next, title } = today.locators;

    await expect(title).toHaveText('Today: day 2 of 3');
    await expect(next.name).toHaveText(HAUT_BARR);
    await expect(next.figures).toHaveText(/^68 km\s+about 10:14/);
    await expect(next.estimate).toBeHidden();
    await expect(hotel.arrival).toHaveText('You arrive at about 11:58.');
    await expect(hotel.call).toBeHidden();
    await expect(today.stop(SAINTE_ODILE).meta).toHaveText('about 10:52');
    await expect(trip.day(2)).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${WEEKEND.id}/today$`));
    await a11y.check('today');

    await today.do.showPlan();
    await expect(today()).toBeHidden();
    await expect(trip.day(2)).toBeVisible();
    await expect(buttons.showPlan).toHaveAttribute(PRESSED, 'true');
    await expect(page).not.toHaveURL(/today$/);

    await today.do.showToday();
    await expect(next.name).toBeVisible();
    await expect(buttons.showToday).toHaveAttribute(PRESSED, 'true');
    // The switch is no step of its own.
    await page.goBack();
    await expect(trip()).toBeHidden();
    await expect(on(page).trips.row(WEEKEND.name)).toContainText('Today: day 2 of 3');
  });

  roadTest('goes on stop by stop, as the rider ticks them', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { main, today } = on(page);
    const { next } = today.locators;
    const stored = () => dayOf(storedTrip(collectionApi, WEEKEND), 2);

    await today.stop(HAUT_BARR).tick.check();
    await expect(next.name).toHaveText(SAINTE_ODILE);
    // From now on, 08:00, and no longer from when the day was to begin.
    await expect(next.figures).toHaveText(/^35 km\s+about 08:38/);
    await expect(today.stop(HAUT_BARR).tick).toBeFocused();
    await expect.poll(() => stored().done).toEqual([firstStop.id]);

    await today.stop(SAINTE_ODILE).skip.click();
    await expect(next.name).toHaveText(HOTEL);
    await expect(today.stop(SAINTE_ODILE).meta).toHaveText('Skipped');
    await expect(today.stop(SAINTE_ODILE).tick).toBeFocused();
    await expect.poll(() => stored().skippedStops).toEqual([secondStop.id]);
    await main.do.undo();
    await expect(next.name).toHaveText(SAINTE_ODILE);

    await today.stop(HAUT_BARR).tick.uncheck();
    await expect(next.name).toHaveText(HAUT_BARR);
    await expect.poll(() => stored().done ?? []).toEqual([]);
  });

  roadTest('keeps its times true while the phone lies there', async ({ on, page, weatherApi }) => {
    await weatherApi.setClock('2090-06-03T10:10:00+02:00');
    await openTrip(page, { on, trip: WEEKEND });
    const { next } = on(page).today.locators;
    await expect(next.figures).toHaveText(/^68 km\s+about 10:14\s.+°C/);
    // The last thing that draws it by itself.
    await on(page).device.do.keepOpenTrip();
    await weatherApi.setClock('2090-06-03T10:20:00+02:00');
    await page.clock.runFor(60_000);
    await expect(next.figures).toHaveText(/^68 km\s+about 11:34/);
  });

  roadTest('goes straight to the hotel, and back', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { buttons, next, title } = on(page).today.locators;
    const stored = () => dayOf(storedTrip(collectionApi, WEEKEND), 2);
    const asked = page.waitForRequest(PLAN_REQUEST);
    await expect(buttons.putStopsBack).toBeHidden();

    await buttons.straightToEnd.click();

    const { lat, lon } = WEEKEND.stays[0];
    expect((await asked).postDataJSON()).toEqual({
      stops: [
        { lat, lon },
        { lat: WEEKEND.stays[1].lat, lon: WEEKEND.stays[1].lon },
      ],
      motorwayKm: 0,
      curvy: false,
      roundTrip: false,
      avoidTolls: false,
      avoidFerries: false,
    });
    await expect(next.label).toHaveText('Where today ends');
    await expect(next.name).toHaveText(HOTEL);
    await expect(next.figures).toHaveText(/^86 km\s+about 10:35/);
    await expect(next.estimate).toBeHidden();
    await expect(buttons.straightToEnd).toBeHidden();
    await expect(title).toBeFocused();
    await expect.poll(() => stored().skippedStops).toEqual([firstStop.id, secondStop.id]);
    // The plan of the day stays what it was.
    expect(stored().stops).toEqual(dayOf(WEEKEND, 2).stops);

    await buttons.putStopsBack.click();
    await expect(next.name).toHaveText(HAUT_BARR);
    await expect.poll(() => stored().skippedStops ?? []).toEqual([]);
  });

  roadTest('ends here if the rider wants it to', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { buttons, message, title } = on(page).today.locators;
    await buttons.endHere.click();
    await expect(title).toBeFocused();
    await expect(message).toHaveText('Last day of the trip');
    await expect(buttons.endHere).toBeHidden();
    await expect.poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 3).skipped).toBe(true);
    await on(page).main.do.undo();
    await expect(message).toBeHidden();
  });

  roadTest('shows the plan of what is tapped on the map', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { today, trip, tripMap } = on(page);
    await expect(today.locators.next.name).toBeVisible();
    await tripMap.locators.hotels.first().click();
    await expect(today()).toBeHidden();
    await expect(trip.locators.nights.first()).toBeVisible();
  });
});

roadTest('without a network the way is estimated', async ({ network, on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { buttons, next } = on(page).today.locators;
  await expect(next.name).toHaveText(HAUT_BARR);
  await network.hang();
  await buttons.straightToEnd.click();
  await expect(next.name).toHaveText(HOTEL);
  await expect(next.estimate).toHaveText('Estimated from the straight line.');
  await expect(next.figures).toHaveText(/^\d+ km\s+about \d\d:\d\d/);
  await network.restore();
  await expect(next.estimate).toBeHidden();
  await expect(next.figures).toHaveText(/^86 km/);
});

roadTest('each day of a trip has its own picture', async ({ on, page, weatherApi }) => {
  const { a11y, today } = on(page);
  const { buttons, hotel, message, next, title } = today.locators;

  await weatherApi.setClock('2090-06-02T08:00:00+02:00');
  await page.goto(`/#/collection/${WEEKEND.id}`);
  await expect(title).toHaveText('Today: day 1 of 3');
  await expect(hotel.checkIn).toHaveText('Check-in from 15:00 to 21:00');
  await expect(hotel.arrival).toHaveText(/^You arrive at about 11:57, .+ before check-in\.$/);
  await expect(hotel.call).toHaveAttribute('href', 'tel:+33000000000');
  await expect(hotel.call).toHaveAccessibleName('Call Hotel at the Gate');

  await roadTest.step('a day of rest', async () => {
    await weatherApi.setClock('2090-06-03T08:00:00+02:00');
    await page.goto(`/?rest#/collection/${REST_DAY.id}`);
    await expect(message).toHaveText('Rest day. Nowhere to ride today.');
    await expect(next.root).toBeHidden();
    await expect(buttons.navigate).toBeHidden();
    await expect(hotel.name).toHaveText('Hotel at the Gate');
    await a11y.check('today, a day of rest');
  });

  await roadTest.step('a night that is still open', async () => {
    await page.goto(`/?open#/collection/${OPEN_NIGHT.id}`);
    await expect(message).toHaveText('You have not chosen where you sleep tonight.');
    await expect(hotel.root).toBeHidden();
    await expect(buttons.straightToEnd).toBeHidden();
  });
});

roadTest('so have its last day and the time around it', async ({ on, page, weatherApi }) => {
  const { buttons, message, stops, title } = on(page).today.locators;

  await roadTest.step('the last day, also after midnight', async () => {
    await weatherApi.setClock('2090-06-05T03:30:00+02:00');
    await page.goto(`/?last#/collection/${WEEKEND.id}`);
    await expect(title).toHaveText('Today: day 3 of 3');
    await expect(message).toHaveText('Last day of the trip');
    await expect(buttons.straightToEnd).toHaveText('Straight to the end');
    await expect(buttons.endHere).toBeHidden();
  });

  await roadTest.step('over, and only by a link', async () => {
    await weatherApi.setClock('2090-06-05T04:00:00+02:00');
    await page.goto(`/?over#/collection/${WEEKEND.id}/today`);
    await expect(message).toHaveText('This trip is over.');
    await expect(stops).toHaveCount(0);
    await page.goto(`/?plan#/collection/${WEEKEND.id}`);
    await expect(on(page).trip.day(1)).toBeVisible();
    await expect(buttons.showToday).toBeHidden();
  });

  await roadTest.step('not yet begun', async () => {
    await weatherApi.setClock('2090-05-30T08:00:00+02:00');
    await page.goto(`/?before#/collection/${WEEKEND.id}/today`);
    await expect(message).toHaveText('It starts in 3 days.');
  });
});

roadTest.describe('navigating', () => {
  roadTest('in Google Maps, and the choice is remembered', async ({ on, openedMaps, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, today } = on(page);
    const { buttons, navigation } = today.locators;
    await buttons.navigate.click();
    await expect(navigation.hint).toHaveText(
      'Google Maps chooses its own roads. The GPX file has yours.',
    );
    await expect(navigation.apple).toBeHidden();
    await a11y.check('navigate');
    const opensTab = page.context().waitForEvent('page');
    await navigation.google.click();
    await (await opensTab).close();
    await expect.poll(() => openedMaps).toHaveLength(1);
    const { searchParams } = new URL(openedMaps[0]);
    expect(searchParams.get('waypoints')?.split('|')).toHaveLength(2);
    expect(searchParams.get('avoid')).toBe('highways');
    await expect(navigation.root).toBeHidden();

    await page.reload();
    await expect(buttons.navigateLink).toHaveText(/Navigate\s+Google Maps/);
    await expect(buttons.navigateLink).toHaveAttribute('rel', 'noopener');
    await buttons.changeNavigation.click();
    // Said once is enough.
    await expect(navigation.hint).toBeEmpty();
    const downloads = page.waitForEvent('download');
    await navigation.gpx.click();
    expect((await downloads).suggestedFilename()).toMatch(/\.gpx$/);
    await expect(buttons.navigate).toHaveText(/Navigate\s+GPX file/);
    await expect(buttons.navigateLink).toBeHidden();
    await expect(buttons.changeNavigation).toBeFocused();
  });

  roadTest.describe('on an iPhone', () => {
    roadTest.use({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15',
    });

    roadTest('also in Apple Maps', async ({ on, openedMaps, page }) => {
      await openTrip(page, { on, trip: WEEKEND });
      const { navigation, buttons } = on(page).today.locators;
      await buttons.navigate.click();
      await expect(navigation.hint).toHaveText(
        'Both apps choose their own roads. The GPX file has yours.',
      );
      const opensTab = page.context().waitForEvent('page');
      await navigation.apple.click();
      await (await opensTab).close();
      await expect.poll(() => openedMaps).toEqual([expect.stringMatching(/maps\.apple\.com/)]);
      await expect(buttons.navigateLink).toHaveText(/Apple Maps/);
      await expect(buttons.navigateLink).toBeFocused();
    });
  });
});

roadTest('rain and a closed road are said in time', async ({ on, page, weatherApi }) => {
  await weatherApi.setClock('2090-06-02T08:00:00+02:00');
  weatherApi.show(rainBetween({ from: 9, to: 11, date: '2090-06-02' }));
  weatherApi.closures.show(PASS_CLOSED);
  await openTrip(page, { on, trip: OVER_A_PASS });
  const { a11y, tripMap, today } = on(page);
  const { warnings } = today.locators;
  await expect(warnings).toContainText('Rain on your way');
  await expect(warnings).toContainText('Road closed (OpenStreetMap)');
  await a11y.check('today with warnings');

  weatherApi.closures.show({ closed: false });
  await warnings.getByTestId('trip-go-round').click();
  await expect(tripMap.locators.closures).toHaveCount(1);
  await expect(warnings).not.toContainText('Road closed');

  // Whoever is under way cannot leave later.
  await expect(warnings.getByRole('button', { name: /^Leave at/ })).toBeVisible();
  await today.locators.stops.first().getByRole('checkbox').check();
  await expect(warnings.getByRole('button', { name: /^Leave at/ })).toBeHidden();
  // Over the pass before it was to begin, they arrive before the rain.
  await expect(warnings).toContainText('It looks dry on your way');
});

roadTest.describe('where the rider is', () => {
  roadTest('is shown on this page, and big for an emergency', async ({ on, page }) => {
    const sent: string[] = [];
    page.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''}`));
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, today } = on(page);
    const { buttons, emergency, position } = today.locators;
    await expect(position).toBeEmpty();
    await buttons.findPosition.click();
    await expect(position).toHaveText('48.88000, 7.64000 · Accurate to about 12 m');

    await buttons.emergency.click();
    await expect(emergency.call).toHaveAttribute('href', 'tel:112');
    await expect(emergency.position).toContainText('48.88000, 7.64000');
    await expect(emergency.breakdown).toBeHidden();
    await a11y.check('emergency');
    await emergency.close.click();
    expect(sent.filter((request) => /48\.88|7\.64/.test(request))).toEqual([]);

    // It is forgotten as soon as Today is left.
    await today.do.showPlan();
    await today.do.showToday();
    await expect(position).toBeEmpty();
  });

  roadTest('is told by a message', async ({ on, page }) => {
    // Playwright has no share sheet.
    await page.addInitScript(`
      window.shared = [];
      navigator.share = async ({ text }) => { window.shared.push(text); };
    `);
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, today } = on(page);
    const { buttons, telling } = today.locators;
    await buttons.tell.click();
    await a11y.check('tell someone');
    // The arrival goes without it.
    await expect(telling.root).toContainText('You choose who gets it.');
    await telling.arrival.click();
    await telling.position.click();
    await expect
      .poll(() => page.evaluate('window.shared'))
      .toEqual([
        'I am on my way to Hotel on the Canal and will arrive at about 11:58.',
        'I am here: https://www.openstreetmap.org/?mlat=48.88000&mlon=7.64000#map=15/48.88000/7.64000',
      ]);
  });

  roadTest('is copied where nothing can be shared', async ({ on, page }) => {
    await page.addInitScript(`
      navigator.share = undefined;
      const answers = [() => Promise.resolve(), () => Promise.reject(new Error('refused'))];
      navigator.clipboard.writeText = () => answers.shift()();
    `);
    await openTrip(page, { on, trip: WEEKEND });
    const { buttons, telling } = on(page).today.locators;
    await buttons.tell.click();
    await telling.arrival.click();
    await expect(telling.status).toHaveText('Copied. Paste it into a message.');
    await expect(telling.message).toBeHidden();
    await telling.arrival.click();
    await expect(telling.status).toHaveText('This could be neither shared nor copied.');
    await expect(telling.message).toContainText('I am on my way');
  });

  roadTest.describe('at the hotel', () => {
    const { lat: latitude, lon: longitude } = WEEKEND.stays[0];
    roadTest.use({ geolocation: { latitude, longitude, accuracy: 12 } });

    roadTest('is not hidden below its sign', async ({ on, page }) => {
      await openTrip(page, { on, trip: WEEKEND });
      const { today, tripMap } = on(page);
      await today.locators.buttons.findPosition.click();
      await expect(today.locators.position).toContainText('49.03700, 7.94600');
      const across = await luminancesAcross(tripMap.pinNamed('Hotel at the Gate'), { margin: 0 });
      const middle = across.slice(across.length / 2 - 4, across.length / 2 + 4);
      // One colour, where the sign has a white bed on black.
      expect(contrastOf(Math.max(...middle), Math.min(...middle))).toBeLessThan(1.1);
    });
  });

  roadTest.describe('and the browser does not say', () => {
    roadTest.use({ permissions: [] });

    roadTest('is explained in plain words', async ({ on, page }) => {
      await openTrip(page, { on, trip: WEEKEND });
      const { buttons, emergency, position, telling } = on(page).today.locators;
      const REFUSED = /^Your browser does not share your position\./;
      await buttons.findPosition.click();
      await expect(position).toHaveText(REFUSED);
      await buttons.tell.click();
      await telling.position.click();
      await expect(telling.status).toHaveText(REFUSED);
      await page.keyboard.press('Escape');
      await buttons.emergency.click();
      await emergency.findPosition.click();
      await expect(emergency.position).toHaveText(REFUSED);
    });
  });
});

roadTest('the numbers of the rider stay on this device', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { today } = on(page);
  const { emergency } = today.locators;
  await today.do.saveNumbers({ breakdown: 'ask Ben', insurance: '' });
  await expect(emergency.error).toHaveText('This is not a phone number.');
  await emergency.close.click();
  await today.do.saveNumbers({ breakdown: '+49 (0)00 00 00', insurance: '' });
  await expect(emergency.breakdown).toHaveAttribute('href', 'tel:+49000000');
  await expect(emergency.insurance).toHaveCount(0);

  await page.reload();
  await today.locators.buttons.emergency.click();
  await expect(emergency.breakdown).toHaveText(/Breakdown service\s+\+49 \(0\)00 00 00/);
});

roadTest.describe('on the narrowest phone', () => {
  roadTest.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  roadTest('all is there, and large enough for a glove', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { today } = on(page);
    const { buttons, stops } = today.locators;
    await expect(stops).toHaveCount(2);
    const heights = async (controls: (typeof stops)[]) =>
      Math.min(...(await Promise.all(controls.map(async (it) => (await boxOf(it)).height))));
    const main = [buttons.navigate, buttons.straightToEnd, today.stop(HAUT_BARR).skip];
    const more = [buttons.findPosition, buttons.tell, buttons.endHere];
    expect(await heights([...main, ...more])).toBeGreaterThanOrEqual(56);
    expect(await heights([buttons.showPlan, buttons.emergency])).toBeGreaterThanOrEqual(44);
    const { width } = await boxOf(today());
    expect(await today().evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(width);
  });
});

for (const { phone, width, height } of [
  { phone: 'that is small', width: 360, height: 640 },
  { phone: 'with a bar in its browser', width: 390, height: 664 },
  { phone: 'without one', width: 390, height: 844 },
]) {
  roadTest.describe(`on a phone ${phone}`, () => {
    roadTest.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    roadTest('the way on is there at once, and the day on the map', async ({ on, page }) => {
      await openTrip(page, { on, trip: WEEKEND });
      const { today, tripMap } = on(page);
      await expect(today.locators.buttons.navigate).toBeInViewport({ ratio: 1 });
      const isDayInView = async () => {
        await expect(tripMap.pinNamed(HOTEL)).toBeInViewport({ ratio: 1 });
        await expect(tripMap.pinNamed('Hotel at the Gate')).toBeInViewport({ ratio: 1 });
      };
      await isDayInView();
      // The switch stays under the finger: the map is as high above the plan.
      const { y } = await boxOf(today.locators.buttons.showToday);
      await today.do.showPlan();
      expect((await boxOf(today.locators.buttons.showToday)).y).toBeCloseTo(y, 0);
      await today.do.showToday();
      await expect(today.locators.buttons.showToday).toBeInViewport({ ratio: 1 });
      expect(await takesEveryTap(today.locators.buttons.showToday)).toBe(true);
      await isDayInView();
    });
  });
}
