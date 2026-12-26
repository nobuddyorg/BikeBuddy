import { describe, expect, it } from 'vitest';
import { secondOfReplay, videoSeconds, videoType } from '../src/lib/videoPlan.js';

describe('what a video is recorded as', () => {
  const recording = (...types) => videoType((type) => types.includes(type));

  it('is the MP4 that phones play, wherever a browser makes it', () => {
    expect(videoType(() => true)).toBe('video/mp4;codecs=avc1.640028');
    expect(recording('video/webm', 'video/mp4')).toBe('video/mp4');
  });

  it('is else a WebM, the better one first', () => {
    expect(recording('video/webm', 'video/webm;codecs=vp8', 'video/webm;codecs=vp9')).toBe(
      'video/webm;codecs=vp9',
    );
    expect(recording('video/webm', 'video/webm;codecs=vp8')).toBe('video/webm;codecs=vp8');
    expect(recording('video/webm')).toBe('video/webm');
  });

  it('is nothing in a browser that makes neither', () => {
    expect(videoType(() => false)).toBe('');
  });
});

describe('the time of a video', () => {
  it('stays under a minute, with some to read at either end', () => {
    expect(videoSeconds({ seconds: 45 })).toBe(49.5);
  });

  it('begins and ends with the replay standing still', () => {
    const timeline = { seconds: 45 };
    expect([0, 1.5, 11.5, 46.5, 49.5].map((elapsed) => secondOfReplay(timeline, elapsed))).toEqual([
      0, 0, 10, 45, 45,
    ]);
  });
});
