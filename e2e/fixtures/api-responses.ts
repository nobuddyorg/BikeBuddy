// The static suite's answers to /api/*, in the shapes the handlers project (lib/tourResponse.js et
// al.). No Playwright here: functions/test/unit/e2eMockContract.test.js runs these beside the real
// handlers, so a projection change that the mocks miss fails the unit suite (#574).

interface MockPhoto {
  id: string;
  url: string;
  thumbUrl: string;
  lat?: number;
  lon?: number;
}

type TourStats = Record<
  | 'elevationGain'
  | 'elevationLoss'
  | 'minElevation'
  | 'maxElevation'
  | 'durationSeconds'
  | 'movingSeconds'
  | 'avgSpeed',
  number | null
>;

/** The stats are absent unless a spec sets them; the detail then answers null, like an old tour. */
export interface MockTour extends Partial<TourStats> {
  id: string;
  name: string;
  description: string;
  distance: number;
  createdAt: string;
  heatmapData: [number, number][];
  /** Where each GPX segment after the first begins in heatmapData (#552). */
  segmentStarts: number[];
  images: MockPhoto[];
  /** Its signed link, for the specs that read the file. */
  gpxFileUrl?: string;
}

interface PlannedRoute {
  points: [number, number][];
  distanceKm: number;
  durationSeconds: number;
  motorwayKm: number;
  withinMotorwayLimit: boolean;
}

interface RouteAnswer extends PlannedRoute {
  hasFerry: boolean;
  /** After how many kilometres how many seconds have gone. */
  pace: [number, number][];
}

export type NearbyKind = 'fuel' | 'food' | 'viewpoint' | 'pass' | 'motorcycleShop' | 'campSite';

interface NearbyPlace {
  kind: NearbyKind;
  /** '' where OpenStreetMap has none. */
  name: string;
  lat: number;
  lon: number;
  hours?: string;
  phone?: string;
  website?: string;
}

interface FoundPlace {
  name: string;
  detail: string;
  kind?: 'castle' | 'mountain' | 'pass' | 'viewpoint';
  lat: number;
  lon: number;
  countryCode?: string;
  regionCodes?: string[];
  /** Only of a place to sleep. */
  phone?: string;
  website?: string;
  checkInFromMinute?: number;
  checkInUntilMinute?: number;
  checkOutUntilMinute?: number;
}

export interface MockPlan {
  id: string;
  name: string;
  stops: { lat: number; lon: number; name?: string }[];
  motorwayKm: number;
  curvy: boolean;
  roundTrip: boolean;
  /** Absent when no route was found by the time the plan was saved. */
  route?: PlannedRoute;
  createdAt: string;
  updatedAt: string;
}

// A 3x1 transparent PNG: wide like a photo, so what shows it as a square has to crop it.
const PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAABCAQAAACx6dw/AAAAC0lEQVR42mNgAAMAAAcAASEi2xMAAAAASUVORK5CYII=';

export const DEV_USER = {
  id: 'local-dev-user',
  name: 'Local Dev',
  email: 'dev@localhost',
  createdAt: '2026-01-01T00:00:00.000Z',
  isAdmin: false,
  space: { usedBytes: 0, limitBytes: 5 * 1024 ** 3 },
};

const STATS_UNKNOWN: TourStats = {
  elevationGain: null,
  elevationLoss: null,
  minElevation: null,
  maxElevation: null,
  durationSeconds: null,
  movingSeconds: null,
  avgSpeed: null,
};

export const mockTour = (tour: Pick<MockTour, 'id' | 'name'> & Partial<MockTour>): MockTour => ({
  description: '',
  distance: 5,
  createdAt: '2026-07-01T00:00:00.000Z',
  heatmapData: [],
  segmentStarts: [],
  images: [],
  ...tour,
});

/** A landscape of its own for each id, so that the pictures look like some. */
const pictureOf = (id: string) => {
  const hue = [...id].reduce((sum, sign) => (sum * 31 + sign.charCodeAt(0)) % 360, 7);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1066" viewBox="0 0 160 107"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${hue},55%,62%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},65%,85%)"/></linearGradient></defs><rect width="160" height="107" fill="url(#g)"/><path d="M0 70 40 28 66 58 100 18 160 74V107H0Z" fill="hsl(${(hue + 200) % 360},25%,38%)"/><path d="M0 88Q60 66 160 92V107H0Z" fill="hsl(${(hue + 90) % 360},30%,26%)"/><path d="M70 107Q90 90 84 80" stroke="#ddd" stroke-width="3" fill="none"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
};

export const mockPhoto = ({ id, lat, lon }: { id: string; lat?: number; lon?: number }) => ({
  id,
  url: pictureOf(id),
  thumbUrl: pictureOf(id),
  ...(lat !== undefined && lon !== undefined && { lat, lon }),
});

export const listItem = (tour: MockTour) => ({
  id: tour.id,
  name: tour.name,
  description: tour.description,
  distance: tour.distance,
  createdAt: tour.createdAt,
  elevationGain: tour.elevationGain ?? null,
  photoCount: tour.images.length,
});

export const mapEntry = ({ id, heatmapData, segmentStarts, images }: MockTour) => ({
  id,
  heatmapData,
  segmentStarts,
  images: images.filter((image) => image.lat !== undefined && image.lon !== undefined),
});

export const tourDetail = (tour: MockTour) => ({ ...STATS_UNKNOWN, ...tour });

export const TOUR_NOT_FOUND = { error: 'errors.tourNotFound' };

export const PLANNED_ROUTE: PlannedRoute = {
  points: [
    [48.9, 9.8],
    [48.8, 10.1],
    [48.6, 10.3],
    [48.5, 10.9],
  ],
  distanceKm: 86.4,
  durationSeconds: 5700,
  motorwayKm: 8.2,
  withinMotorwayLimit: true,
};

/** What the API calculates; a saved plan keeps the first part of it. */
export const ROUTE_ANSWER: RouteAnswer = {
  ...PLANNED_ROUTE,
  hasFerry: false,
  pace: [
    [0, 0],
    [8.2, 300],
    [86.4, 5700],
  ],
};

export const ROUTE_NOT_FOUND = { error: 'errors.routeNotFound' };

const SAVED_AT = '2026-07-01T00:00:00.000Z';

export const mockPlan = (plan: Pick<MockPlan, 'id' | 'name'> & Partial<MockPlan>): MockPlan => ({
  stops: [
    { lat: 48.9, lon: 9.8, name: 'Schwäbisch Gmünd' },
    { lat: 48.5, lon: 10.9, name: 'Augsburg' },
  ],
  motorwayKm: 20,
  curvy: true,
  roundTrip: false,
  route: PLANNED_ROUTE,
  createdAt: SAVED_AT,
  updatedAt: SAVED_AT,
  ...plan,
});

export const planSummary = ({ id, name, updatedAt, stops, route }: MockPlan) => ({
  id,
  name,
  updatedAt,
  places: stops.flatMap((stop) => stop.name ?? []),
  ...(route && { distanceKm: route.distanceKm, durationSeconds: route.durationSeconds }),
});

/** A route as it is stored. */
export const storedRoute = ({
  points,
  distanceKm,
  durationSeconds,
  motorwayKm,
  withinMotorwayLimit,
}: PlannedRoute): PlannedRoute => ({
  points,
  distanceKm,
  durationSeconds,
  motorwayKm,
  withinMotorwayLimit,
});

export const planDetail = (plan: MockPlan) => ({ ...plan });

export const PLAN_NOT_FOUND = { error: 'errors.planNotFound' };
export const PLAN_CHANGED = { error: 'errors.planChanged' };
/** Any request the API failed at. */
export const FAILED = { error: 'errors.unexpected' };

export const FOUND_PLACES: FoundPlace[] = [
  {
    name: 'Rüdesheim',
    detail: 'Landkreis Bad Kreuznach, Rheinland-Pfalz, Deutschland',
    lat: 49.8453,
    lon: 7.8152,
  },
  {
    name: 'Rüdesheim am Rhein',
    detail: 'Rheingau-Taunus-Kreis, Hessen, Deutschland',
    lat: 49.9791,
    lon: 7.9221,
  },
];

/** Its name in the rider's language, its local one in the detail. */
export const FOUND_CASTLE: FoundPlace = {
  name: 'Hohkönigsburg, Orschweiler',
  detail: 'Château du Haut-Kœnigsbourg, Unterelsass, Groß-Osten, Frankreich',
  kind: 'castle',
  lat: 48.2494,
  lon: 7.3439,
};
export const FOUND_STREET: FoundPlace = {
  name: 'Rue du Haut-Kœnigsbourg, Colmar',
  detail: 'Oberelsass, Groß-Osten, Frankreich',
  lat: 48.0866,
  lon: 7.3616,
};

/** Hotels about a place, the nearest first; what OpenStreetMap does not know of one is not there. */
export const foundStays = ({ lat, lon }: { lat: number; lon: number }): FoundPlace[] => [
  {
    name: 'Hotel at the Mill',
    detail: 'Mill Lane 3, Valley',
    lat: lat + 0.004,
    lon,
    phone: '+33 0 00 00 00 01',
    website: 'https://mill.example/',
    checkInFromMinute: 900,
    checkInUntilMinute: 1260,
    checkOutUntilMinute: 600,
  },
  { name: 'Inn on the Pass', detail: 'Valley', lat, lon: lon + 0.02, checkInFromMinute: 960 },
  { name: 'Pension Meadow', detail: 'Next Village', lat: lat - 0.05, lon },
];

/** @param roads their points; the figures are the same for each */
export const alternativesAnswer = (roads: [number, number][][]) => ({
  alternatives: roads.map((points, index) => ({
    points,
    distanceKm: 40 + index * 5,
    durationSeconds: 2700 + index * 300,
  })),
});

const NAMES_NEARBY: Record<NearbyKind, string> = {
  fuel: 'Station at the Bridge',
  food: 'Café Vista',
  viewpoint: 'Rocher du Loup',
  pass: 'Col du Loup',
  motorcycleShop: 'Moto Valley',
  campSite: 'Camping Meadow',
};

/** Places of one kind about a position: the farther one first, and the nearer without a name. */
export const foundNearby = (
  kind: NearbyKind,
  { lat, lon }: { lat: number; lon: number },
): NearbyPlace[] => [
  {
    kind,
    name: NAMES_NEARBY[kind],
    lat: lat + 0.03,
    lon,
    hours: 'Mo-Sa 07:00-20:00',
    phone: '+33 0 00 00 00 02',
    website: 'https://nearby.example/',
  },
  { kind, name: '', lat, lon: lon + 0.01 },
];

export const nearbyAnswer = (places: NearbyPlace[], { isCut = false } = {}) => ({ places, isCut });

/** The town about a position. */
export const foundTown = ({ lat, lon }: { lat: number; lon: number }): FoundPlace => ({
  name: 'La Bresse',
  detail: 'Vosges, Groß-Osten, Frankreich',
  lat: lat + 0.02,
  lon,
  countryCode: 'FR',
  regionCodes: ['FR-88'],
});

/** How far one gets: a circle that grows with the time. */
export const reachAnswer = (
  { lat, lon }: { lat: number; lon: number },
  minutes: number,
): { ring: [number, number][] } => {
  const degrees = minutes / 200;
  const corners = Array.from({ length: 36 }, (_, step): [number, number] => {
    const angle = (step * Math.PI) / 18;
    return [
      Number((lat + degrees * Math.cos(angle)).toFixed(5)),
      Number((lon + (degrees * Math.sin(angle)) / Math.cos((lat * Math.PI) / 180)).toFixed(5)),
    ];
  });
  return { ring: [...corners, corners[0]] };
};

export const placesAnswer = (places: FoundPlace[]) => ({ places });

export const PLACES_UNAVAILABLE = { error: 'errors.placesUnavailable' };
export const PLACES_RATE_LIMITED = { error: 'errors.placeRateLimited' };
