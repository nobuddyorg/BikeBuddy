import { describe, it, expect } from 'vitest';
import {
  dottedLine,
  paleLine,
  parseLineStyle,
  DEFAULT_LINE_STYLE,
  WEIGHT_MIN,
  WEIGHT_MAX,
  OPACITY_MIN,
  OPACITY_MAX,
  opacityToPercent,
  percentToOpacity,
} from '../src/lib/lineStyle.js';

describe('parseLineStyle', () => {
  it('returns the default when there is nothing stored', () => {
    expect(parseLineStyle(null)).toEqual(DEFAULT_LINE_STYLE);
    expect(parseLineStyle('')).toEqual(DEFAULT_LINE_STYLE);
  });

  it('returns the default for corrupted JSON', () => {
    expect(parseLineStyle('not json')).toEqual(DEFAULT_LINE_STYLE);
  });

  it('returns the default for a non-object or array value', () => {
    expect(parseLineStyle('42')).toEqual(DEFAULT_LINE_STYLE);
    expect(parseLineStyle('null')).toEqual(DEFAULT_LINE_STYLE);
    expect(parseLineStyle('[1,2,3]')).toEqual(DEFAULT_LINE_STYLE);
  });

  it('passes through a valid stored value', () => {
    const stored = JSON.stringify({ color: '#00ff00', weight: 5, opacity: 0.5 });
    expect(parseLineStyle(stored)).toEqual({ color: '#00ff00', weight: 5, opacity: 0.5 });
  });

  it('is itself a valid, in-range style', () => {
    expect(DEFAULT_LINE_STYLE.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(parseLineStyle(JSON.stringify(DEFAULT_LINE_STYLE))).toStrictEqual(DEFAULT_LINE_STYLE);
  });

  it('only accepts a whole six-digit hex colour', () => {
    for (const color of ['x#123456', '#1234567', '#12345']) {
      expect(parseLineStyle(JSON.stringify({ color })).color).toBe(DEFAULT_LINE_STYLE.color);
    }
  });

  it('falls back to the default color when malformed', () => {
    expect(parseLineStyle(JSON.stringify({ color: 'not-a-hex-color' })).color).toBe(
      DEFAULT_LINE_STYLE.color,
    );
    expect(parseLineStyle(JSON.stringify({ color: 123 })).color).toBe(DEFAULT_LINE_STYLE.color);
  });

  it('clamps weight and opacity into range rather than rejecting them', () => {
    expect(parseLineStyle(JSON.stringify({ weight: 999 })).weight).toBe(WEIGHT_MAX);
    expect(parseLineStyle(JSON.stringify({ weight: -5 })).weight).toBe(WEIGHT_MIN);
    expect(parseLineStyle(JSON.stringify({ opacity: 5 })).opacity).toBe(OPACITY_MAX);
    expect(parseLineStyle(JSON.stringify({ opacity: -1 })).opacity).toBe(OPACITY_MIN);
  });

  it('falls back to defaults for non-numeric weight/opacity', () => {
    expect(parseLineStyle(JSON.stringify({ weight: 'wide' })).weight).toBe(
      DEFAULT_LINE_STYLE.weight,
    );
    expect(parseLineStyle(JSON.stringify({ opacity: null })).opacity).toBe(
      DEFAULT_LINE_STYLE.opacity,
    );
  });
});

describe('opacityToPercent / percentToOpacity', () => {
  it('converts between the stored fraction and the slider percent', () => {
    expect(opacityToPercent(0.75)).toBe(75);
    expect(opacityToPercent(0.204)).toBe(20);
    expect(percentToOpacity(35)).toBe(0.35);
  });
});

describe('DEFAULT_LINE_STYLE', () => {
  // OpenStreetMap draws roads in orange, salmon, yellow and pink: a ride on a road must not blend
  // into it (#781).
  it('is a blue, outside the base map’s road hues', () => {
    const [red, green, blue] = [1, 3, 5].map((start) =>
      parseInt(DEFAULT_LINE_STYLE.color.slice(start, start + 2), 16),
    );
    expect(blue).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(red);
  });

  it('is at least as heavy and opaque as a main road', () => {
    expect(DEFAULT_LINE_STYLE.weight).toBeGreaterThanOrEqual(4);
    expect(DEFAULT_LINE_STYLE.opacity).toBeGreaterThanOrEqual(0.9);
  });
});

describe('the lines around an open card', () => {
  const style = { color: '#2563eb', weight: 4, opacity: 0.8 };

  it('are the others at a quarter of their strength', () => {
    expect(paleLine(style)).toEqual({ color: '#2563eb', weight: 4, opacity: 0.2 });
  });

  it('are the plan in dots, further apart the wider the line', () => {
    expect(dottedLine(style)).toEqual({ ...style, dashArray: '1 9' });
    expect(dottedLine({ ...style, weight: 8 }).dashArray).toBe('1 18');
  });
});
