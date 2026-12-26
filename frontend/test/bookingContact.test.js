import { describe, it, expect } from 'vitest';

import { contactIn } from '../src/lib/bookingContact.js';
import { foldText } from '../src/lib/foldText.js';

const read = (text) => contactIn(text, foldText(text));

describe('the address in a confirmation', () => {
  it.each([
    'Address',
    'Adresse',
    'Anschrift',
    'Dirección',
    'Indirizzo',
    'Adres',
    'Endereço',
    'Morada',
  ])('stands behind "%s"', (label) => {
    expect(read(`${label}: Beispielweg 1`).address).toBe('Beispielweg 1');
    expect(read(`${label}\nBeispielweg 1`).address).toBe('Beispielweg 1');
  });

  it('may take two lines', () => {
    for (const town of [
      '12345 Musterstadt',
      '1234 Musterdorf',
      'D-12345 Musterstadt',
      'CH-1234 Ort',
    ]) {
      expect(read(`Address:\n Beispielweg 1 \n\n ${town} `).address).toBe(`Beispielweg 1, ${town}`);
    }
    for (const other of ['Phone 12345 6', '123 Ort', '12345', 'd-12345 Ort', 'Musterstadt']) {
      expect(read(`Address:\nBeispielweg 1\n${other}`).address).toBe('Beispielweg 1');
    }
  });

  it('has a label of its own', () => {
    expect(read('Address of the hotel: Beispielweg 1').address).toBe('Beispielweg 1');
    expect(read('Our address\nBeispielweg 1').address).toBeUndefined();
    expect(read('Addresses: many').address).toBeUndefined();
    const label = (length) => `address ${'x'.repeat(length - 9)}:`;
    expect(read(`${label(40)} Beispielweg 1`).address).toBe('Beispielweg 1');
    expect(read(`${label(41)} Beispielweg 1`).address).toBeUndefined();
  });

  it('is no contact, not empty and not longer than a trip keeps', () => {
    const next = '\nAddress: Beispielweg 1';
    for (const other of [
      'me@hotel.example',
      'http://a.example',
      'https://a.example',
      'x'.repeat(201),
    ]) {
      expect(read(`Address: ${other}${next}`).address).toBe('Beispielweg 1');
    }
    expect(read(`Address: ${'x'.repeat(200)}`).address).toHaveLength(200);
    expect(read('Address:').address).toBeUndefined();
  });
});

describe('the name of the house', () => {
  it.each([
    'Accommodation',
    'Property',
    'Hotel',
    'Unterkunft',
    'Alojamiento',
    'Hébergement',
    'Établissement',
    'Struttura',
    'Alloggio',
    'Accommodatie',
    'Alojamento',
    'Propriedade',
  ])('stands behind "%s"', (label) => {
    expect(read(`${label}: Am See`).name).toBe('Am See');
    expect(read(`Hello\n${label}\nAm See`).name).toBe('Am See');
  });

  it.each([
    'Hotel Sonne',
    'Gasthof Sonne',
    'Gasthaus Sonne',
    'Landhotel Sonne',
    'Berghotel Sonne',
    'Pension Sonne',
    'Hostal Sol',
    'Hostel Sun',
    'Auberge du Lac',
    'Albergo Sole',
    'Agriturismo Sole',
    'Rifugio Sole',
    'Herberg Zon',
    'Pousada Sol',
    'Residencial Sol',
    'Quinta do Sol',
    'Casa rural El Sol',
    'Chambres d’hôtes du Lac',
    "Chambres d'hôtes du Lac",
  ])('may be a line of its own, like "%s"', (name) => {
    expect(read(`Hello\n${name}\nBye`).name).toBe(name);
  });

  it('is no sentence, and no word alone', () => {
    const others = [
      'Hotel guests like it.',
      'Hotel guests: hello',
      'Hotel?',
      'Hotel X',
      'The Hotel Sonne',
      'Hotels Sonne',
      `Hotel ${'x'.repeat(61)}`,
    ];
    for (const line of others) expect(read(line).name).toBeUndefined();
    expect(read(`Hotel ${'x'.repeat(60)}`).name).toHaveLength(66);
    expect(read('Your hotel: Sonne').name).toBeUndefined();
  });
});

describe('the phone number', () => {
  it.each([
    'Phone',
    'Telephone',
    'Telefon',
    'Telefonnummer',
    'Teléfono',
    'Telefoon',
    'Telefoonnummer',
    'Telefone',
    'Tel',
  ])('stands behind "%s"', (label) => {
    expect(read(`${label}: 0000 / 12 34-5`).phone).toBe('0000 / 12 34-5');
    expect(read(`${label}. (0000) 1234.`).phone).toBe('(0000) 1234');
  });

  it('needs no word with a country code', () => {
    expect(read('Call +49 (0) 000-1234, please').phone).toBe('+49 (0) 000-1234');
    expect(read('Booking 0000 123456').phone).toBeUndefined();
    expect(read('+49 000').phone).toBeUndefined();
  });

  it('is neither shorter nor longer than one that can be called', () => {
    expect(read('Tel 1234').phone).toBeUndefined();
    expect(read('Tel 12345').phone).toBe('12345');
    expect(read(`Tel ${'1'.repeat(40)}`).phone).toHaveLength(28);
    expect(read(`Tel ${'x'.repeat(13)} 12345`).phone).toBeUndefined();
    expect(read('Phone us, or +49 000 12345').phone).toBe('+49 000 12345');
  });
});

describe('the link', () => {
  it('is the first safe one, without the marks behind it', () => {
    const text =
      'http://a.example/ https://user@b.example/ (see https://c.example/x?y=1). https://d.example/';
    expect(read(text).website).toBe('https://c.example/x?y=1');
    expect(read('<https://c.example/>').website).toBe('https://c.example/');
    expect(read('nothing').website).toBeUndefined();
  });
});
