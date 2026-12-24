// @ts-check
'use strict';

const { isLoopbackWebUrl } = require('./loopbackUrl');

// Set by Azure on a deployed Function App.
const AZURE_INSTANCE_SETTINGS = ['WEBSITE_SITE_NAME', 'WEBSITE_INSTANCE_ID'];

// ENTRA_TENANT_SUBDOMAIN is the leading host label ("bikebuddy"), ENTRA_TENANT_ID the directory GUID.
function entraMetadataUrl(environment) {
  const subdomain = environment.ENTRA_TENANT_SUBDOMAIN;
  const tenantId = environment.ENTRA_TENANT_ID;
  return `https://${subdomain}.ciamlogin.com/${tenantId}/v2.0/.well-known/openid-configuration`;
}

// An override that is remote or inside Azure throws: falling back to Entra would hide the misconfiguration.
/** @param {Record<string, string | undefined>} environment */
function openIdConfigUrl(environment) {
  const override = environment.ENTRA_OIDC_METADATA_URL;
  if (!override) return entraMetadataUrl(environment);

  const azureSettings = AZURE_INSTANCE_SETTINGS.filter((name) => environment[name]);
  if (azureSettings.length > 0) {
    throw new Error(
      `ENTRA_OIDC_METADATA_URL must not be set in Azure (${azureSettings.join(', ')} is set)`,
    );
  }
  if (!isLoopbackWebUrl(override)) {
    throw new Error('ENTRA_OIDC_METADATA_URL must be an http(s) URL on localhost or a loopback IP');
  }
  return override;
}

module.exports = { openIdConfigUrl };
