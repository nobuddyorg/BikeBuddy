'use strict';

const { contactOf, withoutUnknown } = require('./osmTags');

describe('contactOf', () => {
  it('takes the first number and page that can be stored, from either tag', () => {
    expect(
      contactOf({ phone: 'desk;0123 45', website: 'http://a.example;https://a.example' }),
    ).toEqual({ phone: '0123 45', website: 'https://a.example' });
    expect(
      contactOf({ 'contact:phone': '0123 45', 'contact:website': 'https://a.example' }),
    ).toEqual({ phone: '0123 45', website: 'https://a.example' });
  });

  it('knows neither where nothing can be stored', () => {
    const nothing = { phone: undefined, website: undefined };

    expect(contactOf({})).toStrictEqual(nothing);
    expect(contactOf({ phone: 'by letter', website: 'javascript:alert(1)' })).toStrictEqual(
      nothing,
    );
  });
});

describe('withoutUnknown', () => {
  it('leaves out what is not known, and nothing else', () => {
    expect(withoutUnknown({ phone: undefined, minute: 0, name: '' })).toStrictEqual({
      minute: 0,
      name: '',
    });
  });
});
