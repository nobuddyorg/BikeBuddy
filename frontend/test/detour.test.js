import { describe, it, expect } from 'vitest';
import { detourKm } from '../src/lib/detour.js';

const at = (lat, lon = 8) => ({ lat, lon });
const route = { from: at(48), night: at(49), to: at(50) };

describe('a night at another place', () => {
  it('is about so much longer on one day and shorter on the other', () => {
    // 0.1 degrees north are 11.12 km, and 14.5 km by road.
    expect(detourKm({ route, place: at(49.1) })).toEqual({ before: 14, after: -14 });
    expect(detourKm({ route, place: at(49) })).toEqual({ before: 0, after: 0 });
    expect(detourKm({ route, place: at(48.999) })).toEqual({ before: 0, after: 0 });
  });

  it('may be longer on both', () => {
    const { before, after } = detourKm({ route, place: at(49, 9) });

    expect([before, after]).toEqual([29, 28]);
  });

  it('leaves alone a day that is not there', () => {
    const { from, night, to } = route;

    expect(detourKm({ route: { night, to }, place: at(49.1) })).toEqual({ before: 0, after: -14 });
    expect(detourKm({ route: { from, night }, place: at(49.1) })).toEqual({ before: 14, after: 0 });
  });
});
