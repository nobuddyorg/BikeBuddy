'use strict';

const { routingUrl } = require('./routingUrl');

const PUBLIC_SERVER = 'https://valhalla1.openstreetmap.de';

describe('routingUrl', () => {
  it.each([[{}], [{ ROUTING_URL: '' }]])('is the public server for %j', (environment) => {
    expect(routingUrl(environment)).toBe(PUBLIC_SERVER);
  });

  it.each(['http://127.0.0.1:43123', 'http://localhost:8002'])('honours %s', (override) => {
    expect(routingUrl({ ROUTING_URL: override })).toBe(override);
  });

  it.each([
    ['a remote host', 'https://routing.example.com'],
    ['a host that only starts with localhost', 'http://localhost.example.com'],
    ['credentials in front of a remote host', 'http://localhost@example.com'],
    ['a value that is not a URL', 'localhost'],
  ])('refuses %s', (_label, override) => {
    expect(() => routingUrl({ ROUTING_URL: override })).toThrow(
      'ROUTING_URL must name a loopback host',
    );
  });
});
