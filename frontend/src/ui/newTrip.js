// A new trip, in the place of the list: two questions, or one of the ways from something that is there.
import * as i18n from './i18n.js';
import { hideElement, setVisible } from './dom.js';
import { newTripButton } from './collectionDom.js';
import * as dom from './newTripDom.js';
import { createPanelFrame } from './panelFrame.js';
import { createPlaceField } from './placeField.js';
import { openTripFromGpx, openTripFromPlans } from './tripImportDialog.js';
import { openTripFromText } from './tripFromText.js';

const t = i18n.t;

// Its address, which opens nothing: a page that is loaded again shows the list.
const ADDRESS = 'new';

let search;

const frame = createPanelFrame({
  panel: dom.newTripPanel,
  title: dom.newTripTitle,
  onLeave: () => search.clear(),
  focusRow: () => newTripButton.focus(),
});

function askForStart() {
  dom.newTripQuestion.textContent = t('trip.whereStart');
  hideElement(dom.newTripChosenStart);
  setVisible(dom.newTripSources, true);
}

/**
 * Still to come: the start from the search, the map or the rider's place, the end of the first day, and
 * the trip made of both (lib/tripOperations.js, newTrip). Then `openCollection` shows it.
 */
export function openNewTrip() {
  askForStart();
  frame.show(ADDRESS);
}

export function setup() {
  search = createPlaceField({
    container: dom.newTripSearch,
    label: t('planner.searchLabel'),
    onPick: () => {},
  });
  dom.closeNewTripButton.addEventListener('click', frame.close);
  dom.newTripPlansButton.addEventListener('click', openTripFromPlans);
  dom.newTripGpxButton.addEventListener('click', openTripFromGpx);
  dom.newTripTextButton.addEventListener('click', openTripFromText);
}
