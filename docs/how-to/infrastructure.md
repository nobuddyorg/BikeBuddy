# Infrastructure (OpenTofu)

This page is about running the existing deployment. To set up one of your own from
nothing, follow [Host your own copy](host-your-own.md).

All Azure resources for BikeBuddy live in `infrastructure/`: the resource
group, Cosmos DB (serverless), Storage, the Flex Consumption Functions app and
a monthly budget alert. Production changes reach Azure one way only: merge to
`main`, and `.github/workflows/deploy.yml` applies them.

## Change the infrastructure

1. Edit `infrastructure/*.tf` on a branch.
2. Check it locally; none of these touch Azure resources:

   ```bash
   cd infrastructure
   tofu fmt -recursive
   tofu init -backend=false && tofu validate
   tofu test                            # plans against mock providers
   cd .. && ./buddy.sh quality iac      # TFLint + Trivy config scan
   ```

   With read access to the subscription and the state key (see
   [State backend](#state-backend)), `tofu plan` shows what the merge will do.
   Never `tofu apply` against production by hand.

3. In the PR, paste the plan's destroy/replace lines (or say there are none). A
   plan that destroys or replaces the Cosmos account or the storage account is
   a stop-and-ask: those hold every user's data.
4. Once CI Gate passes on `main`, `deploy.yml` runs `./buddy.sh infrastructure provision`:
   `tofu plan` with the Entra variables, a check that fails the deploy when
   the plan deletes or replaces any resource, then `tofu apply` of exactly
   that saved plan. It then publishes the
   Functions code (`infrastructure publish-functions`, remote build so `sharp`
   compiles for Linux) and the frontend.

A new scanner exception goes in `.trivyignore.yaml` with its reason and in
[design decisions](../explanation/design-decisions.md), "IaC scan exceptions".

## Destroy guards

The resource group, the Cosmos account, its database and its `users`, `tours`,
`tracks`, `plans`, `collections`, `collectionRoutes` and `deletions` containers, the storage
account and its `gpx-files` and `tour-images` containers carry `lifecycle { prevent_destroy = true }` (#543).
The app created `tour-images` before OpenTofu managed it, so
`./buddy.sh infrastructure provision` imports it into state once, before its
apply (#568). A change that would
replace or delete one fails at plan time instead of deleting user data. The
guards are never removed; a change that needs one gone is redesigned, or raised
with the maintainer first. A second guard covers every resource, guarded or
not: `provision` refuses a plan with any `delete` action (a replace is
delete+create) and lists what it would have removed, so a destructive change
never reaches production unattended.

## State backend

OpenTofu stores state in the Azure Storage account named in the `backend
"azurerm"` block of `infrastructure/main.tf`
(`bikebuddy-tfstate-rg`/`bikebuddytfstate8769`, container `tfstate`). CI and
local plans share it. It must exist before `tofu init`, so it is created once,
outside OpenTofu:

```bash
az login && az account set --subscription <SUB_ID>
./buddy.sh infrastructure setup-state <globally-unique-name>   # only for a new environment
```

then set `storage_account_name` in `main.tf`. The state resource group lives in
`westeurope`, independent of the app's `location` variable (default
`northeurope`). The script also turns on versioning and 30-day soft delete for
the state and puts a `CanNotDelete` lock on its resource group. It is
idempotent: rerun it with the existing account's name to apply those to an
environment set up before them.

## CI credentials

CI authenticates with a service principal. Its secret and the state key reach
only the jobs that use them (#561):

- the `ARM_*` variables and `TF_BACKEND_ACCESS_KEY` reach only the OpenTofu job;
- the Functions publish installs its pinned Core Tools before `azure/login`;
- the deletion job installs its packages without install scripts, and before
  `azure/login`.

Still to do: federated OIDC credentials in place of the secret, and a
principal scoped to the resource groups instead of the subscription. Both need
changes in Entra and Azure first.

```bash
az ad sp create-for-rbac --name bikebuddy-ci --role Contributor \
  --scopes /subscriptions/<SUB_ID>
```

Repository **secrets** (Settings → Secrets and variables → Actions):

| Secret                                                      | Value                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------ |
| `ARM_CLIENT_ID`                                             | service principal `appId`                                    |
| `ARM_CLIENT_SECRET`                                         | service principal `password`                                 |
| `ARM_TENANT_ID`                                             | service principal `tenant`                                   |
| `ARM_SUBSCRIPTION_ID`                                       | target subscription ID                                       |
| `TF_BACKEND_ACCESS_KEY`                                     | state storage account key                                    |
| `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` | app allowed to delete directory users (account-deletion job) |

The full list, including the `ci` environment secrets, is in
[Configuration](../reference/configuration.md#github-actions).

## Auth (Microsoft Entra External ID)

The repository **variables** `ENTRA_SUBDOMAIN`, `ENTRA_TENANT_ID` and
`ENTRA_CLIENT_ID` are required. A precondition on the Function App fails the
plan while any of them is empty, so a missing or renamed variable stops the
deploy rather than shipping an API without auth, and `SKIP_AUTH` is never part
of the deployed app settings (#545). No-auth mode exists only locally
(`SKIP_AUTH=true` in `functions/local.settings.json`).

## Web address

The site is at `https://bike.nobuddy.org/`, an origin of its own, so no other site on
`nobuddy.org` can read the sign-in tokens this one keeps in the browser. Its DNS record is
in `dns/main.tf`; `.github/workflows/dns.yml` applies it on `main` with the
organisation secret `CLOUDFLARE_DNS`. No state is stored: each run looks the record up
and imports it, so it never deletes one. Remove an old record by hand in Cloudflare.

To move to another address, in this order:

1. In Entra, add the new address, with its slash at the end, as a redirect URI of the
   single-page application.
2. Merge it into `dns/main.tf` and the CORS lists in `functions.tf` and `storage.tf`. From
   the deploy on, the old address can no longer reach the API.
3. As soon as the deploy is through, enter the custom domain under **Settings → Pages**, and
   tick **Enforce HTTPS** once the certificate is there. The old address then redirects.
4. Sign in at the new address, then remove the old redirect URI in Entra.

What a browser kept for the old address stays there: riders sign in again, reinstall the app,
and save trips for offline use again. Photos still waiting to upload must be sent before
the move.

## Switch off place search

The OpenStreetMap Foundation can ask an application to stop using its Nominatim
server. Two app settings in `functions.tf` control the search; without
`GEOCODING_URL` the API answers "not available" and the rest of the planner
keeps working.

1. At once, in Azure; changing an app setting restarts the app:

   ```bash
   az functionapp config appsettings delete -g bikebuddy-rg \
     -n "$(cd infrastructure && tofu output -raw functions_app_name)" \
     --setting-names GEOCODING_URL
   ```

2. Remove `GEOCODING_URL` from `infrastructure/functions.tf` through a pull
   request, before anything else merges: every deploy puts back what is there.

## Switch off places on the way

Petrol stations, food, viewpoints, sights, passes, workshops and camp sites come from an
Overpass server that a private person offers, and may end or ask to be left alone at any time.
Without `OVERPASS_URL` the API answers "not available right now", and everything
else keeps working, hotels nearby included. The steps are those above, with
`OVERPASS_URL` in place of `GEOCODING_URL`.

Another server is another value of `OVERPASS_URL` in
`infrastructure/functions.tf`. The privacy notice names who runs it and where
(`privacy.recipientsNearby` in all seven `frontend/src/locales/*.json`): change both
in one pull request.

## Restore user data

What stays recoverable, and for how long (#541; pinned by
`infrastructure/tests/backup.tftest.hcl`):

| Data                                    | Mechanism                                | Window        |
| --------------------------------------- | ---------------------------------------- | ------------- |
| Cosmos: every container                 | Continuous backup, point-in-time restore | 7 days        |
| Blobs: GPX files, photos, thumbnails    | Versioning, then soft delete             | 14 to 28 days |
| Blob containers                         | Container soft delete                    | 14 days       |
| OpenTofu state (`bikebuddy-tfstate-rg`) | Versioning, soft delete (`setup-state`)  | 30 days       |

Blobs have a range because the two run one after the other: a deleted file first
becomes a previous version, which a rule removes 14 days after the **upload**, and
is then soft-deleted for another 14 days ([cost report](../cost-report.md#deleted-files-are-billed-for-up-to-28-days)).

Past the window the data is gone for good, which is also what bounds how long
a deleted account's data lingers (design decisions, "Account deletion").

**Cosmos.** A point-in-time restore creates a **new** account; it never
overwrites the live one. Pick a timestamp just before the damage:

```bash
az cosmosdb restore --resource-group bikebuddy-rg \
  --account-name <live-account> --target-database-account-name <live-account>-restore \
  --restore-timestamp 2026-09-25T10:00:00Z --location northeurope
```

Read what you need from the restored account (the same database and
container names) and write it back into the live one with a reviewed one-off
script. The restored account is not in OpenTofu state: delete it once done.

**Blobs.** Versioning is on, so a deleted or overwritten blob lives on as a
previous version: in the portal, open the blob (list with **Show deleted
blobs** and versions), pick the version and **Make current version**. From the
CLI, `az storage blob list --include vd --prefix <userId>/` lists versions and
deleted blobs. A deleted container comes back with
`az storage container list --include-deleted` and
`az storage container restore --name <container> --deleted-version <version>`.

**State.** Restore the previous version of `tfstate/bikebuddy.tfstate` the same
way, then `tofu plan` to check it matches Azure before anything is applied.

## Budget

`budget.tf` creates a monthly consumption budget on the resource group
(`budget_amount`, default 5; `budget_contact_email`; `budget_start_date`) that
mails at 80 % forecast and 100 % actual spend. The address has no default: set
the `BUDGET_CONTACT_EMAIL` repository secret before deploying, or export
`TF_VAR_budget_contact_email` for a local `tofu plan`; an unset or malformed
value fails the plan. See the [cost report](../cost-report.md).

### Monitoring

`monitoring.tf` (#547) sends the API's requests, failures and log lines to
Application Insights (`bikebuddy-insights`), capped at 0.1 GB a day. Each of
these mails `budget_contact_email` through the `bikebuddy-ops` action group:

- more than 5 requests fail in 15 minutes, which includes the 503s the route
  planner answers while FOSSGIS's routing server is down, and those of the place
  search while Nominatim is down or the search is switched off;
- a token cannot be verified at all (the OIDC metadata or keys are
  unreachable), or more than 50 are rejected in 15 minutes.

A failed scheduled run of `process-deletions.yml` opens an issue, or comments
on the open one.

`health-check.yml` asks the website and `/api/v1/health` every 15 minutes, four
times before it counts as an outage. It opens one issue for each outage and
closes it once both answer again; its runs stay green. The issue is assigned to
the person the schedule runs as, so GitHub notifies them. GitHub starts
scheduled runs late or drops them: the two daily jobs started 7 to 8 hours late
at the end of December 2026, so an outage may be noticed hours later. It switches
the schedule off after 60 days without activity in the repository.

The availability test in `monitoring.tf` did this before and is switched off, as
each run is billed. To notice an outage within minutes again, set `enabled` of
the test and of its alert to `true`, for about €1.60 a month.

### Budget stop

At 100 % actual spend the budget also calls the action group
`bikebuddy-budget-stop`, whose Logic App stops the Function App (#549): the
site answers nothing until someone starts it again. Scale-out is capped
separately by `maximum_instance_count` (2) in `functions.tf`.

The Logic App calls Azure Resource Manager as its own system-assigned identity,
which needs **Website Contributor** on the Function App. The deploy principal
is only Contributor and cannot assign roles, so an Owner grants it once, after
the first deploy that creates the Logic App:

```bash
cd infrastructure
az role assignment create \
  --assignee-object-id "$(tofu output -raw budget_stop_principal_id)" \
  --assignee-principal-type ServicePrincipal \
  --role "Website Contributor" \
  --scope "$(tofu output -raw functions_app_id)"
```

Until then the Logic App's run history shows the stop failing with 403, and only
the emails go out. Replacing the Logic App gives it a new identity, which needs
the grant again.

After a stop, look at what spent the budget (Cost analysis, the Functions and
Cosmos metrics) before starting the app again; the budget does not restart it:

```bash
az functionapp start -g bikebuddy-rg -n "$(cd infrastructure && tofu output -raw functions_app_name)"
```

## Teardown

`.github/workflows/destroy.yml` (manual) runs `tofu destroy`. It fails unless
the `confirm` input is exactly `destroy bikebuddy-rg`, runs in the `destroy`
environment (add required reviewers to it under Settings → Environments), and
shares deploy's concurrency group. With the destroy
guards in place it cannot delete the data resources; that is the point. The
state-backend resource group (`bikebuddy-tfstate-rg`) is never touched by it.
