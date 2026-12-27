// What an open collection has of a look back, and the rule that fills it.
import { hasConditions } from '../lib/collectionRule.js';
import { lookBackOfCollection } from '../lib/lookBack.js';
import { hideElement } from './dom.js';
import * as dom from './collectionDom.js';
import { markRow } from './collectionRides.js';
import { heldCollection } from './collectionSaving.js';
import { isPicturable, shareItems } from './collectionShare.js';
import { leaveLookBack, showLookBack } from './lookBack.js';
import { lazily } from './screens.js';
import { state } from './state.js';

const loadRuleBox = lazily(() => import('./ruleBox.js'));

/**
 * Its cover, actions, records and heights; what is still planned is only on the picture to share.
 *
 * @param {{ view: ReturnType<typeof import('./collectionSaving.js').viewOf>, onSelect: (itemId: string) => void }} shown
 */
export function renderLookBack({ view, onSelect }) {
  const { items, collection, highlights } = view;
  const picturable = items.filter(isPicturable);
  showLookBack({
    lookBack: lookBackOfCollection(view),
    panel: dom.collectionPanel,
    onSelect,
    markPart: markRow,
    ...(picturable.length > 0 && {
      onShare: () => shareItems({ items: picturable, title: collection.name, highlights }),
    }),
  });
}

/** For the panel while it closes or loads. */
export const forgetLookBack = () => leaveLookBack(dom.collectionPanel);

/** A collection that is filled by a rule says so, and takes in what fits by now. @param {string} collectionId */
export async function renderRule(collectionId) {
  if (!hasConditions(heldCollection(collectionId).queue.status().document.rule)) {
    hideElement(dom.collectionRule);
    return;
  }
  const { showRule } = await loadRuleBox();
  const isStillOpen = state.openCollectionId === collectionId && heldCollection(collectionId);
  if (isStillOpen) showRule({ collectionId });
}
