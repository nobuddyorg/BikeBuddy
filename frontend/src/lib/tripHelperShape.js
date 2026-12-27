// @ts-check

import { isSafeLink } from './safeLink.js';
import { list, number, oneOf, shape, text, whole, written } from './shapes.js';
import {
  MAX_COST_LINES,
  MAX_LIST_ITEMS,
  MAX_LITRES_PER_100_KM,
  MAX_NAME_LENGTH,
  MAX_PAPERS,
  MAX_PEOPLE,
} from './tripLimits.js';

// What the API takes as the list, the costs and the papers of a trip
// (functions/src/lib/tripHelperSchema.js).

const id = text(36, 1);
const flag = oneOf(true);
const title = text(MAX_NAME_LENGTH);
const named = text(MAX_NAME_LENGTH, 1);

export const money = shape({
  amount: number(0, 1_000_000),
  currency: written(/^[A-Z]{3}$/),
});

export const isList = list(
  shape({ id, text: named, group: title }, { done: flag }),
  MAX_LIST_ITEMS,
);

export const isCosts = shape(
  {
    lines: list(
      shape({ id, name: title }, { stayId: id, isFuel: flag, planned: money, paid: money }),
      MAX_COST_LINES,
    ),
  },
  {
    people: whole(1, MAX_PEOPLE),
    litresPer100Km: number(0, MAX_LITRES_PER_100_KM),
    pricePerLitre: money,
  },
);

export const isPapers = list(
  shape({
    id,
    name: named,
    url: (/** @type {any} */ value) => typeof value === 'string' && isSafeLink(value),
  }),
  MAX_PAPERS,
);
