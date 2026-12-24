// @ts-check
'use strict';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const WEB_PROTOCOLS = new Set(['http:', 'https:']);

function isLoopbackWebUrl(value) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return WEB_PROTOCOLS.has(url.protocol) && LOOPBACK_HOSTS.has(url.hostname);
}

module.exports = { isLoopbackWebUrl };
