import { describe, expect, it } from 'vitest';
import { inRidingOrder, namedTracks, nameOfFiles } from '../src/lib/trackFiles.js';

const file = (fileName, ...tracks) => ({
  fileName,
  tracks: tracks.map(({ name = '', times = [] }) => ({ name, points: [], heights: [], times })),
});
const namesOf = (files) => files.map(({ fileName }) => fileName);

describe('inRidingOrder', () => {
  it('goes by the clock where every file was recorded', () => {
    const files = [file('a.gpx', { times: [20, 30] }), file('b.gpx', { times: [10, 40] })];
    expect(namesOf(inRidingOrder(files))).toEqual(['b.gpx', 'a.gpx']);
    expect(namesOf(files)).toEqual(['a.gpx', 'b.gpx']);
  });

  it('goes by the numbers in their names else', () => {
    const files = [
      file('Day 10.gpx', { times: [1] }),
      file('Day 9.gpx', {}),
      file('Day 2.gpx', {}),
    ];
    expect(namesOf(inRidingOrder(files))).toEqual(['Day 2.gpx', 'Day 9.gpx', 'Day 10.gpx']);
  });
});

describe('namedTracks', () => {
  it('calls a line without a name after its file', () => {
    const files = [file('Over the pass.gpx', { name: 'Morning' }, {}), file('Home.GPX', {})];
    expect(namedTracks(files).map(({ name }) => name)).toEqual([
      'Morning',
      'Over the pass',
      'Home',
    ]);
  });
});

describe('nameOfFiles', () => {
  const nameOf = (name, ...tracks) =>
    nameOfFiles([{ ...file('Over the pass.gpx', ...tracks), name }]);

  it('is that of a single file, else of its only line, else of the file on the disk', () => {
    expect(nameOf('Alps', { name: 'Morning' })).toBe('Alps');
    expect(nameOf('', { name: 'Morning' })).toBe('Morning');
    expect(nameOf('', {})).toBe('Over the pass');
    expect(nameOf('', { name: 'Morning' }, { name: 'Evening' })).toBe('Over the pass');
  });

  it('is none for several', () => {
    const named = { ...file('a.gpx', {}), name: 'Alps' };
    expect(nameOfFiles([named, named])).toBe('');
  });
});
