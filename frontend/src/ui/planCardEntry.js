import { isMobileLayout } from './map.js';
import { openPlan } from './plannerEntry.js';
import { lazily, openOnTap } from './screens.js';

export const loadPlanCard = lazily(() => import('./planCard.js'));

/** Shows a saved plan on its card, on a phone in the planner. @param {string} planId */
export const showPlan = (planId) =>
  isMobileLayout()
    ? openPlan(planId)
    : openOnTap({
        name: 'plan',
        load: loadPlanCard,
        open: ({ openPlanCard }) => openPlanCard(planId),
      });
