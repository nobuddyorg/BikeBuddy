// "A year ago today": one line on top of the rides, on such a day. Its styles load when there is one.
import { onThisDay } from '../lib/onThisDay.js';
import { yearWords } from '../lib/yearWords.js';
import { readList, writeList } from './deviceList.js';
import {
  hideYearAgoButton,
  isHidden,
  setVisible,
  tourList,
  yearAgo,
  yearAgoButton,
} from './dom.js';
import { focusRowAt } from './listFocus.js';
import { TOURS_CHANGED, whenAnnounced } from './events.js';
import * as i18n from './i18n.js';
import { localToday } from './localToday.js';
import { YEAR_AGO_HIDDEN_KEY } from './offlineStore.js';
import { state } from './state.js';
import { loadStyles } from './styles.js';
import { selectTour } from './tourPanel.js';

let openedWithTap = '';

/** Called once the rides are there. */
export async function renderYearAgo() {
  const today = localToday();
  const isPutAway = readList(YEAR_AGO_HIDDEN_KEY).includes(today);
  const [found] = isPutAway ? [] : onThisDay({ tours: state.tours, today });
  if (found) {
    await loadStyles('year');
    const { years, tourIds } = found;
    const words = yearWords({ t: i18n.t, locale: i18n.intlLocale() });
    const names = tourIds.map((tourId) => state.tours.find(({ id }) => id === tourId)?.name);
    [openedWithTap] = tourIds;
    yearAgoButton.textContent = words.ago({ years, names: names.filter(Boolean) });
  }
  setVisible(yearAgo, found !== undefined);
}

function putAway() {
  writeList(YEAR_AGO_HIDDEN_KEY, [localToday()]);
  setVisible(yearAgo, false);
  focusRowAt(tourList, 0);
}

yearAgoButton.addEventListener('click', () => selectTour(openedWithTap));
hideYearAgoButton.addEventListener('click', putAway);
// The ride it names may have been deleted or have another name.
whenAnnounced(TOURS_CHANGED, () => {
  if (!isHidden(yearAgo)) renderYearAgo();
});
