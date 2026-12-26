import { describe, it, expect } from 'vitest';
import { remember, undoStep } from '../src/lib/tripHistory.js';
import { applyOperations } from '../src/lib/tripOperations.js';
import { TRIP_BODY, tripDocument } from './trips.js';

const named = (name, changes = {}) => tripDocument({ name, ...changes });
const step = (name, changes = {}) => ({
  ...{ before: named(name), label: `after ${name}`, group: '', atMs: 0 },
  ...changes,
});
const history = (...steps) => steps.reduce(remember, []);
const names = (steps) => steps.map(({ before }) => before.name);

describe('what can be taken back', () => {
  it('is thirty steps', () => {
    const steps = history(...Array.from({ length: 31 }, (_, index) => step(`${index}`)));

    expect(names(steps)).toHaveLength(30);
    expect(names(steps)[0]).toBe('1');
  });

  it('is one step for taps on the same control within a second and a half', () => {
    const steps = history(
      step('a'),
      step('b', { group: 'rest', atMs: 1000 }),
      step('c', { group: 'rest', atMs: 2500 }),
      step('d', { group: 'rest', atMs: 4000 }),
    );

    expect(steps).toEqual([step('a'), step('b', { label: 'after d', group: 'rest', atMs: 4000 })]);
  });

  it('keeps the steps before such taps', () => {
    const taps = [step('c', { group: 'rest' }), step('d', { group: 'rest', atMs: 9 })];

    expect(names(history(step('a'), step('b'), ...taps))).toEqual(['a', 'b', 'c']);
  });

  it('is a step of its own later, for another control or for none', () => {
    const rest = (name, atMs, group = 'rest') => step(name, { group, atMs });

    expect(names(history(rest('a', 0), rest('b', 1501)))).toEqual(['a', 'b']);
    expect(names(history(rest('a', 0), rest('b', 1, 'curvy')))).toEqual(['a', 'b']);
    expect(names(history(step('a'), step('b')))).toEqual(['a', 'b']);
  });
});

describe('taking back', () => {
  const steps = () => history(step('a'), step('b'));

  it('restores the trip before the last change', () => {
    const undone = undoStep(steps(), { document: named('c') });

    expect(undone).toEqual({
      operation: { kind: 'restore', trip: { ...TRIP_BODY, name: 'b' }, loadedRevision: 12 },
      label: 'after b',
      history: [step('a')],
    });
    expect(applyOperations(named('c'), [undone.operation]).document).toEqual(named('b'));
  });

  it('goes on with the step before', () => {
    const { history: left } = undoStep(history(step('a'), step('b'), step('c')), {
      document: named('d'),
    });

    expect(names(left)).toEqual(['a', 'b']);
  });

  it('is refused at the beginning, and once another device has changed the trip', () => {
    expect(undoStep([], { document: named('c') })).toEqual({ refused: 'nothingToDo' });
    expect(undoStep(steps(), { document: named('c', { revision: 13 }) })).toEqual({
      refused: 'changedElsewhere',
    });
  });
});
