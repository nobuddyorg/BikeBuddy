'use strict';

const {
  tourMetaSchema,
  tourMetaError,
  isUuid,
  invalidIdParams,
  isImageContentType,
  languageSchema,
  MAX_ROUTE_STOPS,
  MAX_MOTORWAY_KM,
  routeRequestSchema,
  routeWishSchema,
  SUPPORTED_LANGUAGE_CODES,
} = require('./validation');

const UUID = '11111111-1111-4111-8111-111111111111';

describe('validation helpers', () => {
  describe('tourMetaSchema', () => {
    it('keeps markup in name and description as typed, trimmed (#574)', () => {
      const result = tourMetaSchema.safeParse({
        name: ' <b>Alps</b> ',
        description: '\t<script>x</script>\n',
      });
      expect(result.success).toBe(true);
      expect(result.data.name).toBe('<b>Alps</b>');
      expect(result.data.description).toBe('<script>x</script>');
    });

    it('mends a text that was cut within an emoji, which no document can hold', () => {
      const { data } = tourMetaSchema.safeParse({
        name: 'Alps 🏍'.slice(0, -1),
        description: '🏍 all of it',
      });
      expect(data).toEqual({ name: 'Alps \ufffd', description: '🏍 all of it' });
    });

    it('limits the trimmed name to 200 characters', () => {
      expect(tourMetaSchema.safeParse({ name: 'a'.repeat(201) }).success).toBe(false);
      expect(tourMetaSchema.safeParse({ name: ` ${'a'.repeat(200)} ` }).success).toBe(true);
    });

    it('limits the trimmed description to 2000 characters', () => {
      expect(tourMetaSchema.safeParse({ description: 'a'.repeat(2001) }).success).toBe(false);
      expect(tourMetaSchema.safeParse({ description: ` ${'a'.repeat(2000)} ` }).success).toBe(true);
    });

    it('rejects a name that is empty after trimming', () => {
      expect(tourMetaSchema.safeParse({ name: '   ' }).success).toBe(false);
    });

    it('allows omitting both fields', () => {
      expect(tourMetaSchema.safeParse({}).success).toBe(true);
    });

    it('accepts a valid ISO datetime createdAt', () => {
      const result = tourMetaSchema.safeParse({ createdAt: '2026-05-01T10:00:00.000Z' });
      expect(result.success).toBe(true);
      expect(result.data.createdAt).toBe('2026-05-01T10:00:00.000Z');
    });

    it('rejects a createdAt that is not a full ISO datetime', () => {
      expect(tourMetaSchema.safeParse({ createdAt: '2026-05-01' }).success).toBe(false);
      expect(tourMetaSchema.safeParse({ createdAt: 'not-a-date' }).success).toBe(false);
    });
  });

  describe('isUuid', () => {
    it('accepts a valid UUID and rejects junk', () => {
      expect(isUuid(UUID)).toBe(true);
      expect(isUuid('t1')).toBe(false);
      expect(isUuid('../../etc')).toBe(false);
      expect(isUuid(undefined)).toBe(false);
    });

    it('rejects a non-string that would coerce to a matching pattern', () => {
      // [UUID].toString() === UUID, so only the type check tells them apart.
      expect(isUuid([UUID])).toBe(false);
    });
  });

  describe('invalidIdParams', () => {
    it('returns no names when every param is a UUID', () => {
      expect(invalidIdParams({ tourId: UUID, imageId: UUID })).toEqual([]);
    });

    it('names each param that is not a UUID, in order', () => {
      expect(invalidIdParams({ tourId: 'bad', imageId: UUID, otherId: '' })).toEqual([
        'tourId',
        'otherId',
      ]);
    });
  });

  describe('tourMetaError', () => {
    const keyFor = (input) => tourMetaError(tourMetaSchema.safeParse(input).error).jsonBody.error;

    it('names the field that failed', () => {
      expect(keyFor({ name: '' })).toBe('errors.tourName');
      expect(keyFor({ description: 'd'.repeat(2001) })).toBe('errors.tourDescription');
      expect(keyFor({ createdAt: 'not-a-date' })).toBe('errors.tourDate');
    });

    it('falls back to a generic key when the body has no field path', () => {
      expect(keyFor('not-an-object')).toBe('errors.tourInvalid');
    });

    it('answers 400 and leaks no Zod wording', () => {
      const response = tourMetaError(tourMetaSchema.safeParse({ name: '' }).error);

      expect(response.status).toBe(400);
      expect(response.jsonBody.error).not.toMatch(/expected|characters|Too small/i);
    });

    it('reports a name trimmed down to nothing as a name problem', () => {
      expect(keyFor({ name: ' \n ' })).toBe('errors.tourName');
    });
  });

  describe('isImageContentType', () => {
    it('accepts jpeg/png and rejects others', () => {
      expect(isImageContentType('image/jpeg')).toBe(true);
      expect(isImageContentType('image/png')).toBe(true);
      expect(isImageContentType('text/plain')).toBe(false);
      expect(isImageContentType('image/gif')).toBe(false);
    });
  });

  describe('languageSchema', () => {
    it('accepts every supported language code', () => {
      for (const code of SUPPORTED_LANGUAGE_CODES) {
        expect(languageSchema.safeParse(code).success).toBe(true);
      }
    });

    it('rejects an unsupported code', () => {
      expect(languageSchema.safeParse('xx').success).toBe(false);
      expect(languageSchema.safeParse('EN').success).toBe(false);
    });
  });

  describe('routeWishSchema', () => {
    const STOP = { lat: 50.11, lon: 8.68 };
    const NOTHING_AVOIDED = { avoidTolls: false, avoidFerries: false };
    const WISH = { stops: [STOP, STOP], motorwayKm: 20, curvy: true, roundTrip: false };
    const accepts = (change) => routeWishSchema.safeParse({ ...WISH, ...change }).success;
    const acceptsStop = (stop) => accepts({ stops: [STOP, stop] });
    const stops = (count) => Array.from({ length: count }, () => STOP);

    it('takes 2 to 10 stops', () => {
      expect(MAX_ROUTE_STOPS).toBe(10);
      expect([1, 2, 10, 11].map((count) => accepts({ stops: stops(count) }))).toEqual([
        false,
        true,
        true,
        false,
      ]);
    });

    it('takes 0 to 100 km of motorway', () => {
      expect(MAX_MOTORWAY_KM).toBe(100);
      expect([-0.1, 0, 100, 100.1].map((motorwayKm) => accepts({ motorwayKm }))).toEqual([
        false,
        true,
        true,
        false,
      ]);
    });

    it('takes any coordinate on earth, its edges included, and none beyond', () => {
      for (const lat of [-90, 90]) expect(acceptsStop({ lat, lon: 0 })).toBe(true);
      for (const lon of [-180, 180]) expect(acceptsStop({ lat: 0, lon })).toBe(true);
      for (const lat of [-90.1, 90.1]) expect(acceptsStop({ lat, lon: 0 })).toBe(false);
      for (const lon of [-180.1, 180.1]) expect(acceptsStop({ lat: 0, lon })).toBe(false);
    });

    it.each([
      ['no stops', { stops: undefined }],
      ['no allowance', { motorwayKm: undefined }],
      ['no curvy choice', { curvy: undefined }],
      ['no round trip choice', { roundTrip: undefined }],
      ['a round trip choice as text', { roundTrip: 'false' }],
      ['a number as text', { motorwayKm: '20' }],
      ['a curvy choice as text', { curvy: 'true' }],
      ['a stop without a longitude', { stops: [STOP, { lat: 50 }] }],
      ['a coordinate that is no number', { stops: [STOP, { lat: NaN, lon: 8 }] }],
    ])('refuses %s', (_label, change) => {
      expect(accepts(change)).toBe(false);
    });

    it('keeps only the coordinates of a stop', () => {
      const { data } = routeWishSchema.safeParse({
        ...WISH,
        stops: [{ ...STOP, name: 'Home', heading: 90 }, STOP],
      });
      expect(data).toStrictEqual({ ...WISH, ...NOTHING_AVOIDED });
    });

    it('takes what to avoid, tolls and ferries, as yes or no', () => {
      const avoided = { avoidTolls: true, avoidFerries: true };
      expect(routeWishSchema.parse({ ...WISH, ...avoided })).toStrictEqual({ ...WISH, ...avoided });
      expect(accepts({ avoidTolls: 'yes' })).toBe(false);
      expect(accepts({ avoidFerries: null })).toBe(false);
    });
  });

  describe('routeRequestSchema', () => {
    const STOP = { lat: 50.11, lon: 8.68 };
    const PLAIN = {
      ...{ stops: [STOP, STOP], motorwayKm: 0, curvy: false, roundTrip: false },
      ...{ avoidTolls: false, avoidFerries: true },
    };
    const takes = (body) => routeRequestSchema.safeParse(body).success;

    it('takes a wish as it is stored, with 2 to 10 stops', () => {
      const wish = { ...PLAIN, motorwayKm: 20, curvy: true, roundTrip: true };

      expect(routeRequestSchema.parse(wish)).toStrictEqual(wish);
      expect(
        [1, 2, 10, 11].map((count) => takes({ ...PLAIN, stops: Array(count).fill(STOP) })),
      ).toEqual([false, true, true, false]);
    });

    it('passes about a place between two stops, on one plain way there', () => {
      const passing = { ...STOP, through: true };
      const loop = { ...PLAIN, stops: [STOP, passing, passing, STOP] };

      expect(routeRequestSchema.parse(loop)).toStrictEqual(loop);
      expect(takes({ ...loop, motorwayKm: 1 })).toBe(false);
      expect(takes({ ...loop, curvy: true })).toBe(false);
      expect(takes({ ...loop, roundTrip: true })).toBe(false);
      expect(takes({ ...loop, stops: [passing, STOP] })).toBe(false);
      expect(takes({ ...loop, stops: [STOP, passing] })).toBe(false);
      expect(takes({ ...loop, stops: [STOP, { ...STOP, through: false }, STOP] })).toBe(false);
    });
  });
});
