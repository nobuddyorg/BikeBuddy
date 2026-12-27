// @ts-check

// Signed out, loading, error, empty and the list are mutually exclusive sidebar states.
export function sidebarViewState({ signedIn, loadingTours, toursLoadFailed, tourCount }) {
  const loading = signedIn && loadingTours;
  const failed = signedIn && !loading && toursLoadFailed;
  const settled = signedIn && !loading && !failed;
  return {
    signedIn,
    loading,
    failed,
    empty: settled && tourCount === 0,
    hasTours: settled && tourCount > 0,
  };
}

/** @typedef {'planned' | 'done'} SidebarTab */

/** @type {SidebarTab} */
export const DEFAULT_TAB = 'done';

// With two tabs, either arrow leads to the other one.
/** @param {SidebarTab} tab @returns {SidebarTab} */
const otherTab = (tab) => (tab === 'planned' ? 'done' : 'planned');

/** @type {Map<string, (tab: SidebarTab) => SidebarTab>} */
const TAB_MOVES = new Map([
  ['ArrowLeft', otherTab],
  ['ArrowRight', otherTab],
  ['Home', () => 'planned'],
  ['End', () => 'done'],
]);

/**
 * Where a key moves to from this tab (WAI-ARIA tabs pattern); '' for a key that is not the tabs'
 * own, such as Alt+ArrowLeft, which is the browser's Back.
 *
 * @param {SidebarTab} tab
 * @param {{ key: string, altKey: boolean, ctrlKey: boolean, metaKey: boolean, shiftKey: boolean }} press
 * @returns {SidebarTab | ''}
 */
export function tabAfterKey(tab, { key, altKey, ctrlKey, metaKey, shiftKey }) {
  const move = TAB_MOVES.get(key);
  if (!move || altKey || ctrlKey || metaKey || shiftKey) return '';
  return move(tab);
}

/**
 * What the planned tab shows beside the plans it has. Until a first answer their number is not
 * known, and after a failed reload the plans from before stay.
 *
 * @param {{ plansLoaded: boolean, plansLoadFailed: boolean, planCount: number }} plans
 */
export function plansViewState({ plansLoaded, plansLoadFailed, planCount }) {
  const none = planCount === 0;
  return {
    loading: !plansLoaded && !plansLoadFailed && none,
    failed: plansLoadFailed,
    empty: plansLoaded && !plansLoadFailed && none,
    countKnown: plansLoaded,
  };
}

/**
 * The rows from one to another, in the order they are shown; only the second where the first is not shown.
 *
 * @param {string[]} ids
 * @param {{ from: string, to: string }} ends
 */
export function idsBetween(ids, { from, to }) {
  if (!ids.includes(from)) return [to];
  const [first, last] = [ids.indexOf(from), ids.indexOf(to)].sort((one, other) => one - other);
  return ids.slice(first, last + 1);
}
