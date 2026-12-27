'use strict';

const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');
const { resolve } = require('node:path');
const { assertEmulatorTargets } = require('./emulatorGuard');
const { startOidcProvider } = require('./oidcProvider');
const { GEOCODING_USER_AGENT, startGeocodingStub } = require('./geocodingStub');
const { OVERPASS_USER_AGENT, startOverpassStub } = require('./overpassStub');
const { startRoutingStub } = require('./routingStub');
const { openForSpecs, removeLimits } = require('./sharedLimits');
const { Values: localSettings } = JSON.parse(
  readFileSync(resolve(__dirname, '..', '..', 'local.settings.json.example'), 'utf8'),
);

// Its own port: a dev host on :7071 (often SKIP_AUTH) is never reused or disturbed.
const HOST_PORT = 7072;
const API_BASE_URL = `http://localhost:${HOST_PORT}/api/v1`;
const HEALTH_URL = `${API_BASE_URL}/health`;
const HOST_START_TIMEOUT_MS = 150_000;
const functionsDirectory = resolve(__dirname, '..', '..');

// Fixed test values: the tenant only names the (unused) Entra URL; the audience is what tokens carry.
const TEST_ENTRA_SETTINGS = {
  ENTRA_TENANT_SUBDOMAIN: 'integration-test',
  ENTRA_TENANT_ID: '00000000-0000-4000-8000-000000000067',
  ENTRA_CLIENT_ID: 'integration-test-client',
};

async function isUp() {
  try {
    const response = await fetch(HEALTH_URL);
    return response.ok;
  } catch (error) {
    // Nothing listening yet: fetch rejects with a TypeError whose cause is the socket error.
    if (error instanceof TypeError) return false;
    throw error;
  }
}

async function waitForHealth(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isUp()) return true;
    await sleep(2000);
  }
  return false;
}

function stopProcessGroup(child) {
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

/**
 * Core Tools lets a non-empty environment variable win over local.settings.json, so each of these
 * replaces whatever the developer's settings say, SKIP_AUTH included.
 */
function hostEnvironment({
  metadataUrl,
  routingUrl,
  geocodingUrl,
  overpassUrl,
  cosmosConnectionString,
  blobConnectionString,
}) {
  return {
    ...process.env,
    ...TEST_ENTRA_SETTINGS,
    ENTRA_OIDC_METADATA_URL: metadataUrl,
    ROUTING_URL: routingUrl,
    GEOCODING_URL: geocodingUrl,
    GEOCODING_USER_AGENT,
    OVERPASS_URL: overpassUrl,
    OVERPASS_USER_AGENT,
    FUNCTIONS_REQUEST_BODY_SIZE_LIMIT: localSettings.FUNCTIONS_REQUEST_BODY_SIZE_LIMIT,
    // The isolation specs read and export the owner's data after every request.
    DOWNLOAD_RATE_LIMIT_PER_HOUR: localSettings.DOWNLOAD_RATE_LIMIT_PER_HOUR,
    REQUEST_RATE_LIMIT_PER_HOUR: localSettings.REQUEST_RATE_LIMIT_PER_HOUR,
    SKIP_AUTH: 'false',
    COSMOS_CONNECTION_STRING: cosmosConnectionString,
    BLOB_CONNECTION_STRING: blobConnectionString,
  };
}

async function startHost(environment) {
  const child = spawn('func', ['start', '--port', String(HOST_PORT)], {
    cwd: functionsDirectory,
    env: environment,
    stdio: 'inherit',
    detached: true,
  });
  if (!(await waitForHealth(HOST_START_TIMEOUT_MS))) {
    stopProcessGroup(child);
    throw new Error(
      `Functions host did not become healthy on :${HOST_PORT} within ${HOST_START_TIMEOUT_MS} ms`,
    );
  }
  return child;
}

// Starts a local OIDC issuer, routing, geocoding and Overpass stubs and an authenticated Functions host;
// Cosmos and Azurite must run.
module.exports = async function setup(project) {
  const { cosmosConnectionString, blobConnectionString } = assertEmulatorTargets();
  if (await isUp()) {
    throw new Error(`Port ${HOST_PORT} already serves a host this run did not configure; stop it`);
  }
  // db.js reads the emulator the host is about to be started against; the guard refuses anything else.
  process.env.COSMOS_CONNECTION_STRING = cosmosConnectionString;
  process.env.COSMOS_DATABASE ??= 'bikebuddy';
  await openForSpecs();

  const issuer = await startOidcProvider({ audience: TEST_ENTRA_SETTINGS.ENTRA_CLIENT_ID });
  let routing;
  let geocoding;
  let overpass;
  let host;
  try {
    routing = await startRoutingStub();
    geocoding = await startGeocodingStub();
    overpass = await startOverpassStub();
    host = await startHost(
      hostEnvironment({
        metadataUrl: issuer.metadataUrl,
        routingUrl: routing.url,
        geocodingUrl: geocoding.url,
        overpassUrl: overpass.url,
        cosmosConnectionString,
        blobConnectionString,
      }),
    );
  } catch (error) {
    await overpass?.close();
    await geocoding?.close();
    await routing?.close();
    await issuer.close();
    throw error;
  }

  project.provide('integration', { apiBaseUrl: API_BASE_URL, signing: issuer.signing });
  return async () => {
    stopProcessGroup(host);
    await removeLimits();
    await overpass.close();
    await geocoding.close();
    await routing.close();
    await issuer.close();
  };
};
