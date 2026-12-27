'use strict';

const { geocodingSettings, overpassSettings } = require('./geocodingSettings');

const PUBLIC_SERVER = 'https://nominatim.example.org';
const USER_AGENT = 'BikeBuddy (+https://bikebuddy.example.org/)';

function settingsFor(environment) {
  const logError = vi.fn();
  return { settings: geocodingSettings(environment, logError), logError };
}

describe('geocodingSettings', () => {
  it.each([
    [{}],
    [{ GEOCODING_URL: '', GEOCODING_USER_AGENT: '' }],
    [{ GEOCODING_USER_AGENT: USER_AGENT }],
  ])('is off without a word for %j', (environment) => {
    const { settings, logError } = settingsFor(environment);

    expect(settings).toEqual({ enabled: false });
    expect(logError).not.toHaveBeenCalled();
  });

  it.each([PUBLIC_SERVER, 'http://127.0.0.1:43123', 'http://localhost:8080'])(
    'is on for %s with a User-Agent',
    (url) => {
      const { settings, logError } = settingsFor({
        GEOCODING_URL: url,
        GEOCODING_USER_AGENT: USER_AGENT,
      });

      expect(settings).toEqual({ enabled: true, url, userAgent: USER_AGENT });
      expect(logError).not.toHaveBeenCalled();
    },
  );

  it('takes a URL that ends in a slash, without it', () => {
    const { settings } = settingsFor({
      GEOCODING_URL: `${PUBLIC_SERVER}/`,
      GEOCODING_USER_AGENT: USER_AGENT,
    });

    expect(settings).toEqual({ enabled: true, url: PUBLIC_SERVER, userAgent: USER_AGENT });
  });

  it.each([undefined, '', '  '])('is off and says so once for the User-Agent %j', (userAgent) => {
    const { settings, logError } = settingsFor({
      GEOCODING_URL: PUBLIC_SERVER,
      GEOCODING_USER_AGENT: userAgent,
    });

    expect(settings).toEqual({ enabled: false });
    expect(logError.mock.calls).toEqual([
      ['Place search is off: GEOCODING_USER_AGENT must name this app'],
    ]);
  });

  it.each([
    ['a remote server without TLS', 'http://nominatim.example.org'],
    ['another protocol', 'ftp://localhost'],
    ['a value that is not a URL', 'nominatim.example.org'],
  ])('is off and says so once for %s', (_label, url) => {
    const { settings, logError } = settingsFor({
      GEOCODING_URL: url,
      GEOCODING_USER_AGENT: USER_AGENT,
    });

    expect(settings).toEqual({ enabled: false });
    expect(logError.mock.calls).toEqual([
      ['Place search is off: GEOCODING_URL must be an https URL or name a loopback host'],
    ]);
  });

  it('writes to the error console unless told otherwise', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      geocodingSettings({ GEOCODING_URL: PUBLIC_SERVER });
      expect(consoleError).toHaveBeenCalledTimes(1);
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe('overpassSettings', () => {
  const OVERPASS_URL = 'https://overpass.example.org/api/interpreter';

  it('is on with an address and a User-Agent of its own, and off without', () => {
    const logError = vi.fn();
    const OVERPASS_USER_AGENT = USER_AGENT;

    expect(overpassSettings({ OVERPASS_URL, OVERPASS_USER_AGENT }, logError)).toEqual({
      enabled: true,
      url: OVERPASS_URL,
      userAgent: USER_AGENT,
    });
    expect(overpassSettings({ OVERPASS_USER_AGENT }, logError)).toEqual({ enabled: false });
    expect(logError).not.toHaveBeenCalled();
  });

  it('says what is off, and by which setting', () => {
    const logError = vi.fn();

    overpassSettings({ OVERPASS_URL, GEOCODING_USER_AGENT: USER_AGENT }, logError);
    overpassSettings({ OVERPASS_URL: 'http://overpass.example.org' }, logError);

    expect(logError.mock.calls).toEqual([
      ['The search for places on the way is off: OVERPASS_USER_AGENT must name this app'],
      [
        'The search for places on the way is off: OVERPASS_URL must be an https URL or name a loopback host',
      ],
    ]);
  });
});
