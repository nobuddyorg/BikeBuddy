'use strict';

// The API and the frontend agree on what the frontend cannot check at runtime: error keys, languages.

const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { ERROR_KEYS } = require('../../src/lib/http');
const {
  SUPPORTED_LANGUAGE_CODES,
  NAME_MAX_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  MAX_ROUTE_STOPS,
  MAX_MOTORWAY_KM,
} = require('../../src/lib/validation');
const { PLACE_KINDS } = require('../../src/lib/nominatimPlaces');
const { placeLookupSchema } = require('../../src/lib/placeLookupSchema');
const { MAX_PLANS_PER_USER, planSchema } = require('../../src/lib/plan');
const {
  MAX_COLLECTION_ITEMS,
  MAX_CHOSEN_HIGHLIGHTS,
  MAX_DISMISSED_IMAGES,
} = require('../../src/lib/collection');
const { moneySchema, phoneSchema, websiteSchema } = require('../../src/lib/tripValueSchemas');
const { MAX_TOUR_IMAGES } = require('../../src/UploadImage');
const { MAX_FILE_BYTES } = require('../../src/lib/parseMultipart');
const { MAX_STORED_BYTES_PER_USER } = require('../../src/lib/userQuota');
const { limitsChangeSchema } = require('../../src/lib/riderLimits');
const trips = require('../fixtures/trips');

const FRONTEND = path.join(__dirname, '../../../frontend/src');
const SOURCE = path.join(__dirname, '../../src');
const readText = (file) => readFileSync(file, 'utf8');

const localeCodes = () =>
  readdirSync(path.join(FRONTEND, 'locales'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => path.basename(name, '.json'))
    .sort();
const locale = (code) => JSON.parse(readText(path.join(FRONTEND, 'locales', `${code}.json`)));

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith('.js') && !entry.name.endsWith('.test.js') ? [full] : [];
  });
}

describe('API error bodies', () => {
  test.each(localeCodes())('every key the API sends is in %s.json', (code) => {
    const messages = locale(code);
    const missing = Object.values(ERROR_KEYS).filter((key) => !(key in messages));
    expect(missing).toEqual([]);
  });

  // A literal would bypass the keys above and reach the user untranslated.
  test('no handler passes a literal message to error() or badRequest()', () => {
    const literalMessage = /(?<![.\w])(?:error\(\s*\d{3}\s*,|badRequest\()\s*['"`]/;
    const offenders = sourceFiles(SOURCE).filter((file) => literalMessage.test(readText(file)));
    expect(offenders.map((file) => path.relative(SOURCE, file))).toEqual([]);
  });
});

describe('the kinds of places', () => {
  test.each(localeCodes())('each have a word in %s.json', (code) => {
    const keys = Object.keys(locale(code)).filter((key) => key.startsWith('planner.placeKind.'));

    expect(keys).toEqual(PLACE_KINDS.map((kind) => `planner.placeKind.${kind}`));
  });
});

describe('the privacy notice', () => {
  // Azure's default for the Application Insights tables; the workspace's retention_in_days skips them.
  test.each(localeCodes())('says in %s.json that the logs are kept for 90 days', (code) => {
    expect(locale(code)['privacy.retentionLogs']).toMatch(/\b90\b/);
  });
});

describe('supported languages', () => {
  const sorted = (codes) => [...codes].sort();

  test('the API accepts exactly the languages there are locale files for', () => {
    expect(sorted(SUPPORTED_LANGUAGE_CODES)).toEqual(localeCodes());
  });

  test("the frontend's picker offers exactly those languages", () => {
    const i18nSource = readText(path.join(FRONTEND, 'lib/i18n.js'));
    const offered = [...i18nSource.matchAll(/\{ code: '([a-z-]+)'/g)].map(([, code]) => code);
    expect(sorted(offered)).toEqual(localeCodes());
  });

  test('the service worker precaches every locale file', () => {
    const serviceWorker = readText(path.join(FRONTEND, 'sw.js'));
    const precached = [...serviceWorker.matchAll(/'locales\/([a-z-]+)\.json'/g)].map(
      ([, code]) => code,
    );
    expect(sorted(precached)).toEqual(localeCodes());
  });
});

// The frontend checks these first for fast feedback; a drift would refuse or accept the wrong file.
describe('limits', () => {
  const files = () => readText(path.join(FRONTEND, 'lib/files.js'));
  const megabytesOf = (constant) => {
    const [, megabytes] = new RegExp(`const ${constant} = (\\d+) \\* BYTES_PER_MEGABYTE;`).exec(
      files(),
    );
    return Number(megabytes) * 1024 * 1024;
  };

  test('the photo cap per tour', () => {
    const [, frontendCap] = /export const MAX_TOUR_IMAGES = (\d+);/.exec(files());
    expect(Number(frontendCap)).toBe(MAX_TOUR_IMAGES);
  });

  test('the file size, for GPX files and photos alike', () => {
    expect(megabytesOf('MAX_UPLOAD_BYTES')).toBe(MAX_FILE_BYTES);
    expect(megabytesOf('MAX_IMAGE_BYTES')).toBe(MAX_FILE_BYTES);
  });

  test('the stops of a planned route', () => {
    const planner = readText(path.join(FRONTEND, 'lib/planner.js'));
    const [, maxStops] = /export const MAX_STOPS = (\d+);/.exec(planner);
    expect(Number(maxStops)).toBe(MAX_ROUTE_STOPS);
  });

  test('the saved plans per rider', () => {
    const plans = readText(path.join(FRONTEND, 'lib/plans.js'));
    const [, maxPlans] = /export const MAX_PLANS = (\d+);/.exec(plans);
    expect(Number(maxPlans)).toBe(MAX_PLANS_PER_USER);
  });

  test.each([
    ['collectionItems', 'MAX_COLLECTION_ITEMS', MAX_COLLECTION_ITEMS],
    ['collections', 'MAX_HIGHLIGHTS', MAX_CHOSEN_HIGHLIGHTS],
    ['collections', 'MAX_DISMISSED_IMAGES', MAX_DISMISSED_IMAGES],
  ])('%s: %s', (file, constant, limit) => {
    const collections = readText(path.join(FRONTEND, `lib/${file}.js`));
    const [, most] = new RegExp(`const ${constant} = (\\d+);`).exec(collections);
    expect(Number(most)).toBe(limit);
  });

  test("the planner's motorway slider", () => {
    const [slider] = /<input\s+id="planner-motorway"[^>]*>/.exec(
      readText(path.join(FRONTEND, 'index.html')),
    );
    expect(Number(/max="(\d+)"/.exec(slider)[1])).toBe(MAX_MOTORWAY_KM);
  });

  test('the space of a rider with more space', async () => {
    const { MORE_SPACE_BYTES } = await import(path.join(FRONTEND, 'lib/riders.js'));
    expect(MORE_SPACE_BYTES).toBe(MAX_STORED_BYTES_PER_USER);
  });

  test.each([
    ['admin-rider-limit', (riderLimit) => ({ riderLimit })],
    ['admin-space-limit', (megabytes) => ({ spaceLimitBytes: megabytes * 1024 * 1024 })],
  ])("#%s takes exactly the admin's limits the API takes", (id, changeOf) => {
    const accepts = (value) =>
      limitsChangeSchema.safeParse({ ...changeOf(value), revision: '1' }).success;
    const html = readText(path.join(FRONTEND, 'index.html'));
    const [field] = new RegExp(`<input\\s+id="${id}"[^>]*>`).exec(html);
    const bound = (name) => Number(new RegExp(` ${name}="(\\d+)"`).exec(field)[1]);
    const [min, max] = [bound('min'), bound('max')];

    expect([min - 1, min, max, max + 1].map(accepts)).toEqual([false, true, true, false]);
  });

  // Whether the API takes a text this long, asked of the schemas themselves.
  const acceptsSearch = (length) =>
    placeLookupSchema.safeParse({ text: 'x'.repeat(length), language: 'en' }).success;
  const acceptsWebsite = (length) =>
    websiteSchema.safeParse('https://a.eu/'.padEnd(length, 'a')).success;
  const acceptsCurrency = (length) =>
    moneySchema.safeParse({ amount: 1, currency: 'E'.repeat(length) }).success;
  const acceptsPlanName = (length) => planSchema.shape.name.safeParse('x'.repeat(length)).success;

  test.each([
    ['planner-name', acceptsPlanName],
    ['planner-search-input', acceptsSearch],
    ['stay-phone', (length) => phoneSchema.safeParse('1'.repeat(length)).success],
    ['stay-website', acceptsWebsite],
    ['trip-paper-url', acceptsWebsite],
    ['stay-currency', acceptsCurrency],
    ['trip-cost-planned-currency', acceptsCurrency],
    ['trip-cost-paid-currency', acceptsCurrency],
    ['trip-cost-litre-price-currency', acceptsCurrency],
  ])("the maxlength of #%s is the API's longest text", (id, accepts) => {
    const html = readText(path.join(FRONTEND, 'index.html'));
    const [field] = new RegExp(`<input\\s+id="${id}"[^>]*>`).exec(html);
    const maxLength = Number(/maxlength="(\d+)"/.exec(field)[1]);

    expect([accepts(maxLength), accepts(maxLength + 1)]).toEqual([true, false]);
  });

  test('the shortest search text', () => {
    const search = readText(path.join(FRONTEND, 'ui/placeSearch.js'));
    const shortest = Number(/const MIN_TEXT_LENGTH = (\d+);/.exec(search)[1]);

    expect([acceptsSearch(shortest), acceptsSearch(shortest - 1)]).toEqual([true, false]);
  });

  test("every name and description field's maxlength", () => {
    const html = readText(path.join(FRONTEND, 'index.html'));
    const fields = [...html.matchAll(/<(?:input|textarea)\b[^>]*>/g)]
      .map(([tag]) => ({
        id: /id="([^"]+)"/.exec(tag)?.[1],
        maxLength: /maxlength="(\d+)"/.exec(tag)?.[1],
      }))
      // The question to copy and the emergency numbers never reach the API; the others here have limits of their own.
      .filter(
        ({ id, maxLength }) =>
          maxLength &&
          !/^trip-question-|^emergency-|^stay-(?:phone|website)$|^trip-paper-url$|-(?:amount|currency|litres)$/.test(
            id,
          ),
      );
    const isLongText = (id) => /-(?:description|body|quote|note)$|^note-text$/.test(id);
    const expected = (id) => (isLongText(id) ? DESCRIPTION_MAX_LENGTH : NAME_MAX_LENGTH);

    expect(fields.map(({ id }) => id).sort()).toEqual([
      'collection-edit-description',
      'collection-edit-name',
      'collection-picker-name',
      'edit-description',
      'edit-name',
      'note-text',
      'planner-name',
      'planner-search-input',
      'profile-name-input',
      'rule-name',
      'stay-address',
      'stay-name',
      'stay-note',
      'tour-text-body',
      'tour-text-heading',
      'tour-text-quote',
      'trip-cost-name',
      'trip-day-note',
      'trip-day-title-input',
      'trip-idea-name',
      'trip-idea-note',
      'trip-list-add-group',
      'trip-list-add-text',
      'trip-list-edit-group',
      'trip-list-edit-text',
      'trip-list-rename-name',
      'trip-paper-name',
      'upload-description',
      'upload-name',
    ]);
    for (const { id, maxLength } of fields)
      expect([id, Number(maxLength)]).toEqual([id, expected(id)]);
  });
});

describe('the trips both sides are tested with', () => {
  test('are the same', async () => {
    const copies = Object.entries(await import(path.join(FRONTEND, '../test/trips.js')));
    const resultOf = (value) => (typeof value === 'function' ? value() : value);

    expect(copies.length).toBeGreaterThan(0);
    for (const [name, copy] of copies)
      expect([name, resultOf(copy)]).toEqual([name, resultOf(trips[name])]);
  });
});
