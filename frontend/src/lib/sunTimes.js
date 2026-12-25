// @ts-check

// The short formulas of the Astronomical Almanac, good to about a minute away from the polar circles.

const DAY_MINUTES = 24 * 60;
const DAY_MS = DAY_MINUTES * 60_000;
const NOON_OF_2000_MS = Date.UTC(2000, 0, 1, 12);
/** Upper edge of the sun, seen through the bending air. */
const RISING_DEGREES = 90.833;

const inRadians = (/** @type {number} */ degrees) => (degrees * Math.PI) / 180;
const inDegrees = (/** @type {number} */ radians) => (radians * 180) / Math.PI;
const sine = (/** @type {number} */ degrees) => Math.sin(inRadians(degrees));
const cosine = (/** @type {number} */ degrees) => Math.cos(inRadians(degrees));
/** How far the axis of the earth leans. */
const TILT = 23.439;

/** How far north the sun stands, and how many minutes a sundial is ahead. @param {number} ms */
function sunAt(ms) {
  const days = (ms - NOON_OF_2000_MS) / DAY_MS;
  const meanLongitude = 280.46 + 0.9856474 * days;
  const longitude = meanLongitude + 1.915 * sine(357.528 + 0.9856003 * days);
  const rightAscension = inDegrees(Math.atan2(cosine(TILT) * sine(longitude), cosine(longitude)));
  return {
    declination: inDegrees(Math.asin(sine(TILT) * sine(longitude))),
    // The sine and back takes whole turns out of the few degrees between the two.
    aheadMinutes: 4 * inDegrees(Math.asin(sine(meanLongitude - rightAscension))),
  };
}

/**
 * When the sun rises and sets, in minutes after local midnight. In a northern summer night it may set
 * after midnight, past 1440. Both are absent where it does not on this day.
 *
 * @param {{ lat: number, lon: number, date: string, utcOffsetMinutes: number }} place `date` is
 *   'YYYY-MM-DD', the offset that of the place on this date, 120 for summer time in Berlin
 * @returns {{ riseMinute?: number, setMinute?: number }}
 */
export function sunTimes({ lat, lon, date, utcOffsetMinutes }) {
  const midnightMs = Date.parse(`${date}T00:00:00Z`) - utcOffsetMinutes * 60_000;
  /** As if the sun stood where it is at `minute`. @param {-1 | 1} side @param {number} minute */
  const crossingBy = (side, minute) => {
    const { declination, aheadMinutes } = sunAt(midnightMs + minute * 60_000);
    const noon = DAY_MINUTES / 2 - 4 * lon - aheadMinutes + utcOffsetMinutes;
    const halfDay = inDegrees(
      Math.acos(
        (cosine(RISING_DEGREES) - sine(lat) * sine(declination)) /
          (cosine(lat) * cosine(declination)),
      ),
    );
    return noon + side * 4 * halfDay;
  };
  // It moves on while the day passes, so the time found is put in again.
  const crossing = (/** @type {-1 | 1} */ side) =>
    Math.round(crossingBy(side, crossingBy(side, crossingBy(side, 0))));
  const [riseMinute, setMinute] = [crossing(-1), crossing(1)];
  return {
    ...(Number.isFinite(riseMinute) && { riseMinute }),
    ...(Number.isFinite(setMinute) && { setMinute }),
  };
}
