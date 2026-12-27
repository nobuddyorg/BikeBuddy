import { describe, expect, it } from 'vitest';
import { list, number, oneOf, shape, text, whole, written } from '../src/lib/shapes.js';

const taken = (check, values) => values.filter(check);

describe('text', () => {
  it('is as long as it may be, and says something where it has to', () => {
    expect(taken(text(3), ['', 'abc', 'abcd', 5, null])).toEqual(['', 'abc']);
    expect(taken(text(3, 1), ['', '  ', 'a'])).toEqual(['a']);
  });
});

describe('number and whole', () => {
  it('lie between two others', () => {
    const values = [-1, 0, 0.5, 2, 2.1, '1', NaN, null];

    expect(taken(number(0, 2), values)).toEqual([0, 0.5, 2]);
    expect(taken(whole(0, 2), values)).toEqual([0, 2]);
  });
});

describe('written and oneOf', () => {
  it('know a pattern and the values there are', () => {
    expect(taken(written(/^[A-Z]{2}$/), ['FR', 'fr', ['FR'], undefined])).toEqual(['FR']);
    expect(taken(oneOf('a', true), ['a', true, 'b', 1])).toEqual(['a', true]);
  });
});

describe('list', () => {
  it('holds as many as it may, all of them right', () => {
    const check = list(whole(0, 9), 2, 1);

    expect(taken(check, [[], [1], [1, 2], [1, 2, 3], [1, 'a'], {}, 'ab'])).toEqual([[1], [1, 2]]);
    expect(list(whole(0, 9), 2)([])).toBe(true);
  });
});

describe('shape', () => {
  const check = shape({ name: text(3) }, { count: whole(0, 9) });

  it('has what it needs, may have more, and nothing unknown', () => {
    const right = [{ name: 'a' }, { name: 'a', count: 1 }];
    const wrong = [{}, { count: 1 }, { name: 5 }, { name: 'a', count: 'b' }, { name: 'a', x: 1 }];

    expect(taken(check, [...right, ...wrong])).toEqual(right);
    expect(shape({ name: text(3) })({ name: 'a' })).toBe(true);
  });

  it('is an object with fields of its own', () => {
    expect(taken(check, [null, undefined, 'a', 5, Object.create({ name: 'a' })])).toEqual([]);
    expect(check(JSON.parse('{"name":"a","__proto__":1}'))).toBe(false);
  });
});
