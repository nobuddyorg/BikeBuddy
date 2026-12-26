import { describe, expect, it } from 'vitest';
import { bookPages, photoRows, photosOfBook } from '../src/lib/photoBook.js';

const photo = (imageId) => ({ tourId: 't', imageId, url: `https://blob.example/${imageId}` });
const day = (changes = {}) => ({
  kind: 'ridden',
  text: { title: '', text: '', quote: '' },
  pictures: [photo('a'), photo('b')],
  ...changes,
});
const kindsOf = (part) => bookPages({ parts: [part] }).map(({ kind }) => kind);
const written = (text, quote = '') => day({ text: { title: '', text, quote } });

describe('the pages of a photo book', () => {
  it('are the cover and one for each day that was ridden', () => {
    const [first, second] = [day(), day({ pictures: [] })];
    const parts = [first, day({ kind: 'rest' }), day({ kind: 'planned' }), second];
    expect(bookPages({ parts, cover: photo('c') })).toEqual([
      { kind: 'cover', photos: [photo('c')] },
      { kind: 'day', part: first, photos: first.pictures },
      { kind: 'day', part: second, photos: [] },
    ]);
  });

  it('keep what was written on a day of rest', () => {
    const rest = day({ kind: 'rest', text: { title: '', text: 'By the lake', quote: '' } });
    const unsaid = day({ kind: 'planned', text: rest.text });
    const parts = [day(), { ...rest, pictures: [] }, unsaid];
    expect(bookPages({ parts }).map(({ part }) => part?.kind)).toEqual([
      undefined,
      ...['ridden', 'rest'],
    ]);
  });

  it('are none while nothing is ridden, and a cover needs no photo', () => {
    expect(bookPages({ parts: [day({ kind: 'planned' })], cover: photo('c') })).toEqual([]);
    expect(bookPages({ parts: [day()] })[0]).toEqual({ kind: 'cover', photos: [] });
  });

  it('give the photos a page of their own beside a long text', () => {
    const line = 'x'.repeat(85);
    expect(kindsOf(written(line.repeat(5)))).toEqual(['cover', 'day']);
    expect(kindsOf(written(`${line.repeat(5)}x`))).toEqual(['cover', 'day', 'photos']);
    expect(kindsOf(written(line.repeat(4), line.repeat(2)))).toEqual(['cover', 'day']);
    expect(kindsOf(written(line.repeat(4), line.repeat(3)))).toEqual(['cover', 'day', 'photos']);
    expect(kindsOf(written('a\n\nb\n\nc'))).toEqual(['cover', 'day']);
    expect(kindsOf(written('a\n\nb\n\nc\nd'))).toEqual(['cover', 'day', 'photos']);
    const long = written(line.repeat(9));
    expect(bookPages({ parts: [long] }).slice(1)).toEqual([
      { kind: 'day', part: long, photos: [] },
      { kind: 'photos', part: long, photos: long.pictures },
    ]);
  });

  it('need no second page for a long text alone', () => {
    const text = { title: '', text: 'x'.repeat(2000), quote: '' };
    expect(kindsOf(day({ text, pictures: [] }))).toEqual(['cover', 'day']);
  });
});

it('a photo of the cover and of a day is loaded once', () => {
  const pages = bookPages({ parts: [day()], cover: photo('b') });
  expect(photosOfBook(pages)).toEqual([photo('b'), photo('a')]);
});

it('photos stand in rows of two, a single one first', () => {
  const rowsOf = (letters) => photoRows([...letters]).map((row) => row.join(''));
  expect(rowsOf('')).toEqual([]);
  expect(rowsOf('a')).toEqual(['a']);
  expect(rowsOf('ab')).toEqual(['ab']);
  expect(rowsOf('abc')).toEqual(['a', 'bc']);
  expect(rowsOf('abcd')).toEqual(['ab', 'cd']);
});
