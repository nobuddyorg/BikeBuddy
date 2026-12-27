# Host your own copy

BikeBuddy is free to copy: the [MIT License](../../LICENSE) lets you run it for
yourself, your friends or anyone else, unchanged or changed, without asking.
Your copy has its own riders, its own data and its own bill, and you are its
admin. There is no support for it.

This guide takes you from nothing to a running copy. You need no programming,
but you will edit a few lines of text and paste commands.

**Before you start:** the steps come from the code and from the official pages
linked in each one. Nobody has yet reported walking through all of them in an
empty Azure account. [What nobody has checked](#what-nobody-has-checked) names
the uncertain spots, and [If something fails](#if-something-fails) the likely
ones.

## What you need

- A **GitHub account**. The free plan is enough, as long as your copy of the
  code is public.
- An **Azure account** with a subscription in which you are **Owner**, as you are
  after signing up yourself, and a payment card. A free trial account stops
  everything when its credit or its 30 days are over, so
  [switch it to pay-as-you-go](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/upgrade-azure-subscription)
  before that.
- One **email address** that alerts go to, and one you are willing to publish as
  the contact in your privacy notice. They can be the same.

## What it costs

GitHub, sign-in and the map services are free at this size. Azure bills about
**€2 a month** even when nobody rides, for the check that tells you when the
site is down, and a few cents to a few euros more with use: 1 GB of photos costs
about 2 cents a month.

Two limits in the code protect you: 20 riders and 250 MB of space each, which
you can change on [your admin page](#9-become-the-admin), and a budget of 5 a month in your currency,
which mails you and then switches the site off. The budget reacts a day or two
late and needs [step 8](#8-let-the-budget-switch-the-site-off) to work at all.
What can happen in between, with the arithmetic, is in the
[cost report](../cost-report.md#worst-case-per-month).

## 1. Copy the code

1. On <https://github.com/nobuddyorg/BikeBuddy>, press **Fork**, then **Create
   fork** ([GitHub's guide](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/fork-a-repo)).
2. Keep the name `BikeBuddy`. It becomes part of the address,
   `https://<your GitHub name>.github.io/BikeBuddy/`. With another name, use that
   one wherever this guide says `BikeBuddy` in an address or a folder.
3. Leave the **Actions** tab alone for now: workflows are off in a new fork, and
   they should stay off until step 6.

## 2. Prepare Azure

Open [Azure Cloud Shell](https://shell.azure.com) and choose **Bash**. It runs in
the browser, is signed in as you, and has everything this guide needs. If you
have several subscriptions, pick one first with
`az account set --subscription "<name>"`.

Two things to know about it. If it does not start in a new subscription,
[register `Microsoft.CloudShell`](https://learn.microsoft.com/en-us/azure/cloud-shell/get-started/ephemeral)
in the portal first. And without a storage account of its own it forgets all
files when it closes, which it also does after 20 idle minutes. If the folder
`BikeBuddy` is gone later on, fetch it again with the `git clone` line below.

1. **Switch on the Azure services** BikeBuddy uses. A new subscription has most
   of them off, and the deploy does not do it for you
   ([resource providers](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/resource-providers-and-types)):

   ```bash
   for service in Storage DocumentDB Web Insights OperationalInsights AlertsManagement Logic AzureActiveDirectory; do
     az provider register --namespace "Microsoft.$service" --wait
   done
   ```

2. **Get your fork, and create the place for the deploy's own notes.** OpenTofu,
   the tool that creates everything in Azure, keeps a list of what it made in a
   small storage account. Invent a name for it that nobody in the world has yet:
   3 to 24 characters, only small letters and digits.

   ```bash
   git clone https://github.com/<your GitHub name>/BikeBuddy && cd BikeBuddy
   ./buddy.sh infrastructure setup-state <the name you invented>
   ```

   Then show its key and keep it for step 5 as `TF_BACKEND_ACCESS_KEY`:

   ```bash
   az storage account keys list -g bikebuddy-tfstate-rg -n <the name you invented> \
     --query '[0].value' -o tsv
   ```

3. **Create the account GitHub deploys with**
   ([service principals](https://learn.microsoft.com/en-us/cli/azure/azure-cli-sp-tutorial-1)):

   ```bash
   az ad sp create-for-rbac --name bikebuddy-ci --role Contributor \
     --scopes "/subscriptions/$(az account show --query id -o tsv)"
   az account show --query id -o tsv
   ```

   Keep `appId`, `password` and `tenant` from the first answer, and the
   subscription ID from the second, for step 5. The password is shown only once
   and gives full access to the subscription, except for handing out rights:
   store it like one.

Do not create a resource group called `bikebuddy-rg` yourself. The deploy
creates it and stops if it is already there.

## 3. Set up sign-in

Riders sign in through **Microsoft Entra External ID**, a user directory of your
own, separate from your Azure account. All of this happens in the
[Microsoft Entra admin center](https://entra.microsoft.com).

### The directory

[Create an external tenant](https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-create-external-tenant-portal):

1. **Entra ID → Overview → Manage tenants → Create → External → Continue**, then
   **Use Azure Subscription**. The 30-day trial is no basis for a site that is to
   stay.
2. Enter a **Tenant Name**, which riders see, and a **Domain Name**. The country
   cannot be changed later.
3. Choose your subscription, and **Create new** for the resource group, for
   example `bikebuddy-login-rg`. Not `bikebuddy-rg`.
4. **Create**. This can take up to 30 minutes.
5. Switch to the new directory: **Settings** (the gear at the top) →
   **Directories + subscriptions** → **Switch**. Stay in it for the rest of
   step 3.
6. Under **Tenant overview**, note the **Tenant ID** and the first part of the
   **Primary domain**. For `ridesofanna.onmicrosoft.com` that is `ridesofanna`.
   They are `ENTRA_TENANT_ID` and `ENTRA_SUBDOMAIN` in step 5.

### The app

1. [Register it](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app):
   **Entra ID → App registrations → New registration**. Any name, **Single tenant
   only**, **Register**. Note the **Application (client) ID**: it is
   `ENTRA_CLIENT_ID` in step 5.
2. [Tell it your address](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri):
   **Authentication → Add Redirect URI → Single-page application**, and enter
   `https://<your GitHub name>.github.io/BikeBuddy/`, in small letters except for
   `BikeBuddy`, with the slash at the end. Sign-in fails on the smallest
   difference.
3. [Give it a permission of its own](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-configure-app-expose-web-apis):
   **Expose an API → Add** next to **Application ID URI**, keep the suggested
   `api://<client ID>` and **Save**. Then **Add a scope**: the name must be
   exactly `access_as_user`; **Admins and users**; any texts; **Enabled**.
4. Under **Manifest**, find `requestedAccessTokenVersion` inside `api`, set it to
   `2` and save. With `null` or `1` the API refuses every sign-in.
5. [Allow it for everybody](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-configure-app-access-web-apis):
   **API permissions → Add a permission → My APIs →** your app **→ Delegated
   permissions → `access_as_user` → Add permissions**, then **Grant admin
   consent**. Riders in an external directory cannot consent themselves.
6. Optional: **Token configuration → Add optional claim → Access → email**, so
   that a rider's profile shows the email address from the start.

### The sign-up page

1. [Create the user flow](https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-user-flow-sign-up-sign-in-customers):
   **Entra ID → External Identities → User flows → New user flow**. Any name;
   **Email Accounts**, with a password or a one-time passcode; under **User
   attributes → Show more**, tick **Display Name**, so that the admin page can
   show names.
2. [Connect it to the app](https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-user-flow-add-application):
   open the flow, **Applications → Add application**, and choose your app.

### Deleting accounts

When a rider deletes their account, the site removes their data at once, and a
daily GitHub job removes the sign-in account. The job needs a second app, in the
same directory:

1. **App registrations → New registration**, for example `bikebuddy-deletions`,
   **Single tenant only**. Note its client ID.
2. **API permissions → Add a permission → Microsoft Graph → Application
   permissions → `User.ReadWrite.All`**, then **Grant admin consent**.
3. **Certificates & secrets → New client secret**. Copy the **Value**, which is
   shown only once.

Whoever has this secret can delete every rider's sign-in account. Use the
directory for nothing else.

Now **switch back to your own directory**, the way you came. The Azure pages and
Cloud Shell in the next steps need it.

## 4. Put your names into your copy

The code names the original site in a few places, and your copy does not work,
or is not yours, until they are changed:

| File                                        | What it names                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| `infrastructure/main.tf`                    | the storage account from step 2                                                      |
| `infrastructure/variables.tf`               | `budget_start_date`, which must be the first day of the current month                |
| `infrastructure/functions.tf`               | the address allowed to call the API; your site's name for the route and place search |
| `infrastructure/storage.tf`                 | the address allowed to load photos                                                   |
| `infrastructure/tests/transport.tftest.hcl` | the same names, checked by a test                                                    |
| `frontend/src/index.html`                   | the address shown when somebody shares the link, and the links to the legal notice   |
| `frontend/src/404.html`                     | the folder that unknown addresses lead back to                                       |
| `frontend/src/privacy.html`                 | who runs the site, and their email address                                           |
| `e2e/tests/privacy.spec.ts`                 | the same email address, checked by a test                                            |

Do it in Cloud Shell, in the `BikeBuddy` folder. Fill in the first five lines,
then paste the whole block. Made a mistake? Correct the five lines and paste it
again; that works until the changes are published below:

```bash
STATE_ACCOUNT="<the name you invented in step 2>"
SITE="https://<your GitHub name in small letters>.github.io"   # no slash at the end
FOLDER="/BikeBuddy/"
CONTACT_NAME="<who runs this copy>"             # without & and #
CONTACT_EMAIL="<the address to publish>"

git checkout -- infrastructure frontend e2e     # undoes an earlier attempt
sed -i "s/bikebuddytfstate8769/$STATE_ACCOUNT/" infrastructure/main.tf
sed -i "s/2026-06-01T/$(date -u +%Y-%m)-01T/" infrastructure/variables.tf
sed -i '/github\.io/d; /Custom domain the GitHub Pages site/d' infrastructure/functions.tf
sed -i 's/, "https:\/\/nobuddyorg\.github\.io"//' infrastructure/storage.tf
sed -i 's#https://nobuddy\.org/about#privacy.html#' frontend/src/index.html e2e/tests/privacy.spec.ts
sed -i "s#https://nobuddy\.org/BikeBuddy/#$SITE$FOLDER#; s#https://nobuddy\.org#$SITE#" \
  infrastructure/functions.tf infrastructure/storage.tf \
  infrastructure/tests/transport.tftest.hcl frontend/src/index.html
sed -i "s#nobuddy\.org/BikeBuddy#${SITE#https://}${FOLDER%/}#" \
  infrastructure/functions.tf infrastructure/tests/transport.tftest.hcl
sed -i "s#/BikeBuddy/#$FOLDER#" frontend/src/404.html
sed -i "/<address id=\"privacy-controller\">/{n;s#.*#        $CONTACT_NAME<br />#}" frontend/src/privacy.html
sed -i "s/info@nobuddy\.org/$CONTACT_EMAIL/g" frontend/src/privacy.html e2e/tests/privacy.spec.ts
git diff
```

Read what `git diff` shows (press <kbd>q</kbd> to leave it). Every change should
name you or your site. Then publish it to your fork:

```bash
git config user.name "<your GitHub name>"
git config user.email "<your GitHub name>@users.noreply.github.com"
gh auth login && gh auth setup-git
git commit -am "chore: name this copy" && git push
```

Some places still name the original on purpose: `README.md`, `SECURITY.md` and
the bug report form are about the code, and `.github/workflows/gate.yml` offers
the test results to the original's Codecov page, which refuses them. None of it
stops your copy.

**Another region**, optional, and only now, before the first deploy: `location` in
`infrastructure/variables.tf` is where Azure keeps everything, `northeurope`. It
cannot be changed later without losing the data. It has to be one that
`az functionapp list-flexconsumption-locations -o table` lists, and the privacy
notice names Ireland, so change that too.

**Your own domain** instead of `github.io`: enter it under **Settings → Pages** in
your fork
([GitHub's guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages)).
Your copy then lies directly at that address, without a folder: use
`SITE="https://rides.example.org"` and `FOLDER="/"`, and
`https://rides.example.org/` as the redirect URI in step 3. If a domain already
belongs to your `<your GitHub name>.github.io` site, your copy appears below it by
itself: use that domain as `SITE`, keep `FOLDER`, and enter both together as the
redirect URI.

### Your privacy notice

`frontend/src/privacy.html` shows a notice in seven languages. After the block
above it names you, but its text was written for the original site. You are
responsible for the riders of your copy, so read it, and change what is not true
for you in `frontend/src/locales/*.json` (the entries starting with `privacy.`).
Which laws apply, for example whether you also have to publish a postal address,
depends on where you live and who uses the site. This guide is no legal advice.

The links called **Legal notice** then lead to this page too, as it names you. If you
publish a legal notice of your own, put its address into the three `link-legal-…`
links in `frontend/src/index.html`.

## 5. Tell GitHub the keys

In your fork:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions**
   ([GitHub's guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)).
2. **Settings → Secrets and variables → Actions → Secrets → New repository
   secret** ([GitHub's guide](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)),
   once for each:

   | Secret                  | Value                                           |
   | ----------------------- | ----------------------------------------------- |
   | `ARM_CLIENT_ID`         | `appId` from step 2                             |
   | `ARM_CLIENT_SECRET`     | `password` from step 2                          |
   | `ARM_TENANT_ID`         | `tenant` from step 2, **not** the one of step 3 |
   | `ARM_SUBSCRIPTION_ID`   | the subscription ID from step 2                 |
   | `TF_BACKEND_ACCESS_KEY` | the storage key from step 2                     |
   | `BUDGET_CONTACT_EMAIL`  | where alerts go; it stays private               |
   | `GRAPH_TENANT_ID`       | the Tenant ID from step 3                       |
   | `GRAPH_CLIENT_ID`       | the client ID of `bikebuddy-deletions`          |
   | `GRAPH_CLIENT_SECRET`   | the secret value of `bikebuddy-deletions`       |

3. The tab **Variables → New repository variable**. These three are public:

   | Variable          | Value                                                       |
   | ----------------- | ----------------------------------------------------------- |
   | `ENTRA_SUBDOMAIN` | the first part of the primary domain, such as `ridesofanna` |
   | `ENTRA_TENANT_ID` | the Tenant ID from step 3                                   |
   | `ENTRA_CLIENT_ID` | the client ID of the app itself                             |

4. **Settings → General → Features → Issues**: switch it on. A new fork has
   it off, and the job that deletes accounts reports its failures there.

Never write a secret into a file. Your fork is public.

## 6. Start it

1. **Actions** tab: confirm that you want to enable workflows.
2. In the list on the left, open **Deploy** and press **Enable workflow**. Do the
   same with **Account Deletions**. GitHub
   [switches off](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)
   everything that runs on a schedule in a new fork.
3. **CI Gate → Run workflow**, on `main`. It runs all the tests and tells you
   whether the edits of step 4 broke something. It takes 10 to 20
   minutes. Green is what you want. A red `prek` points at a changed file.
4. **Deploy → Run workflow**, on `main`. The first run creates everything, in this
   order: Azure, the API, the website, and a short check that both answer. If it
   fails, see [If something fails](#if-something-fails), then run it again: it
   continues where it stopped.

From now on, every change on `main` of your fork is tested and then goes live by
itself.

## 7. Check that it works

- The Deploy run is green, including its last job, **Smoke test**. It has checked
  that the API answers and refuses a stranger, and that the page is there.
- Open `https://<your GitHub name>.github.io/BikeBuddy/`, sign up, and upload a
  GPX file with a photo. **Plan a route** finds a place and draws a route.
- The privacy notice, linked at the top, names you.
- **Actions → Account Deletions → Run workflow** with **dry_run** ticked ends
  green. It proves that the job reaches your database, not that the deletion app
  is right: for that, delete a second, made-up account and see whether the job is
  green on the next two days.

## 8. Let the budget switch the site off

Without this step you only get mails when the budget is spent, and the site keeps
running and costing. The deploy may not hand out rights, so you do it once, in
Cloud Shell:

```bash
az role assignment create \
  --assignee-object-id "$(az resource show -g bikebuddy-rg -n bikebuddy-budget-stop \
    --resource-type Microsoft.Logic/workflows --query identity.principalId -o tsv)" \
  --assignee-principal-type ServicePrincipal \
  --role "Website Contributor" \
  --scope "$(az functionapp list -g bikebuddy-rg --query '[0].id' -o tsv)"
```

By hand: in the [Azure portal](https://portal.azure.com), open the Function App
`bikebuddy-api-…`, **Access control (IAM) → Add role assignment → Website
Contributor → Managed identity → Logic app → `bikebuddy-budget-stop`**.

Try it: open the Logic App `bikebuddy-budget-stop` and press **Run**. The
Function App should show **Stopped** a moment later. Press **Start** there
afterwards; nothing else starts it again, not even a new month.

The amount is `budget_amount` in `infrastructure/variables.tf`. Set it to what you
are willing to lose, not to what you expect, but above your normal bill.

## 9. Become the admin

The admin sees all riders with name and used space, sets the two limits, gives
single riders **More space**, and can **Pause new riders**. Nobody can make themselves admin
through the app; it is an entry in the database:

1. Sign in to your copy once, so that your entry exists.
2. In the Azure portal, open the Cosmos DB account `bikebuddy-cosmos-…` →
   [**Data Explorer**](https://learn.microsoft.com/en-us/azure/cosmos-db/data-explorer)
   → `bikebuddy` → `users` → **Items**.
3. Open the entry with your name or email address. Do not touch the one whose
   `id` is `service.limits`: it holds the limits.
4. Add a line after the first `{`, with the comma, then press **Update**:

   ```json
   "role": "admin",
   ```

5. Reload BikeBuddy. Your account (**You**, at the lower left; in the bar on a phone) now has the button
   **Riders and limits**. What the page can do is in the
   [user guide](user-guide.md#run-bikebuddy-as-its-admin).

Do it soon: until an admin has signed in, the limit on riders counts, but
everybody has 5 GB of space instead of 250 MB. To take the role away, delete the
line.

Sign-up is open to anyone who finds the address. For a copy only for friends, let
them sign up first and then switch on **Pause new riders**.

## The free services you depend on

The map, the routes and the place search come from volunteers who pay for the
servers with donations, the weather from a small company and a public authority. They
may block a site that breaks their rules, and your
copy is a site of its own that has to keep them. **Read them before you open it
to others:**

| Service                                       | Rules                                                                                                        | What matters most                                                                                                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Map pictures, OpenStreetMap Foundation        | [Tile usage policy](https://operations.osmfoundation.org/policies/tiles/)                                    | Keep "© OpenStreetMap contributors" visible on the map; never load tiles in advance or for offline use                                                                                                                           |
| Place search, Nominatim, the same foundation  | [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/)                           | At most 1 request a second for the whole site; no search while typing; a User-Agent that names your site; a moderate number of users                                                                                             |
| Routes, Valhalla run by FOSSGIS e.V.          | [Terms of use](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) (English further down) | At most 1 request a second; an email address of the operator that is easy to find; a User-Agent that names your site; a link to [report map errors](https://www.openstreetmap.org/fixthemap); no commercial site built around it |
| Places on the way, Overpass on dresel.systems | [Questions and answers](https://ovp.dresel.systems/faq.html) (German)                                        | Run by one person in Germany, for Europe only and without a promise: few requests, one at a time, a User-Agent that names your site                                                                                              |
| Forecast, Open-Meteo                          | [Terms](https://open-meteo.com/en/terms)                                                                     | **Non-commercial use only**: a site with advertising or subscriptions must [take the weather out](#take-out-the-weather). Keep "Weather data by Open-Meteo.com" with its link beside the data                                    |
| Rain map, Deutscher Wetterdienst              | [Legal notice](https://www.dwd.de/EN/service/legal_notice/legal_notice.html)                                 | Keep the source "Deutscher Wetterdienst" beside the pictures                                                                                                                                                                     |

BikeBuddy shows the credits, spaces its requests a second apart (each of the at
most two servers for itself, so two a second are possible for a moment), asks for places
on the way one after the other, and names your site as you set it in step 4. The planner links to where errors in the map
are reported.

If a service asks you to stop, or your copy grows: `GEOCODING_URL` in
`infrastructure/functions.tf` points the place search to another Nominatim
server, or [switches it off](infrastructure.md#switch-off-place-search). The same goes
for `OVERPASS_URL` and the [places on the way](infrastructure.md#switch-off-places-on-the-way),
whose operator the privacy notice names. The
addresses of the map (`frontend/src/ui/map.js`, and the security policy in
`frontend/src/index.html`) and of the routing server
(`functions/src/lib/routingUrl.js`) are in the code. GitHub Pages has
[limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
too, and is not meant for running a business.

### Take out the weather

Open-Meteo counts a site as commercial if it has advertising or subscriptions. Such a
copy takes its forecast out. The rain map may stay: the Deutscher Wetterdienst allows
it to any site that names the source.

1. In `frontend/src/ui/weatherData.js`, set `SHOWS_WEATHER` to `false`. Then
   no forecast is asked for, and the app shows no weather and no advice about it.
2. In `frontend/src/index.html`, delete `https://api.open-meteo.com` from the security
   policy, so that no page can ask it, and the help entry `help-weather`.
3. In `frontend/src/privacy.html`, delete the item `privacy.recipientsWeather`.

The tests of the forecast fail after that: `trip-weather.spec.ts`, two in
`rain-map.spec.ts` that compare it with the pictures, and one of the security policy in
`productionCspPage.test.js`. Delete them too.

## Keep it running

- **Updates.** On your fork's page, **Sync fork → Update branch**
  ([GitHub's guide](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/syncing-a-fork)).
  If GitHub reports a conflict and offers a pull request, a line from step 4 has
  changed in the original too: keep your name in it. Never choose to discard
  your own commits, or your copy carries the original's names again. The update
  is tested and goes live by itself, at the latest with the daily run. Look
  through what changed first; now and then an update asks for a script to be run
  on the database ([design decisions, "Backfills"](../explanation/design-decisions.md#backfills)).
- **Do not change `budget_start_date` again.** It would replace the budget, and
  the deploy refuses to.
- **Every 60 days.** In a public repository where nothing happens for 60 days,
  GitHub switches the scheduled jobs off. Then deleted riders keep their sign-in
  account. Sync the fork from time to time, or enable the two workflows again as
  in step 6.
- **Once a year.** The password of `bikebuddy-ci` runs out after a year, the
  secret of `bikebuddy-deletions` on the date you chose. Put both in your
  calendar. New ones: `az ad sp credential reset --id <appId>`, and step 3,
  "Deleting accounts". Then replace them in GitHub.
- **Security.** Watch the original for changes. Nobody will tell you about them.

[Infrastructure](infrastructure.md) explains alerts, restoring data and starting
the site after a budget stop. [Configuration](../reference/configuration.md) lists
every setting.

## Stop it or remove it

**Stop:** the Function App → **Stop**. The site no longer answers, the data stays,
and only storage and the alerts are billed. Switch off the two workflows of step 6
as well, or the next deploy fails because the site does not answer.

**Remove everything**, in this order. It deletes all rides and photos of all
riders, so tell them first; the profile has an export.

1. In GitHub, **Settings → Actions → General → Disable actions**. Otherwise the
   daily deploy builds it again. The **Destroy** workflow is no help: the data is
   protected against it on purpose.
2. In Cloud Shell:

   ```bash
   az group delete -n bikebuddy-rg
   az lock delete -n tfstate-cannot-delete -g bikebuddy-tfstate-rg
   az group delete -n bikebuddy-tfstate-rg
   az ad app delete --id <appId of bikebuddy-ci>
   ```

3. In the Entra admin center, in your external directory: delete all users except
   yourself, the user flow and all app registrations, then
   [the directory](https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-delete-external-tenant-portal).
   Back in your own directory, delete `bikebuddy-login-rg`.
4. **Settings → Pages → Unpublish site**, then delete the fork if you like.
5. Look at **Cost Management → Cost analysis** a few days later. It should show
   nothing new.

## If something fails

| What you see                                                                     | Likely reason                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy: `MissingSubscriptionRegistration`, or a namespace that is not registered | Step 2, first point                                                                                                                                                                                                                                            |
| Deploy: the storage account of the state is not found, or 403 on it              | The name in `infrastructure/main.tf`, or `TF_BACKEND_ACCESS_KEY`                                                                                                                                                                                               |
| Deploy: an error about the budget                                                | `budget_start_date` is not in the current month. Or the subscription is new: budgets can take [up to 48 hours](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets) to become possible                           |
| Deploy: "the plan deletes or replaces resources"                                 | Something in `infrastructure/` was changed that cannot be changed later, such as the region: undo it. Or the first deploy broke off in the middle of creating something: while there is no data, delete `bikebuddy-rg` as in the next row and run Deploy again |
| Deploy: no capacity for Cosmos DB in the region                                  | Choose another `location`. Easy only while there is no data: first `az monitor log-analytics workspace delete -g bikebuddy-rg -n bikebuddy-logs --force`, because its name stays taken for 14 days otherwise, then `az group delete -n bikebuddy-rg`           |
| Deploy: the frontend job cannot find a Pages site                                | Step 5, first point                                                                                                                                                                                                                                            |
| Microsoft: `AADSTS50011`, the redirect URI does not match                        | Step 3, "The app", point 2                                                                                                                                                                                                                                     |
| Microsoft: an error about consent, or a page without sign-up                     | Step 3: the admin consent, or the user flow is not connected to the app                                                                                                                                                                                        |
| Signing in works, and then the app asks to sign in again                         | `requestedAccessTokenVersion` is not `2`, or the scope is not called `access_as_user`                                                                                                                                                                          |
| The page opens, and no tour or photo loads                                       | The address in `functions.tf` or `storage.tf` is not exactly the one in the browser, without the folder                                                                                                                                                        |
| Place search or routes are "not available"                                       | The service is down or has blocked you. See above                                                                                                                                                                                                              |

## License

The [MIT License](../../LICENSE) has one condition: keep its text and the
copyright line in your copy, which your fork does by itself. What others made
(Leaflet, Microsoft's sign-in library, the font, some icons) allows the same;
its notices are in
[`third-party-notices.txt`](../../frontend/src/third-party-notices.txt), which is
published with the site. Map data stays under OpenStreetMap's
[ODbL](https://www.openstreetmap.org/copyright).

The license is about the code and says nothing about the name and the logo. If
you open your copy to strangers, a name of its own keeps the two apart.

## What nobody has checked

Written from the code and the official pages in December 2026, and not clicked
through or run in Azure:

- the labels in the Microsoft and GitHub pages, which change often;
- the list of services in step 2, taken from what the infrastructure code uses and
  Microsoft's list of what is on from the start;
- whether the setting in **Manifest** and the consent in step 3 are already right
  in a new directory. Checking them does no harm;
- the two commands and the trial run in step 8;
- a first deploy into an empty subscription, from beginning to end.

Tested were the block of edits in step 4, on a copy of the code, for `github.io`
and for an own domain, and the tests that read those lines.
