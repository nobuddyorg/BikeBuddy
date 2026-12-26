// @ts-check

// What booking confirmations say, in all seven languages at once: a rider with the app in German
// books in Italy. Folded (foldText), parted by '|', the longer one first where one starts another.

/** Of a list, for an expression: not within a longer word. @param {string} words */
export const wholeWord = (words) => `(?<![a-z0-9])(?:${words})(?![a-z0-9])`;

export const CHECK_IN =
  'an-|check-in|checkin|check in|arrival|anreise|ankunft|einchecken|entrada|llegada|arrivee|arrivo|inchecken|aankomst|chegada';
export const CHECK_OUT =
  'check-out|checkout|check out|departure|abreise|auschecken|salida|depart|partenza|uitchecken|vertrek|saida|partida';

/** What follows is no longer about arriving or leaving. */
export const OTHER_SUBJECT =
  'cancel|cancellation|storno|stornierung|stornieren|cancelacion|annulation|annuler|cancellazione|annullamento|annulering|annuleren|cancelamento|price|preis|precio|prix|prezzo|prijs|preco|total|gesamt|totale|totaal|breakfast|fruhstuck|desayuno|petit-dejeuner|colazione|ontbijt|pequeno-almoco|reception|rezeption|recepcion|receptie|rececao';

// Before a time. The last words of "a partir de las" say enough.
export const FROM =
  'from|between|after|ab|von|zwischen|desde|desde las|de|de las|entre|entre las|des|dalle|dalle ore|dopo le|tra le|vanaf|van|tussen|das|entre as';
export const UNTIL =
  "until|till|by|before|than|bis|spatestens|hasta|hasta las|jusqu'a|jusqu’a|avant|fino alle|entro le|tot|uiterlijk|ate|ate as|antes das";
/** Between two times they mean "until"; before one alone, some of them mean "at". */
export const JOINING = 'to|and|und|a|a las|y|y las|et|alle|alle ore|e le|en|as|e as';

export const NIGHTS =
  'nights|night|nachte|nacht|noches|noche|nuits|nuit|notti|notte|nachten|noites|noite';
export const PHONE =
  'phone|telephone|telefon|telefonnummer|telefono|telefoon|telefoonnummer|telefone|tel';
export const ADDRESS = 'address|adresse|anschrift|direccion|indirizzo|adres|endereco|morada';
export const LODGING =
  'accommodation|property|hotel|unterkunft|alojamiento|hebergement|etablissement|struttura|alloggio|accommodatie|alojamento|propriedade';
/** How the name of a house to sleep in starts. */
export const HOUSE =
  'hotel|gasthof|gasthaus|landhotel|berghotel|pension|hostal|hostel|auberge|albergo|agriturismo|rifugio|herberg|pousada|residencial|quinta|casa rural|chambres d.hotes';

export const NOON = 'noon|midday|mittags|mediodia|midi|mezzogiorno|meio-dia';
export const MIDNIGHT = 'midnight|mitternacht|medianoche|minuit|mezzanotte|middernacht|meia-noite';

/** The twelve months, each in full and shortened. */
export const MONTHS = [
  'january|januar|janner|jan|enero|ene|janvier|janv|gennaio|gen|januari|janeiro',
  'february|februar|feber|feb|febrero|fevrier|fevr|febbraio|februari|fevereiro|fev',
  'march|mar|marz|marzo|mars|maart|mrt|marco',
  'april|apr|abril|abr|avril|avr|aprile',
  'may|mai|mayo|maggio|mag|mei|maio',
  'june|jun|juni|junio|juin|giugno|giu|junho',
  'july|jul|juli|julio|juillet|juil|luglio|lug|julho',
  'august|aug|agosto|ago|aout|augustus',
  'september|sept|sep|septiembre|septembre|settembre|set|setembro',
  'october|oct|oktober|okt|octubre|octobre|ottobre|ott|outubro|out',
  'november|nov|noviembre|novembre|novembro',
  'december|dec|dezember|dez|diciembre|dic|decembre|dicembre|dezembro',
];

/** Only English writes "June 4"; elsewhere "out" before a number can also belong to "check-out". */
export const ENGLISH_MONTHS =
  'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec';

/** Words of English alone: only an English text may write the month first. */
export const ENGLISH = 'the|your|from|until|nights?|arrival|departure|phone|address|booking';
