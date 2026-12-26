import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { forecastAddress, readAnswer } from '../src/lib/forecastRequest.js';

const answered = (name) =>
  JSON.parse(readFileSync(new URL(`weatherAnswers/${name}.json`, import.meta.url), 'utf8'));

describe('asking for the forecast', () => {
  it('names the places, 16 days and the fields, and nothing else', () => {
    expect(forecastAddress(['48.08,7.36', '47.9,-7.1'])).toBe(
      'https://api.open-meteo.com/v1/forecast?latitude=48.08,47.9&longitude=7.36,-7.1&timezone=auto' +
        '&forecast_days=16&hourly=temperature_2m,apparent_temperature,precipitation,' +
        'precipitation_probability,weather_code,wind_gusts_10m,visibility,is_day',
    );
  });

  it.each([
    ['one-place', ['48.08,7.36']],
    ['two-places', ['48.08,7.36', '47.9,7.1']],
  ])('reads what the service answered for %s', (name, keys) => {
    expect([...readAnswer(answered(name), keys).keys()]).toEqual(keys);
  });

  it('takes no answer in which a field is missing, at any place', () => {
    const answer = answered('two-places');
    delete answer[1].hourly.visibility;
    answer[1].hourly.is_day = 'yes';
    expect(() => readAnswer(answer, ['1,1', '2,2'])).toThrow(
      'The forecast has no visibility, is_day',
    );
  });

  // One hour of it would stop the drawing of the whole trip.
  it.each([
    ['weather_code', 'rain'],
    ['weather_code', -1],
    ['temperature_2m', { value: 7 }],
    ['wind_gusts_10m', Infinity],
  ])('takes no answer in which %s is %j', (field, value) => {
    const answer = answered('one-place');
    answer.hourly[field][30] = value;
    expect(() => readAnswer(answer, ['1,1'])).toThrow(`The forecast has no ${field}`);
  });

  it('takes frost, and hours nobody knows', () => {
    const answer = answered('one-place');
    answer.hourly.temperature_2m[30] = -7;
    answer.hourly.weather_code[30] = null;
    expect(readAnswer(answer, ['1,1']).size).toBe(1);
  });
});
