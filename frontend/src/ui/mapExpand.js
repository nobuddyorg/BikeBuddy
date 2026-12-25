// The enlarged map: on a phone the only one beside the list, on a desktop without the panels.
import { mapExpandControl, mapExpandTransition } from '../lib/layout.js';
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
import { state } from './state.js';
import { renderSelectedToursRoutes } from './routes.js';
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
    restoreMapToAppLayout();
    const expanded = dom.appLayout.classList.toggle('map-expanded');
    describeMapExpandButton();
    const { intoDetail, showFab } = mapExpandTransition({
      expanded,
      tourOpen: !dom.isHidden(dom.detailPanel),
      collectionOpen: state.openCollectionId !== '',
      mobile: isMobileLayout(),
    });
    if (intoDetail) moveMapIntoDetailPanel();
    dom.setVisible(dom.mobileMapButton, showFab);
    // The pressed button is hidden or moved now; the other one is the way back.
    const showsMapButton = showFab && isMobileLayout();
    (showsMapButton ? dom.mobileMapButton : dom.mapExpandButton).focus();
    refreshMapSize();
    if (!expanded) releaseLayer(collapseMap);
    else if (isMobileLayout()) pushLayer(collapseMap);
  });

  // A turned phone changes what the button does, and may only now owe the map its Back step, which
  // comes after those of the dialogs in front of it.
  whenLayoutChanges(() => {
    describeMapExpandButton();
    if (!isPhoneMapOpen() || openLayers().includes(collapseMap)) return;
    pushLayer(collapseMap, { below: openModalCount() });
  });
  dom.mobileMapButton.addEventListener('click', () => {
    dom.mapExpandButton.click();
    // Mobile's map was display:none until now, so its last fitBounds measured a zero-size box.
    renderSelectedToursRoutes();
  });
}
