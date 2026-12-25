// @ts-check

export function centeredLeft({ containerLeft, containerWidth, elementWidth, minimumLeft }) {
  return Math.max(minimumLeft, containerLeft + (containerWidth - elementWidth) / 2);
}

// Below its button, or as far up as a low window needs to show all of it.
export function menuTop({ buttonBottom, offset, menuHeight, viewportHeight, edgeMargin }) {
  return Math.min(buttonBottom + offset, viewportHeight - menuHeight - edgeMargin);
}

/**
 * A menu at a button or at a spot on the map: below it, above it where that has no room, and in any
 * case whole.
 *
 * @param {{
 *   anchor: { top: number, right: number, bottom: number },
 *   menu: { width: number, height: number },
 *   viewport: { top: number, width: number, height: number },
 *   offset: number, margin: number,
 * }} place `viewport.top` is where the page's fixed bar ends, which would cover the menu
 */
export function menuPlace({ anchor, menu, viewport, offset, margin }) {
  const below = anchor.bottom + offset;
  const fitsBelow = below + menu.height + margin <= viewport.height;
  const top = fitsBelow ? below : anchor.top - offset - menu.height;
  return {
    top: Math.max(viewport.top + margin, top),
    left: Math.max(margin, Math.min(anchor.right, viewport.width - margin) - menu.width),
  };
}

// A dialog's first focusable is its close button; focus starts on the control after it.
export function initialFocusIndex(focusableCount) {
  return focusableCount > 1 ? 1 : 0;
}

// Beside an open tour, a phone's map collapses into that tour's preview, not to the list; an open
// collection has its map above it.
export function mapExpandTransition({ expanded, tourOpen, collectionOpen, mobile }) {
  return {
    intoDetail: !expanded && tourOpen && mobile,
    showFab: !expanded && !tourOpen && !collectionOpen,
  };
}

// Names what the button does next: the expanded phone map closes, the desktop one restores panels.
export function mapExpandControl({ expanded, mobile }) {
  if (!expanded) return { icon: 'expand', labelKey: 'map.expandAria' };
  return { icon: 'collapse', labelKey: mobile ? 'map.closeAria' : 'map.restoreTitle' };
}
