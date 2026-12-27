// The enlarged map, without the list or the panel beside it. A phone also has one as a place (places.js).
import { mapExpandControl } from '../lib/layout.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import {
  isMobileLayout,
  moveMapIntoDetailPanel,
  refreshMapSize,
  restoreMapToAppLayout,
  whenLayoutChanges,
} from './map.js';
import { openModalCount } from './modal.js';
import { keepFit } from './routes.js';
import { openLayers, pushLayer, releaseLayer } from './router.js';

const t = i18n.t;

const isMapExpanded = () => dom.appLayout.classList.contains('map-expanded');
export const isPhoneMapOpen = () => isMobileLayout() && isMapExpanded();

/** Brings back what the enlarged map hides, such as the panel a tour opens in. */
export function collapseMap() {
  if (isMapExpanded()) dom.mapExpandButton.click();
}

function describeMapExpandButton() {
  const { icon, labelKey } = mapExpandControl({
    expanded: isMapExpanded(),
    mobile: isMobileLayout(),
  });
  dom.mapExpandIcon.setAttribute('href', `icons.svg#${icon}`);
  dom.mapExpandButton.setAttribute('aria-label', t(labelKey));
  dom.mapExpandButton.title = t(labelKey);
}

// The expanded map hides .detail-panel, so a map previewed inside it moves out and back.
export function setupMapExpand() {
  dom.mapExpandButton.addEventListener('click', () => {
    const refit = keepFit();
    restoreMapToAppLayout();
    const expanded = dom.appLayout.classList.toggle('map-expanded');
    describeMapExpandButton();
    // Beside an open tour, a phone's map collapses into that tour's preview.
    if (!expanded && !dom.isHidden(dom.detailPanel) && isMobileLayout()) moveMapIntoDetailPanel();
    // Pressed, it may have moved.
    dom.mapExpandButton.focus();
    refit();
    refreshMapSize();
    if (!expanded) releaseLayer(collapseMap);
    else pushLayer(collapseMap);
  });

  // A turned phone changes what the button does, and may only now owe the map its Back step, which
  // comes after those of the dialogs in front of it.
  whenLayoutChanges(() => {
    describeMapExpandButton();
    if (!isPhoneMapOpen() || openLayers().includes(collapseMap)) return;
    pushLayer(collapseMap, { below: openModalCount() });
  });
}
