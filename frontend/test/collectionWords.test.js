import { describe, expect, it } from 'vitest';
import { collectionWords } from '../src/lib/collectionWords.js';
import { languageOf, plain } from './language.setup.js';

const wordsIn = (code) => collectionWords(languageOf(code));
const english = wordsIn('en');
const partly = { state: 'partly', ridden: 2, total: 5 };

describe('what a card says', () => {
  it('counts tours, and the days of a trip, with the length as far as it is known', () => {
    expect(plain(english.size({ kind: 'collection', count: 5, km: 800 }))).toBe('5 tours · 800 km');
    expect(plain(english.size({ kind: 'trip', count: 1, km: 1640.2 }))).toBe('1 day · 1,640 km');
    expect(english.size({ kind: 'collection', count: 0, km: 0 })).toBe('0 tours');
    expect(english.size({ kind: 'trip', count: 8 })).toBe('8 days');
  });

  it('has the dates of a trip that has some', () => {
    const dates = english.dates({ startDate: '2026-09-04', dayCount: 9 });
    expect(plain(dates).replace(/\s*–\s*/, ' – ')).toMatch(/^4 – 12 Sept? 2026$/);
    expect(plain(english.dates({ startDate: '2026-09-04' }))).toMatch(/^4 Sept? 2026$/);
    expect(english.dates({ dayCount: 3 })).toBe('');
  });

  it('has the state in words, and none for an empty one', () => {
    const said = (state, time) => english.state({ progress: { ...partly, state }, time });
    expect(said('partly', 'now')).toBe('2 of 5 ridden');
    expect(said('planned', '')).toBe('Planned');
    expect(said('planned', 'ahead')).toBe('Planned');
    expect(said('ridden', '')).toBe('Ridden');
    expect(said('empty', 'over')).toBe('');
  });

  it('says of a trip whose days are all past what was ridden of it, else only that it is over', () => {
    const said = (state) => english.state({ progress: { ...partly, state }, time: 'over' });
    expect(said('planned')).toBe('Over');
    expect(said('partly')).toBe('2 of 5 ridden');
    expect(said('ridden')).toBe('Ridden');
  });

  it('says of a trip that runs which day it is, whatever was ridden of it', () => {
    const said = (state) =>
      english.state({ progress: { ...partly, state }, time: 'now', dayNumber: 2, count: 3 });
    expect(said('planned')).toBe('Today: day 2 of 3');
    expect(said('partly')).toBe('Today: day 2 of 3');
    expect(said('empty')).toBe('');
  });

  it('says how much of the way was ridden, the unit once', () => {
    expect(plain(english.ridden({ riddenKm: 1335.4, km: 2800 }))).toBe('1,335 of 2,800 km ridden');
  });

  it.each([
    ['de', '2 von 5 erledigt', '335 von 800 km erledigt'],
    ['es', 'Hecho: 2 de 5', 'Hecho: 335 de 800 km'],
    ['fr', 'Terminé : 2 sur 5', 'Terminé : 335 sur 800 km'],
    ['it', 'Completato: 2 su 5', 'Completato: 335 su 800 km'],
    ['nl', '2 van 5 gereden', '335 van 800 km gereden'],
    ['pt', 'Concluído: 2 de 5', 'Concluído: 335 de 800 km'],
  ])('fits rides, days and kilometres alike in %s', (code, state, ridden) => {
    const words = wordsIn(code);
    expect(plain(words.state({ progress: partly, time: '' }))).toBe(state);
    expect(plain(words.ridden({ riddenKm: 335, km: 800 }))).toBe(ridden);
  });
});
