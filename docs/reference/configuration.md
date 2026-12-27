# Reference: Configuration

## Backend — `functions/local.settings.json` (or Function App settings)

| Setting                             | Purpose                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `COSMOS_CONNECTION_STRING`          | Cosmos DB account connection string                                           |
| `COSMOS_DATABASE`                   | Database name (`bikebuddy`)                                                   |
| `BLOB_CONNECTION_STRING`            | Blob Storage connection string (`UseDevelopmentStorage=true` locally)         |
| `ENTRA_TENANT_SUBDOMAIN`            | External ID subdomain, e.g. `bikebuddy` for `bikebuddy.ciamlogin.com`         |
| `ENTRA_TENANT_ID`                   | Directory (tenant) GUID                                                       |
| `ENTRA_CLIENT_ID`                   | App registration client id (also the token audience)                          |
| `SKIP_AUTH`                         | `"true"` skips JWT verification (local dev only)                              |
| `ENTRA_OIDC_METADATA_URL`           | Test issuer's metadata URL; loopback only, refused inside Azure               |
| `LOAD_PROFILING`                    | `"true"` logs per-request timings and RU for the load-test report             |
| `UPLOAD_RATE_LIMIT_PER_HOUR`        | Uploads (100, #549), collection and trip saves (300) per rider and hour       |
| `DOWNLOAD_RATE_LIMIT_PER_HOUR`      | Map loads, collection and trip reads, exports; only local stacks set it       |
| `REQUEST_RATE_LIMIT_PER_HOUR`       | All requests of a rider per hour; only local stacks set it                    |
| `ROUTING_URL`                       | Stand-in routing server for tests; loopback only, else startup fails          |
| `ROUTING_CLIENT_ID`                 | Optional app name for the public routing server (`X-Client-Id`, `User-Agent`) |
| `GEOCODING_URL`                     | Nominatim server for places and hotels nearby; unset, both are off            |
| `GEOCODING_USER_AGENT`              | Names this deployment to that server; unset, the search is off                |
| `OVERPASS_URL`                      | Overpass server for places on the way; unset, they are not available          |
| `OVERPASS_USER_AGENT`               | Names this deployment to that server; unset, they are not available           |
| `AzureWebJobsStorage`               | Functions host storage (`UseDevelopmentStorage=true` locally)                 |
| `FUNCTIONS_WORKER_RUNTIME`          | `node`                                                                        |
| `FUNCTIONS_REQUEST_BODY_SIZE_LIMIT` | Longest request body in bytes the host accepts (12 MiB); see below            |

`FUNCTIONS_REQUEST_BODY_SIZE_LIMIT` is a setting of the Functions host, whose own
default is 210 MB. It must leave room for a 10 MB upload with its multipart
framing, and no more, since the host parses a JSON body before any handler runs
(security.md, "Posture"). Production sets it in `infrastructure/functions.tf`,
a local stack and the integration suite in `local.settings.json.example`: change
both together. A longer body gets a bare `500` from the host, without an error
key.

The account-deletion job (`functions/scripts/process-deletions.js`) also reads
`GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID` and `GRAPH_CLIENT_SECRET`; the API never
does.

Unset, `ROUTING_URL` means FOSSGIS's public Valhalla server, on a local stack
too, for the planner and for the days of a trip; the integration suite sets it to
its own stub. Production leaves it unset and names itself in `ROUTING_CLIENT_ID`
(`infrastructure/functions.tf`); a fork must put its own site there
(design-decisions.md, "Route planner").

The `GEOCODING_*` settings work the other way round: only a deployment that sets
both has a place search. They are in `infrastructure/functions.tf`, not
variables, since both are public; a fork must put its own name in
`GEOCODING_USER_AGENT`. The URL must be `https:`, or `http:` on a loopback host;
any other value, or a URL without a User-Agent, is logged as an error at start
and leaves the search off. Both are empty in `local.settings.json.example`, so a
local stack answers a search with "not available"; the integration suite sets
them to its own stub.

The weather has no setting: the browser asks Open-Meteo and the Deutscher Wetterdienst
itself, without a key, and the API has no part in it. Their addresses are in the
security policy in `frontend/src/index.html`. Open-Meteo is free for non-commercial use
only; [how to take the weather out](../how-to/host-your-own.md#take-out-the-weather).

Two settings are no app setting but the site's address in `infrastructure/`: the
`cors` block in `functions.tf` lets the page call the API, and the `cors_rule` in
`storage.tf` lets it put a photo on a picture to share. Without the second one the
photos still show in the app, but a picture is made without them; that is also so
on a local stack until the full-stack suite has given Azurite such a rule
(`letPagesReadPhotos` in `e2e/tests-fullstack/store.ts`).

Set by the deploy via `infrastructure/` Tofu variables. The deployed app never
gets `SKIP_AUTH`, and the plan fails while any of the three `ENTRA_*` values
is empty, so a missing repository variable stops the deploy instead of
shipping an API without auth (#545; pinned by
`infrastructure/tests/auth.tftest.hcl`). Should `SKIP_AUTH` and Entra ever end
up set at once, the API refuses the bypass and every request fails with a 500
rather than silently serving all callers as the shared local dev user.

## The admin

The admin is whoever has `"role": "admin"` on their own user document. It is data,
not configuration, so that it is neither in this public repository nor in a
deployment's settings, and no endpoint can set it. To set it:

1. Sign in to BikeBuddy once, so that your user document exists.
2. In the Azure portal open the Cosmos DB account, then **Data Explorer**, the
   database, the container `users`, **Items**.
3. Open the item with your name and e-mail address, add the line
   `"role": "admin",` and choose **Update**.
4. Reload BikeBuddy. Your account (the avatar, top right) now has the button
   **Riders and limits**; its page's address is `#/admin`. This first visit also
   puts the space limit for the other riders into force.

Removing the line ends the role with the next request.

The same container holds the item `service.limits`: the limits and the list of
riders. Change them on the admin's page, not by hand. Should a hand edit have
left it unreadable (new riders and the admin's page answer an error, the log says
`The stored limits are not readable`), delete that one item. The app creates it
again from the user documents with the default limits: everybody keeps their
account, while changed limits, **Pause new riders** and **More space** need setting again.

## Frontend — `frontend/src/config.js` (generated)

| Field            | Purpose                                          |
| ---------------- | ------------------------------------------------ |
| `apiBaseUrl`     | API base URL (empty locally; SWA proxies `/api`) |
| `entraSubdomain` | External ID subdomain                            |
| `entraClientId`  | App registration client id                       |
| `entraTenantId`  | Directory id; its host is the token issuer       |
| `entraApiScope`  | `api://<clientId>/access_as_user`                |
| `devMode`        | `true` bypasses MSAL (local)                     |

Generated in CI by `./buddy.sh infrastructure generate-config`; locally copied
from `config.js.example`.

## GitHub Actions

- **Repository secrets:** `ARM_CLIENT_ID`, `ARM_CLIENT_SECRET`,
  `ARM_SUBSCRIPTION_ID`, `ARM_TENANT_ID`, `TF_BACKEND_ACCESS_KEY`, `BUDGET_CONTACT_EMAIL` (deploy);
  `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` (account-deletion
  job).
- **`ci` environment secrets:** `CODECOV_TOKEN`, `STRYKER_DASHBOARD_API_KEY`.
- **Variables** (public, required: the deploy fails while one is empty):
  `ENTRA_SUBDOMAIN`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`.

## Infrastructure variables (`infrastructure/variables.tf`)

`location` (default `northeurope`), `entra_*`, `budget_amount` (default 5),
`budget_contact_email` (required, no default; `deploy.yml` and `destroy.yml`
pass the `BUDGET_CONTACT_EMAIL` repository secret as `TF_VAR_budget_contact_email`,
and a locally run `tofu plan` needs the same environment variable),
`budget_start_date` (must lie in the month the budget is created in, and never
changes afterwards). What a fork has to change in the code itself is in
[Host your own copy](../how-to/host-your-own.md#4-put-your-names-into-your-copy).
