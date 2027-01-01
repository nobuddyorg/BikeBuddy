# BikeBuddy — Cost Report

**Target:** < €5 / month for a personal-scale deployment (a handful of users, a
few hundred tours, light daily traffic). What can go wrong, and how far, is in
[Worst case per month](#worst-case-per-month).

**Status:** _Projected_ from the architecture and the published free grants.
Replace the projections with Azure Cost Management figures once the app has run
for a month (see [Reviewing actual costs](#reviewing-actual-costs)).

> Free grants and prices change; confirm against the
> [Azure pricing pages](https://azure.microsoft.com/en-us/pricing/) for the
> deployment region (`location`, default `northeurope`).

---

## Summary

| Resource                    | Tier / billing                   | Free grant                                   | Projected cost             |
| --------------------------- | -------------------------------- | -------------------------------------------- | -------------------------- |
| GitHub Pages (frontend)     | Free for public repositories     | 100 GB bandwidth/mo soft limit               | **€0**                     |
| Microsoft Entra External ID | Monthly active users             | 50,000 MAU/mo (core features)                | **€0**                     |
| Azure Functions             | Flex Consumption (FC1) on-demand | 250,000 executions + 100,000 GB-s/mo per sub | **€0** (within free grant) |
| Cosmos DB                   | **Serverless** (pay-per-RU)      | none, but RU/storage are tiny here           | **~€0–1**                  |
| Blob Storage                | Standard, LRS, Hot               | none                                         | **~€0–0.50**               |
| Bandwidth (egress)          | pay-per-GB                       | 100 GB/mo                                    | **€0**                     |
| Monitoring                  | one log alert                    | 5 GB of logs, 10 metric alerts               | **~€0.50**                 |
| **Total**                   |                                  |                                              | **≈ €0.50–2 / month**      |

Almost every line is **€0** at this scale. **Monitoring** is a fixed amount;
**Cosmos DB** and **Blob Storage** meter real usage, and both are pennies for a
personal workload. No always-ready Functions instances are
configured, so nothing is billed while idle.

---

## Per-resource detail

### GitHub Pages — €0

Serves the static frontend (`frontend/src/`) from the repository. The browser
calls the Functions app directly; nothing proxies `/api` in production.

### Microsoft Entra External ID — €0

The core offering is free for the first **50,000 monthly active users**. A
personal app stays far below; no premium add-ons are used.

### Azure Functions — €0 (Flex Consumption)

The on-demand meters include a monthly free grant of **250,000 executions** and
**100,000 GB-seconds** per subscription. Each API call is one short execution;
light use is a few thousand executions a month. Cold starts are acceptable for
this app. The plan and instance memory are set in `infrastructure/functions.tf`,
and `maximum_instance_count` caps the scale-out at 2 instances (#549), about 32
requests at once: the hard ceiling on what a burst of traffic can cost. Both
running around the clock would come to roughly €8 a day
([calculated](#a-day-of-abuse), not seen on a bill), so the [budget stop](#budget-alert) is still needed; Azure's cost data
arrives late, so it can act a day or two after the spending.

### Cosmos DB — ~€0–1 (Serverless)

Serverless bills per **Request Unit (RU)** consumed plus storage.

- **Point reads** (id + partition key) cost ~1 RU: `GET /api/v1/tours/{tourId}`,
  the profile, every ownership check. A document with a long track costs more:
  a saved plan holds up to about 100 KB.
- **Writes** cost ~5–10 RU per document depending on size.
- **`GET /api/v1/tours`** is a single-partition query (partition key `/userId`)
  and never returns `heatmapData`, the cheapest shape.
- Every user-scoped query runs with a page size (`MAX_ITEMS_PER_REQUEST` in
  `functions/src/lib/db.js`), so one round trip stays bounded however many
  tours a user has. `ORDER BY c.createdAt` uses the range index from `/*`.
- The `tours` index policy in `infrastructure/cosmos.tf` excludes
  `/heatmapData/*` and `/images/*`: they are only ever read by id, and indexing
  them would inflate write RU and storage.
  `functions/scripts/init-cosmos.js` creates the same policy for the local
  emulator, whose vnext-preview build does not fully honour custom index
  policies, so the effect is only measurable on real Cosmos DB.
- Saved plans add one more container, which costs nothing by itself on
  serverless, and at most 100 plans or about 10 MB per rider. Their index leaves
  out `/points/*` and `/stops/*`. The list selects only a plan's name and
  figures, but Cosmos still loads the whole documents: an estimated 1,000 RU for
  100 plans, not measured.
- Collections and trips add two containers, which cost nothing by themselves, and at most 100 documents of 100,000
  characters each per rider: a collection is 100 KB in Latin letters, a trip with every
  list at its limit 270 KB, and 470 KB in Chinese characters (calculated from the schema),
  so 47 MB for 100 of them. By the same rule of thumb the list of a full account is an
  estimated 1,000 RU in the first case and up to 4,700 in the last, not measured; it is
  read once per page load, from the budget it shares with the map, so the
  [worst case](#worst-case-per-month) stays as it is. Opening one adds a query for
  its tours. Saves are limited to 300 at once, then one every 12 seconds. Whether one
  more fits is a count, which Cosmos answers from its index for a few RU; reading the
  ids would load all 100 documents. One too many is written and deleted again, up to
  500 RU.
- A trip of 28 days with every list full is 64 KB, the longest route of a day 104 KB,
  and 10.5 KB without its points (measured on the test fixture). By Microsoft's rule
  of thumb of 10 RU to read and 50 RU to write 100 KB, all of these are estimates, as
  the emulator answers 1 RU for everything:

  | Request                                 | RU, a trip of 64 KB          | One of 470 KB |
  | --------------------------------------- | ---------------------------- | ------------- |
  | Open a trip of 28 days                  | up to 300: a read, a query   | up to 340     |
  | Save it                                 | about 45                     | about 280     |
  | Calculate and store a day               | about 80                     | about 160     |
  | Read a stored day                       | about 20                     | about 60      |
  | Clean up at 300 routes, before the next | up to 3,800 (100 such trips) | up to 7,800   |
  | Delete a route, then or with its trip   | about 60                     | about 60      |

  Opening one shares the map's budget, and so does the clean-up, which only a rider at
  the limit causes. Both cost less than a read of the map with a full account, so the
  [worst case](#a-day-of-abuse) stays as it is. The rest is far below the 1,000 RU that
  it reckons with for any other request. A route is deleted once for each time it was
  stored.

  Measured with 28 days of which 21 are ridden, and the straight roads of the routing
  stub: 76 KB to open the trip (21 KB if compressed), at most two requests to Cosmos, and
  90 KB once for the routes of all its days. Real roads bend, so the 360 KB of
  28 days at every limit are the upper end.

- 300 day routes are at most 31 MB per rider, and 100 of the largest trips 47 MB: for 20
  riders at both limits 1.6 GB or about €0.36 a month, and €0.73 for reading the list at
  30 visits each. A data export grows by the same 78 MB at most.
- On the road, each tick, skip or note is one save of the trip, as any other change, and a photo or
  **Mark as ridden** an upload as from the tour itself. A page that is offline asks the health
  endpoint every half minute, at most 120 executions an hour and none of them with Cosmos; without a
  network they do not even arrive. The copy on the device costs nothing here.
- A picture to share costs nothing but one more download of its photo: it is made
  in the browser.

At a few hundred tours and light traffic this stays well under €1. Per-request
RU is measured, not guessed: see [load testing](how-to/load-testing.md) and the
query-cost guard in the integration suite.

### Blob Storage — ~€0–0.50 (LRS, Hot)

Two data containers: `gpx-files` and `tour-images` (plus `deployments` for the
Functions package). Images are resized to ≤ 2000 px JPEG before storage, and
originals are never kept, so a few hundred photos and GPX files come to a few
hundred MB. They are served through short-lived SAS URLs, never a public
container. Soft delete and versioning (#541) bill deleted files on, at
the same rate, for [up to 28 days](#deleted-files-are-billed-for-up-to-28-days).
Cosmos continuous backup at the 7-day tier carries no backup-storage charge.

### Monitoring — ~€0.50

`infrastructure/monitoring.tf` (#547) sends the Functions host's requests,
failures and console output to workspace-based Application Insights. Both the
Log Analytics workspace and Application Insights cap ingestion at 0.1 GB a
day, which stays inside the workspace's free monthly ingestion (0.1 × 31 = 3.1 GB of
5 GB). What costs, whether anybody rides or not:

- one log alert on token failures, evaluated every 15 minutes: €0.46;
- two metric alerts (failed requests, and the one switched off): within the 10 free ones.

Whether the site answers at all is asked by `.github/workflows/health-check.yml`, every 15
minutes and free in a public repository. The Azure availability test that did it before is
switched off: it cost €1.58 a month (2,880 runs × €0.000547). The price of the saving is that
GitHub starts scheduled runs late or drops them, so an outage can be noticed
[hours later](how-to/infrastructure.md#monitoring).

### Route planner — €0

Routes come from FOSSGIS's public Valhalla server and places from the
OpenStreetMap Foundation's public Nominatim server, both free under a fair-use
policy the API paces itself for (design decisions, "Route planner"). Nothing
switches to a paid service if either is down. A new trip of 12 riding days asks for
12 routes, a hotel moved for the day before and after it, and renaming, new dates,
undo and a copy of the trip for none. Looking for closed roads takes two more routes for
an opened day that leads over a road with opening times, once for each date and hour. On the road,
each **Straight to the hotel** or skipped stop takes one, which is not stored.

### Weather — €0

The rider's browser asks Open-Meteo and the Deutscher Wetterdienst itself, so the weather
causes no execution, storage or traffic in Azure. Both are free, Open-Meteo for
non-commercial use only. Opening a trip of 12 days takes one request with 36 places, which
Open-Meteo counts as 36 of the 10,000 a day it allows each address, and the
rain map of a day 24 pictures, however often it is played.

### Bandwidth (egress) — €0

Azure includes **100 GB/mo** outbound free. Small JSON payloads and a few
resized images stay far below this.

---

## Worst case per month

Three different questions, kept apart: what BikeBuddy costs when every account is
taken and every rider's space is full; what somebody with a valid account can
cost on purpose; and what the budget stop changes about that.

The limits meant here: 20 riders, the admin with 5 GB, everybody else with
250 MB, or with 5 GB where the admin has allowed more space. Before them, any
number of people could sign up, with 5 GB each.

| Case                                                                 | With the limits                                              | Before them                                       |
| -------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------- |
| Every account taken, all space full, normal use                      | **about €3 a month**, about €5 if all have more space        | no upper end: €0.10 a month more per full account |
| One account abusing it for a month, budget stop **working**          | **about €45**, once, then the site is off                    | about €560                                        |
| All riders abusing it together, budget stop **working**              | about €450, once, then the site is off                       | about €690                                        |
| One account abusing it for a month, budget stop **without its role** | **about €680**, and every further month                      | about €8,300                                      |
| All riders abusing it together, budget stop **without its role**     | about €6,700, and every further month                        | about €10,400                                     |
| Repeated downloads through signed links                              | [no upper end](#what-no-limit-covers): €79 for each 1,000 GB | the same                                          |

The abuse rows are ceilings worked out from documented prices, the API's own rate
limits and estimated request sizes. Nothing like it has been measured or seen on
a bill. They say one thing clearly: the space limits keep the _normal_ bill
small, and the **budget stop is what bounds the bad case**, all but the
downloads. Check that
[its role is assigned](how-to/infrastructure.md#budget-stop).

### Prices used

North Europe, Azure's
[price list](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices)
of December 2026, without tax. 1 USD = €0.9115, the rate that list itself uses.

| What                             | Price                                                 |
| -------------------------------- | ----------------------------------------------------- |
| Blob storage, hot, LRS           | €0.0201 per GB and month                              |
| Blob writes / reads              | €0.0456 / €0.0036 per 10,000                          |
| Cosmos DB serverless             | €0.258 per million request units (RU)                 |
| Cosmos DB storage                | €0.228 per GB and month                               |
| Outgoing data                    | 100 GB a month free, then up to €0.079 per GB         |
| Log alert, every 15 minutes      | €0.456 a month                                        |
| Functions Flex, on demand, time  | 100,000 GB-seconds free, then $0.000026 per GB-second |
| Functions Flex, on demand, calls | 250,000 free, then $0.40 per million                  |

### Everybody's space full, normal use

20 riders are the admin and 19 others.

| Item                                                                          | Arithmetic                                      | A month   |
| ----------------------------------------------------------------------------- | ----------------------------------------------- | --------- |
| Monitoring                                                                    | one log alert                                   | €0.46     |
| Photos and GPX files                                                          | 19 × 0.244 GB + 5 GB = 9.6 GB × €0.0201         | €0.19     |
| Database, stored: 1,000 long tours each, about 0.1 GB, and 100 plans, 0.01 GB | 20 × 0.11 GB = 2.2 GB × €0.228                  | €0.50     |
| Database, read: 30 visits a rider, each reading a full account (10,000 RU)    | 20 × 30 × 10,000 = 6 million RU × €0.258        | €1.55     |
| API: about a minute a visit on an instance of 2 GB                            | 600 × 60 s × 2 GB = 72,000 GB-seconds, all free | €0        |
| Outgoing data: 50 MB of photos a visit                                        | 600 × 0.05 GB = 30 GB, all free                 | €0        |
| **Total**                                                                     |                                                 | **€2.70** |

- **More space for everybody**: 20 × 5 GB = 100 GB × €0.0201 = €2.01 instead of
  €0.19, together **€4.52**.
- **Before the limits**, each further full account added 5 GB × €0.0201 = €0.10
  for files and up to €0.10 for the database, with nothing to stop the hundredth.
- The second total is close to the default budget of 5, and at 100 % the
  budget switches the site off for everybody. If the space really fills up, raise
  `budget_amount` first.

### Deleted files are billed for up to 28 days

`infrastructure/storage.tf` turns on versioning, a rule that deletes old versions
after 14 days, and a soft delete of 14 days. With versioning on, they work one
after the other
([Microsoft's description](https://learn.microsoft.com/en-us/azure/storage/blobs/versioning-overview#soft-delete)):

1. Deleting a file only turns it into an old version. It costs what it did.
2. The rule removes old versions 14 days after the file was **uploaded**, not
   after it was deleted. A file older than that goes on the rule's next run.
3. The removed version is then soft-deleted, and billed for another 14 days.

So a file deleted long after its upload is billed for about 14 more days, and one
deleted right away for 14 + 14 = 28 days, plus up to a day or two until the rule
runs. That is why the upload allowance counts bytes, whatever is deleted in
between:

| Rider                                       | Allowance                        | Deleted files still billed, at most               | With the space itself | A month   |
| ------------------------------------------- | -------------------------------- | ------------------------------------------------- | --------------------- | --------- |
| 250 MB of space                             | 250 MB at once, then 50 MB a day | 2 instances × (250 MB + 30 days × 50 MB) = 3.4 GB | 3.7 GB                | **€0.07** |
| More space, and everybody before the limits | 2 GB at once, then 1 GB a day    | 2 instances × (2 GB + 30 days × 1 GB) = 64 GB     | 69 GB                 | **€1.39** |

For all 19 riders and the admin's 5 GB together: 19 × 3.7 + 5 = 75 GB, €1.50 a
month, or 19 × 69 + 5 = 1,316 GB, €26, if all have more space. The allowance lives
in each instance's memory, hence the factor 2, and starts afresh when an instance
does, so these are figures for instances that keep running. As an example of the
other end, not measured: a fresh allowance every quarter of an hour for a whole
month would be 30 × 96 × 0.244 GB = 703 GB, **€14 a month** for one rider with
250 MB. With more space the 100 uploads of at most 10 MB come first:
30 × 96 × 0.98 GB = 2,813 GB, €57.

### A day of abuse

What one day can cost while the app runs, whoever causes it:

| Item                 | Arithmetic                                                                                                                                                                                                                                                         | A day                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| API, time            | 2 instances × 2 GB × 86,400 s = 345,600 GB-seconds × $0.000026 = $8.99. A hard ceiling: `maximum_instance_count`                                                                                                                                                   | €8.19                  |
| API, calls           | 100 requests a second = 8.64 million × $0.40 = $3.46. Refused requests count too. Bounded only by what two instances can answer, which was not measured                                                                                                            | €3.15 per 100 a second |
| Database, one rider  | 2 instances × one request every 10 s = 17,280 requests. Of them 2,880 of the costliest kind, one a minute, × 10,000 RU, and 14,400 × 1,000 RU: 43.2 million RU × €0.258                                                                                            | €11.15                 |
| Database, all riders | 19 × €11.15. The admin has no limit on requests; Cosmos DB's own ceiling, [5,000 RU a second](https://learn.microsoft.com/en-us/azure/cosmos-db/serverless) for each container this small, would be €111 a day for each of the three that hold the large documents | €212                   |
| Blob writes          | 19 riders × 2 instances × 2,400 uploads × 2 files = 182,400 × €0.0456 per 10,000                                                                                                                                                                                   | €0.83                  |

The 10,000 RU are a full account of 100 MB at Microsoft's
[10 RU per 100 KB](https://learn.microsoft.com/en-us/azure/cosmos-db/optimize-cost-reads-writes);
the 1,000 RU are the same for 100 plans. The bursts at the start and the few
hundred exports a day allows (up to 18,800 RU each, with every plan, trip and day route)
add about €2 more, which is left out. The limits are
kept in each instance's memory: every further instance in the day brings a rider
new bursts, 60 × 10,000 + 540 × 1,000 RU = 1.14 million RU, €0.29. Before the
limits, only some requests had a rate limit of their own, so a single account
could bring two of the three containers to their ceiling: 2 × €111 + €45 = €267 a day for the database.

With 100 requests a second as the assumption for the calls, one account costs up
to 8.19 + 3.15 + 11.15 = **€22.50 a day**, all riders together 8.19 + 3.15 + 212 +
0.83 = **€224**. Before the limits it was 8.19 + 3.15 + 267 = **€278** for one
account, and 8.19 + 3.15 + 334 + 0.83 = **€346** at the most.

**With the budget stop working.** Azure's cost data arrives after
[8 to 24 hours, and budgets are checked once a day](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets),
so the stop comes up to two days after the money is spent: 2 × €22.50 = €45,
or 2 × €224 = €448 for all together. Before the limits it was 2 × €278 = €556 and
2 × €346 = €692. Then the API is off, and only the stored files and the monitoring are billed, until
somebody starts it again.

**Without the role of the budget stop.** The mails still go out, but nothing
stops: 30 × €22.50 = €675, or 30 × €224 = €6,720. Before the limits it was
30 × €278 = €8,340 and 30 × €346 = €10,380. It ends when somebody reads the mail and stops the app by hand.

### What no limit covers

- **Downloads through signed links.** Photos and GPX files come straight from the
  storage account, through links that work for one to two hours. The API sees who
  asks for a link, not how often it is used. After the free 100 GB, each 1,000 GB
  costs €79, however small everybody's space is. Stopping the app ends new links,
  not the ones already handed out. A real limit would need the files to go through
  the API, which costs its time instead, or a content delivery network with rules
  of its own.
- **Requests from people without an account.** They are refused, but each refusal
  is a call, and keeps an instance busy. The two instances are the limit.
- **Sign-ups.** The limit on riders holds in BikeBuddy, not at Microsoft, where
  anyone can create a sign-in account. The first 50,000 active users a month are
  free. Whoever is refused can ask again, and each time a few small documents are
  read, an estimated 10 RU: about €22 a day at 100 a second. The limit on requests
  leaves each account 2 instances × (600 + 8,640) = 18,480 a day, so it takes about
  470 accounts to get there.
- **What the budget does not see yet**, the day or two described above.

---

## Cost surprises & mitigations

| Risk                                                            | Status    | Mitigation                                                    |
| --------------------------------------------------------------- | --------- | ------------------------------------------------------------- |
| Cosmos indexes `heatmapData`/`images` → high write RU + storage | **Fixed** | Index policy excludes them (`infrastructure/cosmos.tf`)       |
| Provisioned Cosmos throughput billed 24/7                       | Avoided   | Serverless only                                               |
| Storing original full-size images                               | Avoided   | `sharp` resize to ≤ 2000 px before upload                     |
| Returning `heatmapData` in the tour list → RU + egress          | Avoided   | List omits it; detail and the budgeted map endpoint return it |
| Public blob containers / unbounded reads                        | Avoided   | Private containers + short-lived SAS URLs                     |
| Any number of self-registered accounts                          | **Fixed** | 20 riders, 250 MB each, set on the admin page                 |
| One account abusing the API on purpose                          | Partly    | Rate limits and the budget stop: [below](#a-day-of-abuse)     |
| Repeated downloads through signed links                         | **Open**  | Nothing counts them: [below](#what-no-limit-covers)           |
| GRS replication (2× storage cost)                               | Avoided   | LRS                                                           |

---

## Budget alert

`infrastructure/budget.tf` creates a monthly consumption budget on the resource
group (`budget_amount`, default 5) and mails `budget_contact_email` when the
**forecast** reaches 80 % and when **actual** spend reaches 100 %. At 100 %
actual it also **stops the Function App** through an action group and a Logic
App (#549), once an Owner has granted that Logic App its role. Without the role
only the mails go out. It is applied
with the rest of the infrastructure on every deploy; see
[Infrastructure](how-to/infrastructure.md#budget).

---

## Reviewing actual costs

After ~1 month of real usage:

1. **Cost Management → Cost analysis**, scope to the resource group, group by
   **Service**: confirm Cosmos DB and Storage dominate and the total < €5.
2. **Cosmos DB → Metrics**: check **Total Request Units** and **Data Usage**;
   an RU spike usually means an indexing or cross-partition-query regression.
3. **Storage account → Metrics**: check **Used capacity** and **Transactions**.
4. **Function App → Metrics**: confirm executions and GB-seconds stay within
   the free grant.
5. Replace the projected figures above with the real numbers.
