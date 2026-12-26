// @ts-check

// What day plans are written with, in all seven languages at once: an assistant may answer in another
// one than the app's. Folded (foldText), parted by '|'.

export const TRIP = 'trip name|trip|reise|viaje|voyage|viaggio|reis|viagem|tour';
export const DAY = 'days?|tage?|dias?|jours?|giorn[oi]|dag|dagen';

export const REST =
  'rest days?|rest|day off|ruhetage?|ruhe|pausentag|pause|dias? de descanso|descanso|jours? de repos|journee de repos|repos|giorn[oi] di riposo|riposo|rustdag|rustdagen|rust';
/** Between a rest and its place. */
export const AT = 'in|at|en|a|au|em|bei';

export const FROM = 'from|von|desde|de|depuis|da|van';
export const TO = 'to|nach|hasta|verso|naar|ate';
/** Of the Romance languages; without another word of a route it can belong to a name. */
export const TO_WITH_FROM = 'a';
export const VIA = 'via|uber|por|par|per|passando per|passando por|en passant par|over';
export const AND = 'and|und|y|et|e|en';
/** Between the first and the last of several days. */
export const TO_DAY = `to|bis|al?|au|tot|&|${AND}`;
