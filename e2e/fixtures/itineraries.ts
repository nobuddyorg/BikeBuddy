// Two answers of an assistant to the question the app offers, and what the search finds for each name.
import type { Page } from '@playwright/test';
import { json } from './api-mocks';
import { placesAnswer } from './api-responses';
import { PLACES_URL, type Lookup } from './planner-journeys';

interface Answer {
  text: string;
  /** Name, latitude and longitude of what is found, by the name as it stands in the text. */
  places: Record<string, [string, number, number][]>;
}

export const ENGLISH_ANSWER: Answer = {
  text: `"Trip: Black Forest & Vosges – Castles, Curves and Mountain Passes

Day 1: Limburg an der Lahn, DE > Bad Dürkheim, DE > Wissembourg, FR

Day 2: Wissembourg, FR > Château du Haut-Barr, FR > Mont Sainte-Odile, FR > Château du Haut-Koenigsbourg, FR > Munster, FR

Day 3: Rest in Munster, FR

Day 4: Munster, FR > Col de la Schlucht, FR > Le Markstein, FR > Grand Ballon, FR > Todtnau, DE

Day 5: Todtnau, DE > Schluchsee, DE > Titisee, DE > Triberg im Schwarzwald, DE > Baden-Baden, DE

Day 6: Baden-Baden, DE > Mummelsee, DE > Bad Herrenalb, DE > Heidelberg, DE > Limburg an der Lahn, DE"
`,
  places: {
    'Limburg an der Lahn, DE': [['Limburg an der Lahn', 50.3836, 8.0503]],
    'Bad Dürkheim, DE': [['Bad Dürkheim', 49.4632944, 8.1705063]],
    'Wissembourg, FR': [['Wissembourg', 49.0365935, 7.9445109]],
    'Château du Haut-Barr, FR': [['Haut-Barr Castle, Saverne', 48.724726, 7.3382804]],
    'Mont Sainte-Odile, FR': [['Mont Sainte-Odile, Ottrott', 48.437458, 7.4044908]],
    'Château du Haut-Koenigsbourg, FR': [
      ['Château du Haut-Kœnigsbourg, Orschwiller', 48.249382, 7.3439412],
      ['Château du Haut-Kœnigsbourg, Orschwiller', 48.2494725, 7.3438367],
    ],
    'Munster, FR': [
      ['Munster', 48.9154719, 6.9037077],
      ['Munster', 48.0408618, 7.1371568],
    ],
    'Col de la Schlucht, FR': [['Col de la Schlucht, Le Valtin', 48.0641653, 7.0226628]],
    'Le Markstein, FR': [['Le Markstein, Fellering', 47.9233312, 7.0318064]],
    'Grand Ballon, FR': [['Grand Ballon, Goldbach-Altenbach', 47.9008362, 7.0983962]],
    'Todtnau, DE': [
      ['Todtnau', 47.8303378, 7.9452378],
      ['Todtnau (Kernstadt)', 47.8303378, 7.9452378],
    ],
    'Schluchsee, DE': [
      ['Schluchsee', 47.8185928, 8.177035],
      ['Schluchsee (Ort)', 47.8185928, 8.177035],
    ],
    'Titisee, DE': [
      ['Titisee, Titisee-Neustadt', 47.8932083, 8.1462357],
      ['Titisee', 47.903354, 8.1555716],
      ['Titisee-Neustadt', 47.9173421, 8.1735161],
    ],
    'Triberg im Schwarzwald, DE': [
      ['Triberg im Schwarzwald', 48.1298016, 8.232271],
      ['Triberg (Kernstadt)', 48.1298016, 8.232271],
    ],
    'Baden-Baden, DE': [['Baden-Baden', 48.7610716, 8.239959]],
    'Mummelsee, DE': [
      ['Mummelsee, Seebach', 48.5978559, 8.2009701],
      ['Mummelsee, Neustrelitz', 53.2745927, 13.1169779],
      ['Mummelsee, Hähnichen', 51.3732484, 14.8218344],
      ['Mummelsee, Wittenberg', 51.8918828, 12.6128774],
      ['Mummelsee, Ludwigswinkel', 49.0967064, 7.6302921],
    ],
    'Bad Herrenalb, DE': [['Bad Herrenalb', 48.7990507, 8.4382557]],
    'Heidelberg, DE': [['Heidelberg', 49.4093582, 8.694724]],
  },
};

export const GERMAN_ANSWER: Answer = {
  text: `**Reise: Schwarzwald und Vogesen**

Tag 1: Limburg an der Lahn, DE > Johanniskreuz, DE > Weißenburg, FR
Tag 2: Weißenburg, FR > Odilienberg, FR > Hohkönigsburg, FR > Kolmar, FR
Tag 3: Ruhetag in Kolmar, FR
Tag 4: Kolmar, FR > Schluchtpass, FR > Großer Belchen, FR > Feldberg, DE > Titisee-Neustadt, DE
Tag 5: Titisee-Neustadt, DE > Triberg, DE > Schwarzwaldhochstraße, DE > Baden-Baden, DE
Tag 6: Baden-Baden, DE > Heidelberg, DE > Limburg an der Lahn, DE
`,
  places: {
    'Limburg an der Lahn, DE': [['Limburg an der Lahn', 50.3836, 8.0503]],
    'Johanniskreuz, DE': [['Johanniskreuz, Trippstadt', 49.336707, 7.8253996]],
    'Weißenburg, FR': [['Weißenburg', 49.0365935, 7.9445109]],
    'Odilienberg, FR': [['Sankt Odilienberg, Ottrott', 48.437458, 7.4044908]],
    'Hohkönigsburg, FR': [['Hohkönigsburg, Orschweiler', 48.249382, 7.3439412]],
    'Kolmar, FR': [['Colmar', 48.0777517, 7.3579641]],
    'Schluchtpass, FR': [['Schluchtpass, Le Valtin', 48.0641653, 7.0226628]],
    'Großer Belchen, FR': [['Großer Belchen, Goldbach-Altenbach', 47.9008362, 7.0983962]],
    'Feldberg, DE': [
      ['Feldberg (Schwarzwald)', 47.8561435, 8.1108739],
      ['Feldberg, Feldberg (Ort)', 47.8739912, 8.0046735],
      ['Feldberg', 53.3307404, 13.4338941],
      ['Feldberg, Todtnau', 47.865015, 8.0028123],
      ['Feldberg, Brilon', 51.4145892, 8.6289044],
    ],
    'Titisee-Neustadt, DE': [['Titisee-Neustadt', 47.9116305, 8.2139019]],
    'Triberg, DE': [
      ['Triberg im Schwarzwald', 48.1298016, 8.232271],
      ['Triberg (Kernstadt)', 48.1298016, 8.232271],
      ['Triberg, Bräunlingen', 47.9379893, 8.4286064],
    ],
    'Schwarzwaldhochstraße, DE': [
      ['Schwarzwaldhochstraße, Bühl', 48.6644659, 8.2368509],
      ['Schwarzwaldhochstraße, Baden-Baden', 48.6726931, 8.2339428],
      ['Schwarzwaldhochstraße, Baiersbronn', 48.5422273, 8.2168349],
    ],
    'Baden-Baden, DE': [['Baden-Baden', 48.7610716, 8.239959]],
    'Heidelberg, DE': [['Heidelberg', 49.4093582, 8.694724]],
  },
};

/** Answers each name as the search did, and keeps what was asked. */
export async function answerPlacesOf(page: Page, { places }: Answer) {
  const asked: string[] = [];
  await page.route(PLACES_URL, (route) => {
    const { text = '' } = route.request().postDataJSON() as Lookup;
    asked.push(text);
    const found = (places[text] ?? []).map(([name, lat, lon]) => ({
      name,
      detail: `Near ${lat}`,
      lat,
      lon,
    }));
    return json(route, { body: placesAnswer(found) });
  });
  return asked;
}
