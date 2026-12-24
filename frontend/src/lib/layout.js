// @ts-check

export function centeredLeft({ containerLeft, containerWidth, elementWidth, minimumLeft }) {
  return Math.max(minimumLeft, containerLeft + (containerWidth - elementWidth) / 2);
}

// Below its button, or as far up as a low window needs to show all of it.
export function menuTop({ buttonBottom, offset, menuHeight, viewportHeight, edgeMargin }) {
  return Math.min(buttonBottom + offset, viewportHeight - menuHeight - edgeMargin);
}

// A dialog's first focusable is its close button; focus starts on the control after it.
export function initialFocusIndex(focusableCount) {
  return focusableCount > 1 ? 1 : 0;
}

// Beside an open tour, a phone's map collapses into that tour's preview, not to the list.
export function mapExpandTransition({ expanded, tourOpen, mobile }) {
  return {
    intoDetail: !expanded && tourOpen && mobile,
    showFab: !expanded && !tourOpen,
  };
}

// Names what the button does next: the expanded phone map closes, the desktop one restores panels.
export function mapExpandControl({ expanded, mobile }) {
  if (!expanded) return { icon: 'expand', labelKey: 'map.expandAria' };
  return { icon: 'collapse', labelKey: mobile ? 'map.closeAria' : 'map.restoreTitle' };
}
