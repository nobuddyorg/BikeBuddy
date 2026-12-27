import { describe, expect, it } from 'vitest';
import { datesOf, storyPage } from '../src/lib/storyPage.js';
import { LANGUAGES, languageOf, plain } from './language.setup.js';

const photo = (imageId) => ({ tourId: 't', imageId, url: `https://blob.example/${imageId}` });
const part = (changes = {}) => ({
  ...{ id: 'a', kind: 'ridden', number: 1, count: 1, colour: '#1d4ed8', dashed: false },
  ...{ date: '2025-06-06', name: 'Mainz – Colmar', places: [], figures: { km: 212 }, pictures: [] },
  lines: [
    [
      [50, 8],
      [48, 7],
    ],
  ],
  text: { title: '', text: '', quote: '' },
  ...changes,
});
const lookBack = (changes = {}) => ({
  ...{
    id: 'l',
    kind: 'trip',
    name: 'Vosges',
    description: '',
    from: '2025-06-06',
    to: '2025-06-09',
  },
  ...{ parts: [part()], totals: { km: 212, ridden: 1, planned: 0 }, photos: [] },
  ...changes,
});
const pageOf = (changes, { code = 'en', pictures = new Map() } = {}) =>
  plain(
    storyPage({ lookBack: lookBack(changes), language: languageOf(code), lang: code, pictures }),
  );
/** Of one part, from its element to the end of it. */
const partOf = (changes, options) => {
  const page = pageOf({ parts: [part(changes)] }, options);
  return page.slice(page.indexOf('<li class="part'), page.indexOf('</ol>'));
};
const PICTURE = 'data:image/jpeg;base64,AAAA';
const picturesOf = (...ids) => new Map(ids.map((id) => [`t/${id}`, `${PICTURE}${id}`]));

describe('the page to pass on', () => {
  it('is a whole document in the language of the app', () => {
    const page = pageOf({}, { code: 'de' });
    expect(page).toMatch(/^<!doctype html><html lang="de"><head><meta charset="utf-8">\n/);
    expect(page).toContain('\n<title>Vosges</title>\n<style>');
    expect(page).toContain('width=device-width');
    expect(page).toContain('<footer>Erstellt mit BikeBuddy</footer>\n</main></body></html>');
  });

  it('has its own styles, for light and dark', () => {
    expect(pageOf()).toMatch(
      /<style>[^<]*color-scheme: light dark[^<]*prefers-color-scheme: dark[^<]*<\/style>/,
    );
  });

  it('allows no script and nothing from elsewhere, and asks for nothing', () => {
    const pictures = [photo('a')];
    const page = pageOf(
      { cover: photo('a'), parts: [part({ pictures })] },
      { pictures: picturesOf('a') },
    );
    expect(page).toContain(
      `content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"`,
    );
    const addresses = [...page.matchAll(/(?:src|href)="([^"]*)"|url\(|@import/g)];
    expect(addresses.map(([, address]) => address)).toEqual([`${PICTURE}a`, `${PICTURE}a`]);
    expect(page).not.toMatch(/<(?:script|link|iframe|a)\b/);
  });

  it('has name, dates, sums, description and map', () => {
    const page = pageOf({ description: 'Six days, two friends.' });
    expect(page).toMatch(/<h1>Vosges<\/h1><p>6 ?– ?9 Jun 2025<\/p><\/div><\/header>\n/);
    expect(page).toContain('<ul class="figures"><li>1 day ridden</li><li>212 km</li></ul>');
    const totals = { movingSeconds: 60, ridden: 1, planned: 0, withoutTime: [part().id] };
    expect(pageOf({ totals })).toContain('<li class="note">Moving time without Day 1</li></ul>');
    expect(page).toContain('<p class="text description">Six days, two friends.</p>');
    expect(page).toMatch(
      /<figure class="map"><svg [^>]*viewBox="0 0 640 520"[^>]*aria-label="Vosges"/,
    );
    expect(page).toContain('<figcaption>© OpenStreetMap contributors</figcaption></figure>');
  });

  it('leaves out what there is not', () => {
    const page = pageOf({ from: '', to: '', parts: [part({ lines: [], date: '', figures: {} })] });
    expect(page).not.toMatch(/<p><\/p>|<h1><\/h1>|class="map"|class="photos|<img|undefined/);
    expect(page).toContain('<header class="cover"><div><h1>');
    expect(page).not.toContain('<p class="text description">');
    expect(page).toContain('<h2>Mainz – Colmar</h2></div></div></li>');
  });

  it('has the cover behind the name once it could be loaded', () => {
    const cover = photo('c');
    expect(pageOf({ cover }, { pictures: picturesOf('c') })).toContain(
      `<header class="cover pictured"><img src="${PICTURE}c" alt=""><div><h1>Vosges</h1>`,
    );
    expect(pageOf({ cover })).toContain('<header class="cover"><div><h1>');
  });
});

describe('a day on the page to pass on', () => {
  it('has its number, name, date, figures and words', () => {
    const text = { title: 'The first bend', text: 'Rain.\nThen sun.', quote: 'Worth it' };
    expect(partOf({ text })).toMatch(
      new RegExp(
        [
          '^<li class="part" style="--colour: #1d4ed8"><div class="head"><span class="number">1</span><div>',
          '<h2>Mainz – Colmar</h2><p class="facts">Fri,? 6 Jun · 212 km</p></div></div>',
          '<h3>The first bend</h3><p class="text">Rain.\nThen sun.</p><blockquote>Worth it</blockquote></li>$',
        ].join(''),
      ),
    );
  });

  it('has no dot before its first figure while its date is unknown', () => {
    expect(partOf({ date: '' })).toContain('<p class="facts">212 km</p>');
  });

  it('stands right after the one before it', () => {
    expect(pageOf({ parts: [part(), part()] })).toContain('</div></div></li><li class="part"');
  });

  it('does not repeat a title that is its name', () => {
    const text = { title: 'The pass', text: '', quote: '' };
    expect(partOf({ name: 'The pass', text })).not.toContain('<h3>');
  });

  it('has the photos that could be loaded', () => {
    const pictures = ['a', 'b', 'c'].map(photo);
    expect(partOf({ pictures }, { pictures: picturesOf('a', 'c') })).toContain(
      `<div class="photos several"><img src="${PICTURE}a" alt="Photo 1 of 3"><img src="${PICTURE}c" alt="Photo 3 of 3"></div>`,
    );
    expect(partOf({ pictures }, { pictures: picturesOf('b') })).toContain(
      `<div class="photos"><img src="${PICTURE}b" alt="Photo 2 of 3"></div>`,
    );
    expect(partOf({ pictures })).not.toContain('photos');
  });

  it('says that it is only planned', () => {
    const markup = partOf({ kind: 'planned', figures: { plannedKm: 88 } });
    expect(markup).toContain('<span class="number planned">1</span>');
    expect(markup).toContain('88 km · planned');
  });

  it('is one line of rest, with what was written about it', () => {
    const rest = { kind: 'rest', count: 2, lines: [], figures: {}, name: 'By the lake' };
    expect(partOf(rest)).toMatch(
      /^<li class="part rest"><p class="facts">Fri,? 6 Jun · 2 rest days<\/p><\/li>$/,
    );
    const text = { title: 'By the lake', text: 'Swam.', quote: '' };
    expect(partOf({ ...rest, date: '', text })).toBe(
      '<li class="part rest"><p class="facts">2 rest days</p><h3>By the lake</h3><p class="text">Swam.</p></li>',
    );
  });
});

describe('hostile names and texts', () => {
  it('stay text wherever they stand', () => {
    const evil = `"'><script>alert(1)</script><img src=x onerror=alert(1)>&lt;`;
    const page = pageOf(
      {
        ...{ name: evil, description: evil, cover: photo('c') },
        parts: [
          part({
            name: evil,
            text: { title: `${evil}!`, text: evil, quote: evil },
            pictures: [photo('c')],
          }),
          part({ kind: 'rest', text: { title: evil, text: evil, quote: evil } }),
        ],
      },
      { pictures: new Map([['t/c', evil]]) },
    );
    expect(page).not.toMatch(/<script|<img src=x/);
    // title, h1, description, map, both photos, and of the parts a name, three texts and three texts.
    expect(page.split('&quot;&#39;&gt;&lt;script&gt;alert(1)&lt;/script&gt;')).toHaveLength(14);
    expect(page).toContain('&amp;lt;');
  });
});

it('every language has its words', () => {
  for (const code of LANGUAGES) {
    const page = pageOf({ parts: [part(), part({ kind: 'rest' })] }, { code });
    expect(page).not.toMatch(/takeAlong\.|collection\.|trip\.|detail\./);
  }
});

it('dates have a first and a last day', () => {
  expect(plain(datesOf({ from: '2025-06-06', to: '2025-06-06' }, 'en-GB'))).toBe('6 Jun 2025');
  expect(datesOf({ from: '', to: '' }, 'en-GB')).toBe('');
});
