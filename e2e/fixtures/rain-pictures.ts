// The rain pictures of the Deutscher Wetterdienst as the browser meets them, by layer, hour and
// section. No Playwright here, as in weather-api.ts, and held to the real ones by the same contract test.
import { crc32, deflateSync } from 'node:zlib';
import { DRY, momentAt, type Weather } from './weather-api';

/** What a layer sums up, how far its newest run reaches, and at which hours it starts. */
const FORECASTS = {
  'dwd:Icon-eu_reg00625_fd_sl_TOTPREC01H': { hours: 1, reach: () => 78, runEvery: 6 },
  'dwd:Icon-eu_reg00625_fd_sl_TOTPREC03H': { hours: 3, reach: () => 120, runEvery: 6 },
  'dwd:Icon_reg025_fd_sl_TOTPREC03H': {
    hours: 3,
    reach: (runHour: number) => (runHour % 12 === 0 ? 180 : 120),
    runEvery: 6,
  },
};
const RADAR = 'dwd:Niederschlagsradar';
const RADAR_STEP_MS = 5 * 60_000;
const RADAR_AHEAD_MS = 2 * 3_600_000;
const HOUR_MS = 3_600_000;
/** How long a run takes until it is there; the real one was seen after 8.5 hours. */
const RUN_LATE_HOURS = 8;
const LONGEST_SIDE = 512;

type Colour = [number, number, number, number];
const TRANSPARENT: Colour = [255, 255, 255, 0];
/** 0.1 to 2 mm of rain in the forecasts. */
const LIGHT_RAIN: Colour = [192, 192, 192, 255];
const RADAR_RAIN: Colour = [51, 255, 255, 255];
/** "Keine Daten" of the radar. */
const NO_DATA: Colour = [126, 126, 126, 77];
const RADAR_COVERAGE = { south: 46, north: 55.8, west: 4, east: 16.6 };

const EARTH_RADIUS_METRES = 6_378_137;
const degrees = (radians: number) => (radians * 180) / Math.PI;

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const [length, checksum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

/** Pixels in a square of one colour: the weather of each pixel by itself would take seconds. */
const SQUARE = 8;

const starts = (length: number) =>
  Array.from({ length: Math.ceil(length / SQUARE) }, (_, index) => index * SQUARE);

/** A PNG of squares, each of the colour at its middle, https://www.w3.org/TR/png-3/. */
function encodePng(
  { width, height }: { width: number; height: number },
  colourAt: (x: number, y: number) => Colour,
) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // Eight bits each of red, green, blue and alpha.
  header.set([8, 6, 0, 0, 0], 8);
  const rows = starts(height).flatMap((y) => {
    const squares = starts(width).map((x) =>
      Buffer.alloc(
        4 * Math.min(SQUARE, width - x),
        Buffer.from(colourAt(x + SQUARE / 2, y + SQUARE / 2)),
      ),
    );
    const row = Buffer.concat([Buffer.alloc(1), ...squares]);
    return Array.from({ length: Math.min(SQUARE, height - y) }, () => row);
  });
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The service refuses with status 200 and XML, so an `<img>` only knows that it is no picture. */
const refused = (reason: string) => ({
  contentType: 'text/xml',
  body: Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?><ServiceExceptionReport version="1.3.0">' +
      `<ServiceException code="InvalidDimensionValue">${reason}</ServiceException>` +
      '</ServiceExceptionReport>',
  ),
});

const REQUIRED = {
  service: 'WMS',
  version: '1.3.0',
  request: 'GetMap',
  crs: 'EPSG:3857',
  format: 'image/png',
  transparent: 'true',
};

function sectionOf(query: URLSearchParams) {
  const [west, south, east, north] = (query.get('bbox') ?? '').split(',').map(Number);
  const [width, height] = ['width', 'height'].map((name) => Number(query.get(name)));
  return {
    width,
    height,
    placeAt: (x: number, y: number) => ({
      lon: degrees((west + (x / width) * (east - west)) / EARTH_RADIUS_METRES),
      lat: degrees(
        2 * Math.atan(Math.exp((north - (y / height) * (north - south)) / EARTH_RADIUS_METRES)) -
          Math.PI / 2,
      ),
    }),
  };
}

/** What a request must not look like: it would not be answered, or ask for more than is needed. */
function objection(query: URLSearchParams, { width, height }: { width: number; height: number }) {
  const wrong = Object.entries(REQUIRED).find(([name, value]) => query.get(name) !== value);
  if (wrong) return `${wrong[0]} must be ${wrong[1]}`;
  if (!(Math.max(width, height) <= LONGEST_SIDE)) return `Not over ${LONGEST_SIDE} pixels`;
  return query.has('reference_time') ? 'reference_time is ignored without dim_' : '';
}

export interface AskedPicture {
  layer: string;
  /** The end of what the picture sums up, in UTC. */
  time: string;
}

/** `nowMs` answers the time of the frozen clock. */
export function createRainApi({ nowMs }: { nowMs: () => number }) {
  let weather = DRY;
  let isDown = false;
  const asked: AskedPicture[] = [];

  /** @returns why there is no picture, or '' */
  function missing({ layer, time }: AskedPicture, run: string | null) {
    const timeMs = Date.parse(time);
    if (layer === RADAR) {
      const isThere = timeMs % RADAR_STEP_MS === 0 && timeMs <= nowMs() + RADAR_AHEAD_MS;
      return isThere ? '' : 'Could not find a match for time';
    }
    const { hours, reach, runEvery } = FORECASTS[layer as keyof typeof FORECASTS];
    const everyRunMs = runEvery * HOUR_MS;
    const newestMs = Math.floor((nowMs() - RUN_LATE_HOURS * HOUR_MS) / everyRunMs) * everyRunMs;
    const runMs = run === null ? newestMs : Date.parse(run);
    if (runMs > newestMs || runMs % everyRunMs !== 0)
      return 'Could not find a match for reference_time';
    const ahead = (timeMs - runMs) / HOUR_MS;
    const isThere =
      ahead >= hours &&
      ahead <= reach(new Date(runMs).getUTCHours()) &&
      (timeMs / HOUR_MS) % hours === 0;
    return isThere ? '' : 'Could not find a match for time';
  }

  function colourOf({ layer, time }: AskedPicture, place: { lat: number; lon: number }): Colour {
    const isRadar = layer === RADAR;
    const { south, north, west, east } = RADAR_COVERAGE;
    const { lat, lon } = place;
    if (isRadar && (lat < south || lat > north || lon < west || lon > east)) return NO_DATA;
    const endMs = Math.ceil(Date.parse(time) / HOUR_MS) * HOUR_MS;
    const { hours } = isRadar ? { hours: 1 } : FORECASTS[layer as keyof typeof FORECASTS];
    const isWet = Array.from({ length: hours }, (_, before) =>
      weather(momentAt(endMs - before * HOUR_MS, place)),
    ).some(({ precipitation }) => (precipitation ?? 0) > 0);
    if (!isWet) return TRANSPARENT;
    return isRadar ? RADAR_RAIN : LIGHT_RAIN;
  }

  return {
    show: (wanted: Weather) => void (weather = wanted),
    /** Refuses every picture until `repair`. */
    breakDown: () => void (isDown = true),
    repair: () => void (isDown = false),
    /** The pictures that were asked for, in turn. */
    asked: () => asked,
    answer(url: string) {
      const query = new URL(url).searchParams;
      const picture = { layer: query.get('layers') ?? '', time: query.get('time') ?? '' };
      const section = sectionOf(query);
      const wrong = objection(query, section);
      if (wrong) return refused(wrong);
      asked.push(picture);
      if (picture.layer !== RADAR && !(picture.layer in FORECASTS)) return refused('No such layer');
      const reason = isDown ? 'Down' : missing(picture, query.get('dim_reference_time'));
      if (reason) return refused(reason);
      return {
        contentType: 'image/png',
        body: encodePng(section, (x, y) => colourOf(picture, section.placeAt(x, y))),
      };
    },
  };
}
