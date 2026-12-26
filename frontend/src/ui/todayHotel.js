// Where the rider sleeps tonight: until when it lets riders in, when they arrive, and its number to call.
import { checkInFit } from '../lib/bookingFit.js';
import { phoneLink } from '../lib/navigationLinks.js';
import { isUnderWay } from '../lib/todayView.js';
import { stayIdOf } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import * as dom from './todayDom.js';
import { roadWords, tripWords } from './tripSentences.js';

const t = i18n.t;

/** @param {import('./todayPanel.js').Shown} shown */
export function hotelOf({ today, known: { trip, readings } }) {
  const reading = isUnderWay(today) ? readings.get(today.dayId) : undefined;
  return reading && trip.stays.find(({ id }) => id === stayIdOf(reading.day));
}

/** @param {{ stay: import('../lib/tripDays.js').Stay, arriveMinute?: number }} arrival */
function arrivalText({ stay, arriveMinute }) {
  if (arriveMinute === undefined) return '';
  const { checkInFromMinute: fromMinute, checkInUntilMinute: untilMinute } = stay;
  return tripWords().arrival(checkInFit({ arriveMinute, fromMinute, untilMinute }), arriveMinute);
}

function showText(element, text) {
  element.textContent = text;
  setVisible(element, text !== '');
}

/** @param {import('./todayPanel.js').Shown} shown */
export function showHotel(shown) {
  const stay = hotelOf(shown);
  setVisible(dom.hotel, stay !== undefined);
  if (!stay) return;
  const place = stay.name || stay.address || t('stay.unnamed');
  dom.hotelName.textContent = place;
  showText(dom.hotelCheckIn, roadWords().checkIn(stay));
  showText(dom.hotelArrival, arrivalText({ stay, arriveMinute: shown.today.end?.arriveMinute }));
  const link = phoneLink(stay.phone ?? '');
  setVisible(dom.hotelCall, link !== '');
  if (!link) return;
  dom.hotelCall.href = link;
  dom.hotelCall.setAttribute('aria-label', t('today.callAria', { place }));
}
