import { describe, expect, it } from 'vitest';
import { groupNamed, groupsOf, starterList, takenOver } from '../src/lib/packingList.js';
import { countingIds, idAt } from './smallTrip.js';
import { LANGUAGES, languageOf } from './language.setup.js';

const item = (text, group = '', more = {}) => ({ id: `id of ${text}`, text, group, ...more });
const LIST = [
  item('Passport', 'Papers', { done: true }),
  item('Snacks'),
  item('Chain spray', 'Bike'),
  item('Green card', 'Papers'),
];

describe('the groups of a packing list', () => {
  it('stand in the order in which one first appears, and what has none at the end', () => {
    const groups = groupsOf(LIST).map(({ name, items }) => [name, items.map(({ text }) => text)]);
    expect(groups).toEqual([
      ['Papers', ['Passport', 'Green card']],
      ['Bike', ['Chain spray']],
      ['', ['Snacks']],
    ]);
  });

  it('are none without an item', () => {
    expect(groupsOf([])).toEqual([]);
  });

  it('are not doubled by large and small letters', () => {
    expect(groupNamed(LIST, ' papers ')).toBe('Papers');
    expect(groupNamed(LIST, ' Tools ')).toBe('Tools');
    expect(groupNamed(LIST, ' ')).toBe('');
  });
});

describe('the list of another trip', () => {
  const taken = (from) => takenOver(LIST, { from, newId: countingIds() });

  it('comes along with ids of its own and nothing ticked', () => {
    expect(taken([item('Tent', 'Camp', { done: true }), item('Stove', 'papers')])).toEqual([
      { id: countingIds()(), text: 'Tent', group: 'Camp' },
      { id: expect.stringMatching(/2$/), text: 'Stove', group: 'Papers' },
    ]);
  });

  it('leaves out what is on this one already', () => {
    expect(takenOver([item('Masse')], { from: [item('Maße')], newId: () => '' })).toHaveLength(1);
    expect(taken([item('SNACKS ', 'Food'), item('Passport', 'Papers')])).toEqual([]);
  });
});

describe('a list to start with', () => {
  it('has its groups one after the other', () => {
    const items = starterList({
      translate: (key) => (key.endsWith('Items') ? `one of ${key}\ntwo` : key),
      newId: () => idAt(1),
    });
    expect(items.map(({ group }) => group)).toEqual([
      ...['list.startPapers', 'list.startPapers', 'list.startBike', 'list.startBike'],
      ...['list.startLuggage', 'list.startLuggage'],
    ]);
    expect(items[0]).toEqual({
      id: idAt(1),
      text: 'one of list.startPapersItems',
      group: 'list.startPapers',
    });
    expect(items[1].text).toBe('two');
  });

  it.each(LANGUAGES)('is short, and says nothing twice (%s)', (code) => {
    const { t: translate } = languageOf(code);
    const texts = starterList({ translate, newId: () => '' }).map(({ text }) => text);
    expect(texts).toHaveLength(12);
    expect(new Set(texts).size).toBe(12);
    expect(texts.every((text) => text.trim() !== '' && !text.includes('list.'))).toBe(true);
  });
});
