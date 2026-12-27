import { describe, it, expect } from 'vitest';
import {
  DEFAULT_TAB,
  idsBetween,
  plansViewState,
  sidebarViewState,
  tabAfterKey,
} from '../src/lib/sidebarView.js';

const base = { signedIn: true, loadingTours: false, toursLoadFailed: false, tourCount: 3 };

describe('sidebarViewState', () => {
  it('shows nothing but the sign-in prompt when signed out', () => {
    expect(
      sidebarViewState({
        signedIn: false,
        loadingTours: true,
        toursLoadFailed: true,
        tourCount: 3,
      }),
    ).toEqual({ signedIn: false, loading: false, failed: false, empty: false, hasTours: false });
  });

  it('shows only the spinner while loading, even after an earlier failure', () => {
    expect(sidebarViewState({ ...base, loadingTours: true, toursLoadFailed: true })).toEqual({
      signedIn: true,
      loading: true,
      failed: false,
      empty: false,
      hasTours: false,
    });
  });

  it('shows only the error after a failed load', () => {
    expect(sidebarViewState({ ...base, toursLoadFailed: true })).toEqual({
      signedIn: true,
      loading: false,
      failed: true,
      empty: false,
      hasTours: false,
    });
  });

  it('tells an empty account from one with tours', () => {
    expect(sidebarViewState({ ...base, tourCount: 0 })).toMatchObject({
      empty: true,
      hasTours: false,
    });
    expect(sidebarViewState(base)).toMatchObject({ empty: false, hasTours: true });
  });
});

describe('tabAfterKey', () => {
  const press = (key, modifiers = {}) => ({
    key,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...modifiers,
  });

  it('starts from the done tours', () => {
    expect(DEFAULT_TAB).toBe('done');
  });

  it.each([
    ['ArrowRight', 'planned', 'done'],
    ['ArrowRight', 'done', 'planned'],
    ['ArrowLeft', 'done', 'planned'],
    ['ArrowLeft', 'planned', 'done'],
    ['Home', 'done', 'planned'],
    ['Home', 'planned', 'planned'],
    ['End', 'planned', 'done'],
    ['End', 'done', 'done'],
  ])('%s moves from %s to %s', (key, from, to) => {
    expect(tabAfterKey(from, press(key))).toBe(to);
  });

  it.each(['ArrowUp', 'ArrowDown', 'Tab', 'a'])('leaves %s to the browser', (key) => {
    expect(tabAfterKey('done', press(key))).toBe('');
  });

  it.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])(
    'leaves a key with %s alone',
    (modifier) => {
      expect(tabAfterKey('done', press('ArrowLeft', { [modifier]: true }))).toBe('');
    },
  );
});

describe('plansViewState', () => {
  const loaded = { plansLoaded: true, plansLoadFailed: false, planCount: 2 };

  it('shows the plans with their number', () => {
    expect(plansViewState(loaded)).toEqual({
      loading: false,
      failed: false,
      empty: false,
      countKnown: true,
    });
  });

  it('tells no plans from plans that are still on their way', () => {
    expect(plansViewState({ ...loaded, planCount: 0 })).toEqual({
      loading: false,
      failed: false,
      empty: true,
      countKnown: true,
    });
    expect(plansViewState({ ...loaded, plansLoaded: false, planCount: 0 })).toEqual({
      loading: true,
      failed: false,
      empty: false,
      countKnown: false,
    });
  });

  it('shows a plan saved before the first answer without counting it', () => {
    expect(plansViewState({ ...loaded, plansLoaded: false, planCount: 1 })).toEqual({
      loading: false,
      failed: false,
      empty: false,
      countKnown: false,
    });
  });

  it('shows only the error after a failed first load', () => {
    expect(plansViewState({ plansLoaded: false, plansLoadFailed: true, planCount: 0 })).toEqual({
      loading: false,
      failed: true,
      empty: false,
      countKnown: false,
    });
  });

  it('never calls the list empty after a failed reload', () => {
    expect(plansViewState({ plansLoaded: true, plansLoadFailed: true, planCount: 0 })).toEqual({
      loading: false,
      failed: true,
      empty: false,
      countKnown: true,
    });
  });
});

describe('idsBetween', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  it.each([
    ['down', { from: 'b', to: 'd' }, ['b', 'c', 'd']],
    ['up', { from: 'd', to: 'b' }, ['b', 'c', 'd']],
    ['from the first row', { from: 'a', to: 'b' }, ['a', 'b']],
    ['on the same row', { from: 'c', to: 'c' }, ['c']],
    ['from a row that is not shown', { from: 'x', to: 'd' }, ['d']],
    ['from nowhere', { from: '', to: 'a' }, ['a']],
  ])('takes the rows %s', (_label, ends, expected) => {
    expect(idsBetween(ids, ends)).toEqual(expected);
  });
});
