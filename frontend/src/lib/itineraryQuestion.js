// @ts-check

/** @typedef {(key: string, params?: Record<string, string | number>) => string} Translate */
/**
 * @typedef {{
 *   start: string, destination: string, days: number, kmPerDay: number, motorwayKm: number, wishes: string,
 * }} Wish `destination` is '' for a trip that ends where it starts
 */

/** @param {string} text */
const onOneLine = (text) => text.trim().replace(/\s+/g, ' ');

/**
 * The question to copy into any assistant, in the rider's language. It asks for the layout that
 * readItinerary reads, whatever the language.
 *
 * @param {Wish} wish
 * @param {Translate} translate with the texts of `itinerary.question`
 */
export function itineraryQuestion(wish, translate) {
  const { days, kmPerDay, motorwayKm } = wish;
  const [start, destination, wishes] = [wish.start, wish.destination, wish.wishes].map(onOneLine);
  const say = (
    /** @type {string} */ part,
    /** @type {Record<string, string | number>} */ params = {},
  ) => translate(`itinerary.question.${part}`, params);
  return [
    say('task'),
    destination ? say('oneWay', { start, destination }) : say('roundTrip', { start }),
    say('length', { days, km: kmPerDay }),
    motorwayKm > 0 ? say('motorway', { km: motorwayKm }) : say('noMotorway'),
    ...(wishes ? [say('wishes', { wishes })] : []),
    '',
    say('layout'),
    say('exampleName'),
    say('exampleStart'),
    say('exampleNext'),
    say('exampleRest'),
    '',
    say('rules'),
  ].join('\n');
}
