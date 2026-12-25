import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { readItinerary } from '../src/lib/itineraryText.js';
import { takesLessThan } from './duration.js';
import { day, placesIn } from './itinerary.setup.js';
import { ENGLISH_ANSWER, GERMAN_ANSWER } from './itineraryAnswers.js';

describe('the two real answers', () => {
  it.each([
    ['English', ENGLISH_ANSWER, 'Black Forest & Vosges – Castles, Curves and Mountain Passes', 3],
    ['German', GERMAN_ANSWER, undefined, undefined],
  ])('reads the %s one to its last word', (_, { text, places }, name, restDay) => {
    const read = readItinerary(text);
    expect(read.days).toHaveLength(6);
    expect(read.unread).toEqual([]);
    expect(read.isShortened).toBe(false);
    expect(read.name).not.toBe('');
    if (name) expect(read.name).toBe(name);
    if (restDay)
      expect(read.days[restDay - 1]).toEqual(day({ places: ['Munster, FR'], isRest: true }));
    expect(read.days.filter(({ isRest }) => isRest)).toHaveLength(1);
    expect(read.days.every(({ startsElsewhere }) => !startsElsewhere)).toBe(true);
    expect(new Set(read.days.flatMap((each) => each.places))).toEqual(new Set(Object.keys(places)));
  });
});

describe('days and places', () => {
  it('reads the layout asked for', () => {
    expect(
      readItinerary('Trip: To the hills\nDay 1: Trier, DE > Metz, FR\nDay 2: Rest in Metz, FR'),
    ).toEqual({
      name: 'To the hills',
      days: [
        day({ places: ['Trier, DE', 'Metz, FR'] }),
        day({ places: ['Metz, FR'], isRest: true }),
      ],
      unread: [],
      isShortened: false,
    });
  });

  it.each([
    'Trip name',
    'Trip',
    'Reise',
    'Viaje',
    'Voyage',
    'Viaggio',
    'Reis',
    'Viagem',
    'Tour',
    'TRIP',
  ])('takes the name behind "%s"', (word) => {
    expect(readItinerary(`${word}: Up: and down\nDay 1: Trier > Metz`).name).toBe('Up: and down');
  });

  it('takes no sentence for a name, and only the first name', () => {
    const { name, unread } = readItinerary(
      `Trip: ${'x'.repeat(200)}\nTripod: no\nTrip: The name\nTrip: Another`,
    );
    expect(name).toBe('The name');
    expect(unread).toEqual([`Trip: ${'x'.repeat(200)}`, 'Tripod: no', 'Trip: Another']);
    expect(readItinerary(`Trip: ${'x'.repeat(194)}`).name).toBe('x'.repeat(194));
  });

  it.each([
    'Day 1',
    'Tag 1',
    'Día 1',
    'Jour 1',
    'Giorno 1',
    'Dag 1',
    'Dia 1',
    '**Day 1**',
    '## Day 1',
    '- Day 1',
    'DAY 1',
    'Day1',
    '1. Tag',
    '1st day',
    '1er jour',
    '1º dia',
    '1 giorno',
  ])('knows "%s" for a day', (head) => {
    expect(readItinerary(`${head}: Trier > Metz`)).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'] })],
      unread: [],
    });
  });

  it.each([':', ' -', ' –', ' |', ')', '.', ''])('reads on behind "Day 1%s"', (mark) => {
    expect(placesIn(`Day 1${mark} Trier > Metz`)).toEqual([['Trier', 'Metz']]);
  });

  it('takes a number alone for a day only where no line says "day"', () => {
    expect(placesIn('1. Trier > Metz\n2) Metz > Nancy\n3: Nancy > Trier')).toEqual([
      ['Trier', 'Metz'],
      ['Metz', 'Nancy'],
      ['Nancy', 'Trier'],
    ]);
    expect(placesIn('Day 1\n1. Trier\n2. Metz\nDay 2\n1. Metz\n2. Nancy')).toEqual([
      ['Trier', 'Metz'],
      ['Metz', 'Nancy'],
    ]);
  });

  it('takes a number before a sentence for no day', () => {
    expect(
      readItinerary('1. Trier > Metz\n2. Bring a jacket\n12.5 km\n123. Metz > Nancy'),
    ).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'] })],
      unread: ['2. Bring a jacket', '12.5 km', '123. Metz > Nancy'],
    });
  });

  it.each(['1.º dia: ', '1º día: ', 'Day 1️⃣: ', 'Day 1 🏍️: ', 'Day 1 🛏 - ', 'Day 1 (Friday)'])(
    'knows "%s"',
    (head) => {
      expect(readItinerary(`${head}Trier > Metz`).days).toEqual([
        day({ places: ['Trier', 'Metz'] }),
      ]);
      expect(readItinerary(`${head}Rest in Metz`).days[0].isRest).toBe(true);
    },
  );

  it('is no day in the middle of a line or of a word', () => {
    const text = 'On day 1 we go\nDaylight 1: long\nDay 123: Trier > Metz';
    expect(readItinerary(text)).toMatchObject({ days: [], unread: text.split('\n') });
  });

  it.each([
    'Trier > Metz > Nancy',
    'Trier -> Metz -> Nancy',
    'Trier --> Metz --> Nancy',
    'Trier => Metz => Nancy',
    'Trier → Metz → Nancy',
    'Trier➔Metz➜Nancy',
    'Trier ➝ Metz ➞ Nancy',
    'Trier ➡️ Metz ⇒ Nancy',
    'Trier ⟶ Metz ► Nancy',
    'Trier ▶ Metz–> Nancy',
    'Trier - Metz - Nancy',
    'Trier – Metz — Nancy',
    'Trier, Metz, Nancy',
    'Trier,Metz ,Nancy',
    'Trier to Nancy via Metz',
    'From Trier to Nancy via Metz',
    'Von Trier nach Nancy über Metz',
    'De Trier a Nancy por Metz',
    'Trier a Nancy por Metz',
    'Trier -- Metz --- Nancy',
    'Trier  >  Metz\t > Nancy',
    'Desde Trier hasta Nancy por Metz',
    'De Trier à Nancy par Metz',
    'Depuis Trier à Nancy en passant par Metz',
    'Da Trier a Nancy per Metz',
    'Da Trier a Nancy passando per Metz',
    'Van Trier naar Nancy over Metz',
    'De Trier até Nancy passando por Metz',
    'Da Trier verso Nancy via Metz',
  ])('parts "%s"', (route) => {
    expect(placesIn(`Day 1: ${route}`)).toEqual([['Trier', 'Metz', 'Nancy']]);
  });

  it.each(['to', 'nach', 'hasta', 'verso', 'naar', 'até'])('parts two places at "%s"', (word) => {
    expect(placesIn(`Day 1: Trier ${word} Metz`)).toEqual([['Trier', 'Metz']]);
  });

  it.each(['From Trier to Metz', 'De Trier a Metz', 'Da Trier a Metz'])('parts "%s"', (route) => {
    expect(placesIn(`Day 1: ${route}`)).toEqual([['Trier', 'Metz']]);
  });

  it('keeps names with such marks and words in them whole', () => {
    expect(placesIn('Day  1:  Col  de la\tSchlucht > Metz')).toEqual([
      ['Col de la Schlucht', 'Metz'],
    ]);
    expect(placesIn('Day 1: Baden-Baden > Saint-Dié-des-Vosges > Port-à-Binson')).toEqual([
      ['Baden-Baden', 'Saint-Dié-des-Vosges', 'Port-à-Binson'],
    ]);
    expect(placesIn('Day 1: L’Alpe d’Huez > Villa a Sesta')).toEqual([
      ['L’Alpe d’Huez', 'Villa a Sesta'],
    ]);
    expect(placesIn('Day 1: Ripa a Mare, Siena')).toEqual([['Ripa a Mare', 'Siena']]);
  });

  it('takes a country code for the end of a place', () => {
    expect(placesIn('Day 1: Trier, DE, Metz, FRA, Toul, xFR')).toEqual([
      ['Trier, DE', 'Metz', 'FRA', 'Toul', 'xFR'],
    ]);
    expect(placesIn('Day 1: Trier, DE, Metz, Moselle, FR, Nancy, Toul')).toEqual([
      ['Trier, DE', 'Metz, Moselle, FR', 'Nancy', 'Toul'],
    ]);
    expect(
      placesIn('Day 1: Trier, DE to Nancy, FR via Metz, FR and Toul, FR & Commercy, FR'),
    ).toEqual([['Trier, DE', 'Metz, FR', 'Toul, FR', 'Commercy, FR', 'Nancy, FR']]);
  });

  it.each(['and', 'und', 'y', 'et', 'e', 'en', '&'])(
    'parts what lies between with "%s"',
    (word) => {
      expect(placesIn(`Day 1: From Trier to Nancy via Metz ${word} Toul`)).toEqual([
        ['Trier', 'Metz', 'Toul', 'Nancy'],
      ]);
    },
  );

  it('takes no mark alone for a place', () => {
    expect(readItinerary('Day 1:\nTrier > / > > Metz')).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'] })],
      unread: [],
    });
    expect(readItinerary('Day 1: Trier > 57000 > Metz').unread).toEqual(['57000']);
  });

  it('takes marks off a name, but not from within', () => {
    expect(
      placesIn('Day 1: "Trier", > „Metz“ > «Nancy» > St. Avold. > Bar-le-Duc (Meuse)'),
    ).toEqual([['Trier', 'Metz', 'Nancy', 'St. Avold', 'Bar-le-Duc (Meuse)']]);
  });
});

describe('rest days', () => {
  it.each([
    'Rest in Metz',
    'Rest day in Metz',
    'Rest at Metz',
    'Ruhetag in Metz',
    'Pause in Metz',
    'Descanso en Metz',
    'Día de descanso en Metz',
    'Repos à Metz',
    'Jour de repos à Metz',
    'Journée de repos au Metz',
    'Riposo a Metz',
    'Giorno di riposo a Metz',
    'Rustdag in Metz',
    'Descanso em Metz',
    'Pausentag bei Metz',
    'Day off: Metz',
    'Rest (Metz)',
    'Metz (rest day)',
    'Metz - Ruhetag',
    'Rest (in Metz)',
  ])('knows "%s"', (text) => {
    const [first] = readItinerary(`Day 1: ${text}`).days;
    expect(first).toMatchObject({ places: ['Metz'], isRest: true });
  });

  it('is none on the way to somewhere', () => {
    expect(readItinerary('Day 1: Metz > Nancy (rest day)').days).toEqual([
      day({ places: ['Metz', 'Nancy'] }),
    ]);
  });

  it('keeps what stands in brackets behind its place', () => {
    expect(placesIn('Day 1: Rest in Metz (Moselle)')).toEqual([['Metz (Moselle)']]);
    expect(placesIn('Day 1: Rest (Metz) or Nancy')).toEqual([['(Metz) or Nancy']]);
  });

  it('needs no place', () => {
    expect(readItinerary('Day 1: Rest').days).toEqual([day({ isRest: true })]);
    expect(readItinerary('Day 1: Rest.').days).toEqual([day({ isRest: true })]);
  });

  it('takes a town of that name for a town', () => {
    expect(readItinerary('Day 1: Rust, DE > Colmar, FR').days).toEqual([
      day({ places: ['Rust, DE', 'Colmar, FR'] }),
    ]);
    expect(readItinerary('Day 1: Restonica > Colmar').days[0].isRest).toBe(false);
  });

  it('is several days where it is written so, in every language', () => {
    const together = ['&', 'and', 'und', 'y', 'et', 'e', 'en'];
    for (const word of ['to', '-', '–', 'bis', 'a', 'al', 'au', 'tot', ...together]) {
      const { days, unread } = readItinerary(`Day 2 ${word} 4: Rest in Metz`);
      expect(days).toEqual(
        Array.from({ length: 3 }, () => day({ places: ['Metz'], isRest: true })),
      );
      expect(unread).toEqual([]);
    }
    expect(readItinerary('Day 4-2: Rest in Metz').days).toHaveLength(1);
  });

  it('gives each of these days places of its own', () => {
    const { days } = readItinerary('Day 1-2: Rest in Metz');
    expect(days[0].places).not.toBe(days[1].places);
  });

  it('makes one day of a route over several, and says so', () => {
    expect(readItinerary('Days 2-3: Trier > Metz')).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'] })],
      unread: ['Days 2-3'],
    });
  });

  it('keeps what else is said', () => {
    expect(readItinerary('Day 1: Rest in Metz - swim in the lake')).toMatchObject({
      days: [day({ places: ['Metz'], isRest: true })],
      unread: ['swim in the lake'],
    });
  });
});

describe('distances', () => {
  it.each([
    'Trier > Metz (188 km)',
    'Trier > Metz (about 188 km)',
    'Trier > Metz (ca. 188 km)',
    'Trier > Metz (~188km)',
    'Trier > Metz, circa 188 KM',
    'Trier > Metz: rund 188 km',
    'Trier > Metz | etwa 188 km',
    'Trier > Metz approx. 188 km',
    'Trier > Metz approx 188 km',
    'Trier > Metz ca 188 km',
    'Trier > Metz env 188 km',
    'Trier > Metz 188.00 km',
    'Trier > Metz env. 188 km',
    'Trier > Metz ≈ 188 km.',
    'Trier > Metz - 188 km',
    'Trier > Metz [188 km]',
    'Trier > Metz [about 188 km]',
  ])('takes the distance off "%s"', (route) => {
    expect(readItinerary(`Day 1: ${route}`)).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'], km: 188 })],
      unread: [],
    });
  });

  it('leaves the rest of a name that looks like one', () => {
    expect(placesIn('Day 1: Circa Town 5 km > Metz (Moselle) 90 km')).toEqual([
      ['Circa Town', 'Metz (Moselle)'],
    ]);
  });

  it('adds up what is written between the places', () => {
    expect(readItinerary('Day 1: Trier > Metz (90.5 km) > Nancy (60,5 km)').days).toEqual([
      day({ places: ['Trier', 'Metz', 'Nancy'], km: 151 }),
    ]);
  });

  it('knows a thousand kilometres from a town and a few', () => {
    for (const distance of ['1.050 km', '1,050 km', '1050 km']) {
      expect(readItinerary(`Day 1: Trier, DE > Rome, IT, ${distance}`).days).toEqual([
        day({ places: ['Trier, DE', 'Rome, IT'], km: 1050 }),
      ]);
    }
    expect(readItinerary('Day 1: Trier > Metz 12,050 km').days[0].km).toBe(0);
    expect(readItinerary('Day 1: Trier > Metz 1.05 km').days[0].km).toBe(1.05);
  });

  it('stands behind a country too, where only commas part the places', () => {
    for (const distance of [
      '(188 km)',
      '[188 km]',
      '188 km',
      ': 188 km',
      '| 188 km',
      '~188 km',
      '≈ 188 km',
    ]) {
      expect(readItinerary(`Day 1: Trier, DE, Metz, FR ${distance}`).days).toEqual([
        day({ places: ['Trier, DE', 'Metz, FR'], km: 188 }),
      ]);
    }
    for (const distance of ['(188 km)', '[188 km]', ': 188 km', '| 188 km', '~188 km', '≈188 km']) {
      expect(placesIn(`Day 1: Trier, DE, Metz, FR${distance}`)).toEqual([
        ['Trier, DE', 'Metz, FR'],
      ]);
    }
    expect(placesIn('Day 1: Trier, LA Rochelle')).toEqual([['Trier', 'LA Rochelle']]);
  });

  it('loses nothing that stands beside it', () => {
    expect(readItinerary('Day 1: Trier > Metz (188 km, 4 h)').unread).toEqual(['(188 km, 4 h)']);
    expect(readItinerary('Day 1: Trier > Metz (4 h, 188 km)').unread).toEqual(['(4 h, 188 km)']);
    expect(readItinerary('Day 1: Trier > Metz: 188 km on small roads').unread).toEqual([
      '188 km on small roads',
    ]);
  });

  it('knows a mile and a name ending like "about" from a distance', () => {
    expect(placesIn('Day 1: Trier > Metz 188 kms')).toEqual([['Trier', 'Metz 188 kms']]);
    expect(placesIn('Day 1: Trier > Metzca 188 km')).toEqual([['Trier', 'Metzca']]);
  });
});

describe('titles and lines below a day', () => {
  it('parts a title from its route', () => {
    const titled = [day({ title: 'Over the passes', places: ['Trier', 'Metz'] })];
    expect(readItinerary('Day 1: Over the passes: Trier > Metz').days).toEqual(titled);
    expect(readItinerary('Day 1: Over the passes\nTrier > Metz').days).toEqual(titled);
    expect(readItinerary('Day 1 - Over the passes\n- Route: Trier > Metz')).toMatchObject({
      days: [day({ places: ['Over the passes'] })],
      unread: ['Route: Trier > Metz'],
    });
    expect(readItinerary('Day 1: Trier - Metz: Nancy > Toul').days[0].title).toBe('');
  });

  it('keeps the date behind a day', () => {
    expect(readItinerary('Day 1(Friday): Trier > Metz').unread).toEqual(['Friday']);
    expect(readItinerary('Day 1 (Friday, 4 June): Trier > Metz')).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'] })],
      unread: ['Friday, 4 June'],
    });
  });

  it('takes places from the lines below a day, and stops at a route', () => {
    expect(readItinerary('Day 1:\n- Trier\n- Metz (90 km)\n- Nancy')).toMatchObject({
      days: [day({ places: ['Trier', 'Metz', 'Nancy'], km: 90 })],
      unread: [],
    });
    expect(readItinerary('Day 1:\nTrier > Metz\nNancy')).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'] })],
      unread: ['Nancy'],
    });
    expect(readItinerary('Day 1: Trier > Metz\nNancy').unread).toEqual(['Nancy']);
    expect(readItinerary('Day 1:\nRest in Metz\nNancy')).toMatchObject({
      days: [day({ places: ['Metz'], isRest: true })],
      unread: ['Nancy'],
    });
  });

  it('takes a rest and a distance from there too', () => {
    expect(readItinerary('Day 1:\nRest\nDay 2: Metz\n90 km\nNancy')).toMatchObject({
      days: [day({ isRest: true }), day({ places: ['Metz', 'Nancy'], km: 90 })],
      unread: [],
    });
  });

  it('leaves what tells about a day', () => {
    const told = [
      'Enjoy the view.',
      'Tip: fill up before',
      'Ready?',
      'Go!',
      'a line of many words that is no name',
      'Trier > a line of many words that is no name',
      '1234',
    ];
    expect(readItinerary(['Day 1:', ...told].join('\n'))).toMatchObject({
      days: [day()],
      unread: told,
    });
    expect(placesIn('Day 1:\nCol de la Croix de Fer')).toEqual([['Col de la Croix de Fer']]);
  });

  it('leaves what stands before the first day', () => {
    expect(readItinerary('Trier\nDay 1: Metz > Nancy').unread).toEqual(['Trier']);
  });
});

describe('any text at all', () => {
  it('leaves more places or days than a trip holds unread', () => {
    const names = Array.from({ length: 12 }, (_, index) => `Town ${'abcdefghijkl'[index]}`);
    const { days, unread } = readItinerary(`Day 1: ${names.join(' > ')}`);
    // The last one stays: it is where the day ends.
    expect(days[0].places).toEqual([...names.slice(0, 9), 'Town l']);
    expect(unread).toEqual(['Town j > Town k']);
    expect(readItinerary(`Day 1: ${names.slice(0, 10).join(' > ')}`)).toMatchObject({
      days: [{ places: names.slice(0, 10) }],
      unread: [],
    });

    const lines = Array.from({ length: 43 }, (_, index) => `Day ${index + 1}: Trier > Metz`);
    const many = readItinerary(lines.join('\n'));
    expect(many.days).toHaveLength(42);
    expect(many.unread).toEqual([lines[42]]);
    expect(readItinerary('Day 1: Rest\nDay 2-43: Rest')).toMatchObject({
      days: [day({ isRest: true })],
      unread: ['Day 2-43: Rest'],
    });
  });

  it('reads whole lines of a long text, and says that there is more', () => {
    const line = 'Day 1: Trier > Metz\n';
    const fill = (length) => `${'x'.repeat(length - 1)}\n`;
    const exact = fill(20_001 - line.length) + line.trim();
    expect(exact).toHaveLength(20_000);
    expect(readItinerary(exact)).toMatchObject({ days: [{}], isShortened: false });
    const cut = `${fill(19_990 - line.length)}${line}Day 2: Metz > Nancy\n${line}`;
    expect(readItinerary(cut)).toMatchObject({
      days: [{ places: ['Trier', 'Metz'] }],
      isShortened: true,
    });
    expect(readItinerary('x'.repeat(20_001))).toEqual({
      name: '',
      days: [],
      unread: [],
      isShortened: true,
    });
  });

  it('takes no name longer than the search does', () => {
    const name = 'x'.repeat(200);
    expect(readItinerary(`Day 1: ${name} > ${name}y > Metz`)).toMatchObject({
      days: [{ places: [name, 'Metz'] }],
      unread: [`${name}y`],
    });
  });

  it('loses no word of what it is given', () => {
    const word = fc.constantFrom('Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf');
    const between = fc.constantFrom(
      ' > ',
      ' - ',
      ', ',
      '\n',
      ': ',
      ' (',
      ') ',
      '\nDay 1: ',
      ' 9 km ',
      '. ',
    );
    const text = fc
      .array(fc.tuple(word, between), { maxLength: 60 })
      .map((parts) => parts.flat().join(''));
    const wordsIn = (value) =>
      (value.match(/Alpha|Bravo|Charlie|Delta|Echo|Foxtrot|Golf/g) ?? []).sort();
    fc.assert(
      fc.property(text, (written) => {
        const { name, days, unread } = readItinerary(written);
        const kept = [name, ...days.flatMap(({ title, places }) => [title, ...places]), ...unread];
        expect(wordsIn(kept.join('\n'))).toEqual(wordsIn(written));
      }),
    );
  });

  // Half a second for each of the 60 texts, which is what it checks: more than a test may take.
  it('stays fast whatever is repeated', { timeout: 30_000 }, () => {
    const piece = fc.oneof(
      fc.string({ minLength: 1, maxLength: 12 }),
      fc.constantFrom(
        'a > ',
        ' -',
        '1. ',
        'day 1: ',
        'a, ',
        '(1 km',
        ' via ',
        '{',
        '[',
        '"',
        '. ',
        'a\n',
      ),
    );
    fc.assert(
      fc.property(piece, (repeated) => {
        const texts = [
          repeated.repeat(100_000),
          `Day 1: ${repeated.repeat(19_000 / repeated.length)}`,
        ];
        expect(takesLessThan(500, () => texts.forEach(readItinerary))).toBe(true);
      }),
      { numRuns: 60 },
    );
  });
});
