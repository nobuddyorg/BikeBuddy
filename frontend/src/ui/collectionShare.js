// "Picture to share" of an open collection, or of one ride or planned route in it.
import { outlinedPlan } from '../lib/collectionItems.js';

/** Without a line a planned route cannot be on the picture. */
export const isPicturable = ({ tour, plan }) => Boolean(tour ?? plan.outline?.length);

/** On the picture a planned route is a ride that is marked as planned. */
const pictured = (item) =>
  item.plan ? { ...item, isPlanned: true, tour: outlinedPlan(item.plan) } : item;

/** @param {{ items: object[], title: string, highlights: import('../lib/collectionView.js').Highlights }} shown */
export async function shareItems({ items, title, highlights: { chosen, suggested } }) {
  const ids = items.map(({ id }) => id);
  const { openShareDialog } = await import('./shareDialog.js');
  await openShareDialog({
    title,
    rides: items.map(pictured),
    photos: [...chosen, ...suggested].filter(({ tourId }) => ids.includes(tourId)),
  });
}
