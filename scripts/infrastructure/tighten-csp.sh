#!/usr/bin/env bash
# Description: (CI) Narrow index.html's CSP to this deployment's hosts, then stamp the release
# The repository keeps the development policy (any Azure host, Azurite); the published page allows
# exactly FUNCTIONS_URL, STORAGE_URL and ENTRA_SUBDOMAIN.ciamlogin.com (#560). The stamp comes last, as it
# covers every file as it is published; sw.js loads by it.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PAGE="${CSP_PAGE:-$ROOT/frontend/src/index.html}"
node "$ROOT/functions/scripts/production-csp.js" "$PAGE"
node "$ROOT/functions/scripts/stamp-release.js" "$PAGE"
