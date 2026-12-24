'use strict';

const { isLoopbackWebUrl } = require('./loopbackUrl');

describe('isLoopbackWebUrl', () => {
  it.each([
    'http://127.0.0.1:43123/path',
    'http://localhost:7000',
    'https://localhost',
    'http://[::1]:7000',
  ])('accepts %s', (url) => {
    expect(isLoopbackWebUrl(url)).toBe(true);
  });

  it.each([
    ['a remote host', 'https://maps.example.com'],
    ['a host that only starts with localhost', 'http://localhost.example.com'],
    ['credentials in front of a remote host', 'http://localhost@example.com'],
    ['a loopback IP outside the allowed set', 'http://127.0.0.2'],
    ['a protocol other than http(s)', 'ftp://localhost'],
    ['a value that is not a URL', 'localhost'],
  ])('refuses %s', (_label, url) => {
    expect(isLoopbackWebUrl(url)).toBe(false);
  });
});
