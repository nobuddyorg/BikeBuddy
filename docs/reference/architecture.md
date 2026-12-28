# Reference: Architecture

```text
Browser (GitHub Pages, https://bike.nobuddy.org/)
  │  plain HTML/CSS/JS · Leaflet + MSAL (vendored)
  ├─ Open-Meteo             public weather forecast, asked without a token
  ├─ Deutscher Wetterdienst public pictures of the rain, asked without a token
  │  Authorization: Bearer <Entra access token>
  ▼
Azure Functions (Node 24, Flex Consumption)   ── auth: Entra External ID (OIDC)
  ├─ Cosmos DB Serverless   tours, tracks, plans, collections (/userId), users, deletions (/id)
  ├─ Blob Storage (LRS)     gpx-files, tour-images, deployments
  ├─ Valhalla (FOSSGIS)     public routing server for the planner
  └─ Nominatim (OSMF)       public place search for the planner
```

## Components

| Component | Tech                                        | Notes                                                                                                                            |
| --------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Frontend  | Static HTML/CSS/JS on GitHub Pages          | No bundler; Leaflet and MSAL vendored in `frontend/src/vendor/`.                                                                 |
| API       | Azure Functions, Node 24, Flex Consumption  | One folder per function in `functions/src/<Name>/`.                                                                              |
| Database  | Cosmos DB Serverless                        | `users` and `deletions` partitioned by `/id`, `tours`, `tracks`, `plans`, `collections` and `collectionRoutes` by `/userId`.     |
| Files     | Azure Blob Storage (LRS)                    | Images resized (≤2000px) with `sharp`; served via short-lived SAS URLs.                                                          |
| Auth      | Microsoft Entra External ID                 | OIDC; token validated in `authMiddleware.js`.                                                                                    |
| Routing   | FOSSGIS's public Valhalla server            | Third party; called only by `lib/valhalla.js`, for the route planner.                                                            |
| Places    | OpenStreetMap Foundation's Nominatim server | Third party; called only by `lib/nominatim.js`, for the planner's place search.                                                  |
| Weather   | Open-Meteo, Deutscher Wetterdienst          | Third parties; asked by the browser, never by the API: the forecast for an open trip within the next 16 days, pictures on a tap. |
| Infra     | OpenTofu (`infrastructure/`)                | Remote azurerm state.                                                                                                            |

## Functions (API)

Every route lives under `/api/v1/` (#579). The paths from before, without
`v1/` (`POST /api/tours/upload` for the upload), stay registered for pages
loaded before the move, with the very same handler (`apiRoute` in
`lib/functionsApp.js`; `test/unit/endpoints.test.js` holds each alias to it).
They are deprecated: the frontend calls only `/api/v1/`. `apiRoute` also
answers an unexpected failure with JSON and compresses JSON of 32 KB or more
for a client that accepts brotli or gzip (#578). The admin's routes are newer
and have no such alias (`versionedRoute`): the Functions host refuses a route
of its own that starts with `admin`.

| Route                                       | Function                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `GET /health`                               | Health — public liveness probe, no auth                                            |
| `GET /me`                                   | GetMe — returns/creates the caller's user doc, with their space and `isAdmin`      |
| `PATCH /me`                                 | UpdateProfile — name, language, `notTrips`                                         |
| `GET /me/export`                            | ExportData — all of the caller's documents as JSON, with file links                |
| `DELETE /account`                           | DeleteAccount — the caller's data, then queues the user                            |
| `GET /tours`                                | GetTours — list (no `heatmapData`); pages with `?limit`                            |
| `GET /tours/{tourId}`                       | GetTour — detail incl. `heatmapData` + image SAS URLs                              |
| `GET /map`                                  | GetMapData — all tours' points + geotagged photo pins; `?limit`                    |
| `POST /tours`                               | UploadTour — parse GPX, downsample, store                                          |
| `PATCH /tours/{tourId}`                     | EditTour — name, description, date                                                 |
| `DELETE /tours/{tourId}`                    | DeleteTour — the document, then its GPX and photo blobs                            |
| `POST /tours/{tourId}/images`               | UploadImage — resize, read EXIF, measure, store; once for one `?imageId=`          |
| `DELETE /tours/{tourId}/images/{imageId}`   | DeleteImage                                                                        |
| `POST /routes/plan`                         | PlanRoute — a motorbike route through 2–10 stops; stores nothing                   |
| `POST /routes/alternatives`                 | FindAlternatives — up to three roads between two places; stores nothing            |
| `POST /routes/reach`                        | FindReach — how far one gets from a place in some minutes; stores nothing          |
| `GET /plans`                                | GetPlans — the caller's saved plans, last changed first (no stops or points)       |
| `GET /plans/{planId}`                       | GetPlan — one plan with its stops, settings and route                              |
| `POST /plans`                               | CreatePlan — save a plan                                                           |
| `PUT /plans/{planId}`                       | UpdatePlan — replace a plan, unless it changed since it was opened                 |
| `DELETE /plans/{planId}`                    | DeletePlan                                                                         |
| `GET /collections`                          | GetCollections — the caller's collections and trips, last changed first            |
| `GET /collections/{collectionId}`           | GetCollection — one collection with its tours, or a trip with its routes           |
| `POST /collections`                         | CreateCollection — store a new collection or trip                                  |
| `PUT /collections/{collectionId}`           | UpdateCollection — replace a collection, unless it changed meanwhile               |
| `DELETE /collections/{collectionId}`        | DeleteCollection — the collection, none of its tours; a trip with its routes       |
| `POST /collections/{collectionId}/cover`    | UploadCover — a picture of the rider's own as its cover, instead of an earlier one |
| `DELETE /collections/{collectionId}/cover`  | DeleteCover — that picture; the cover is a photo of the rides again                |
| `POST /collections/{collectionId}/routes`   | CalculateDayRoute — the route of a trip's day, calculated and stored once          |
| `POST /collections/{collectionId}/closures` | CheckClosures — whether a road of a trip's day is closed when the rider is there   |
| `POST /places/lookup`                       | LookUpPlaces — places for a search text, about a position, or its name             |
| `GET /admin/riders`                         | GetRiders — the limits, and each rider's name and used space; admin only           |
| `PATCH /admin/limits`                       | UpdateLimits — number of riders, space, pause; admin only                          |
| `PATCH /admin/riders/{riderId}`             | UpdateRider — more space for one rider, on or off; admin only                      |

Every route except `/health` authenticates through `authMiddleware`; the
tour-scoped ones load the tour through `loadOwnedTour`, the plan-scoped ones the
plan through `loadOwnedPlan`, the collection-scoped ones the collection through
`loadOwnedCollection`, in the caller's partition. The routes that create
something or ask another service (`GET`/`PATCH /me`, `POST /tours`,
`POST /plans`, `POST /collections`, `POST /collections/{collectionId}/routes`,
`POST /collections/{collectionId}/closures`, `POST /routes/plan`,
`POST /routes/alternatives`, `POST /routes/reach`, `POST /places/lookup`) load
the caller through `loadRider`, which lets riders in and new ones only while there is a place; the
admin's load them through `loadAdmin`.

- **Profile** (`GET /me`): the caller's `{ id, name, email, language?, createdAt }`
  with `isAdmin` and `space: { usedBytes, limitBytes }`.
- **Places for riders**: a caller without a place gets `403 errors.ridersFull` or
  `403 errors.ridersPaused` from every route that loads them through `loadRider`,
  and `410 errors.accountDeleted` while their deletion is queued.
  `DELETE /account` stays open to them. See design-decisions.md, "Limits for
  riders".
- **Admin** (`/admin/…`): anybody else gets `403 errors.notAdmin`.
  `GET /admin/riders` answers `{ limits, riders }`: `limits` is
  `{ riderLimit, spaceLimitBytes, paused, revision }`, each rider
  `{ id, name, joinedAt, usedBytes, moreSpace, isAdmin }`, where `name` is null
  for a profile without one. `PATCH /admin/limits` takes any of `riderLimit`
  (1 to 100), `spaceLimitBytes` (50 MiB to 5 GiB) and `paused`, with the
  `revision` they were read with, and answers the new `limits`;
  `400 errors.limitsInvalid`, or `409 errors.limitsChanged` where they have
  changed since. `PATCH /admin/riders/{riderId}` takes `{ moreSpace }` and
  answers `{ id, moreSpace }`; `400 errors.limitsInvalid`, or
  `404 errors.riderNotFound` for an id that is not on the list.
- **Upload** (`POST /tours`): `multipart/form-data` with the GPX as `file` and
  optional `name` and `description` fields, validated like an edit. The
  unversioned alias still reads them from the query string, as older pages send
  them; a form field wins over the same query parameter. The answer is 201 with
  `Location: /api/v1/tours/{id}` and the new tour's `id` (and `tourId`, which
  older pages read).
- **Paging** (`GET /tours`, `GET /map`): without `limit` the whole list, as
  the frontend asks for it. With `?limit=1..100` the body is
  `{ items, continuationToken? }`: pass the token back with the same `limit`
  for the next page; no token means the last page. The token is the API's own
  (a position, not a Cosmos token), so nothing a client sends reaches Cosmos
  but a number; a malformed one is `400 errors.pageInvalid`. Pages are
  ordered newest first; a tour added or deleted between two requests shifts
  the rest by one. A map page is budgeted on its own and never cached.
- **Route planning** (`POST /routes/plan`): the JSON body is
  `{ stops: [{ lat, lon }], motorwayKm, curvy, roundTrip, avoidTolls?, avoidFerries? }`
  with 2 to 10 stops and `motorwayKm` from 0 to 100; the last two count as false where they
  are absent, and a route that needs a toll road or a ferry has it all the same; `roundTrip` adds a way home from the last
  stop to the first. A stop with `through: true` is passed without a halt; the first
  and the last cannot be one. The answer is
  `{ points, distanceKm, durationSeconds, motorwayKm, withinMotorwayLimit, hasToll, hasFerry, tolls, ferries, pace }`,
  at most 5,000 `[lat, lon]` points. `tolls` and `ferries` are `[fromKm, toKm]` of each such part. `pace` is about a hundred `[km, seconds]`
  from the start to the end: after how many kilometres how much time has gone. The limit holds per direction, so a round
  trip's `motorwayKm` can be twice the limit; `withinMotorwayLimit` is false
  only where a direction found no route within it. Errors:
  `400 errors.routeInvalid` (the body), `400 errors.routeNotFound` (no road
  route connects the stops), `429 errors.routeRateLimited` with `Retry-After`,
  and `503 errors.routingUnavailable` with `Retry-After: 30`. See
  design-decisions.md, "Route planner".
- **Roads between two places** (`POST /routes/alternatives`): the JSON body is
  `{ from: { lat, lon }, to: { lat, lon }, motorways, avoidTolls?, avoidFerries? }`, where
  `motorways` says whether to prefer or to avoid them. The answer is
  `{ alternatives: [{ points, distanceKm, durationSeconds }] }`, one to three, the
  server's best first. Limits and errors are those of `POST /routes/plan`.
- **How far one gets** (`POST /routes/reach`): the JSON body is
  `{ at: { lat, lon }, minutes }` with 10 to 120 minutes. The answer is
  `{ ring }`, at most 500 `[lat, lon]` points around what can be reached without a
  motorway. Limits and errors are those of `POST /routes/plan`.
- **Saved plans** (`/plans`): the body of `POST` and `PUT` is
  `{ name, stops: [{ lat, lon, name? }], motorwayKm, curvy, roundTrip, avoidTolls?, avoidFerries?, route? }`,
  with the limits of `POST /routes/plan`, names of 1 to 200 characters, and as
  `route` that endpoint's answer. `POST` adds the `id` (a UUID) the plan is to have,
  `PUT` the `updatedAt` it was opened with. Both answer the list's summary,
  `{ id, name, updatedAt, places, distanceKm?, durationSeconds? }`, where `places` are the
  names of its stops: `POST` with 201 and
  `Location: /api/v1/plans/{id}`, `PUT` with 200. `GET /plans/{planId}` answers
  the whole plan with `createdAt` and `updatedAt`; `DELETE` answers 204. Errors:
  `400 errors.planInvalid` (the body), `400 errors.planLimit` (100 plans),
  `404 errors.planNotFound`, `409 errors.planChanged` (changed since it was
  opened; for `POST`, stored already), `410 errors.accountDeleted` (`POST` only) and
  `429 errors.rateLimited`. See design-decisions.md, "Saved plans".
- **Collections** (`/collections`): a named group of the rider's own tours and plans.
  Its fields are `kind` (`collection`), `name`, `description`, `order` (`date`, or
  `own` for the order of `itemOrder`), `tourIds`, `planIds`, `itemOrder` (ids of both, read
  with `own` only; what it leaves out goes last), `highlights`, `dismissedImages`
  (image ids), `texts`, `cover` and `rule`, and only `cover` and `rule` may be missing. A highlight
  and the cover are `{ tourId, imageId }`, a text is
  `{ tourId, title, text, quote }`. A field the API does not know is refused. An
  app from before plans sends neither `planIds` nor `itemOrder`: those stored then stay, and count. At
  most 200 tours and plans together, 60 highlights and 500 dismissed images, none twice; names and
  titles up to 200 characters, other texts up to 2,000, all together up to
  100,000.
  - `rule` is what the app fills the collection by: any of `year`, `months` (1 to 12), `region`
    (`{ south, west, north, east }`), `minKm`, `maxKm` and `name`, and with one of them `leftOut`, up
    to 200 ids of tours that stay out. The API checks its shape alone. A save without `rule` leaves
    the stored one, and `{}` ends it.
  - `POST` takes the fields and the `id` (a UUID) the collection is to have, and
    answers 201 with `{ id, revision, updatedAt }`. Sent again, it changes nothing
    and answers what is stored: a `revision` above 1 was changed since. Deleted
    by another request at that moment, it answers 404 and stays deleted.
  - `PUT` takes `{ saveId, revision, collection }`: a new UUID for each save, the
    revision it was read at, and all the fields. It answers 200 with
    `{ id, revision, updatedAt }`, for one of the last ten saves sent again too,
    even at the same moment, without writing it twice.
  - `GET /collections` answers `{ collections: [...] }`, each with `id`, `kind`,
    `name`, `tourCount`, `tourIds`, `planIds`, `updatedAt`, the `rule` if it has one and
    the signed `coverUrl` of its cover: the chosen one, else the best of its highlights, for which one
    more query reads the caller's tours. The link of a deleted photo reads nothing. `tourCount`,
    `tourIds` and `planIds` include what was deleted until the next save. A trip has a `coverUrl` in the
    same way, chosen or found among the photos of its rides. `archived: true` marks one that the rider put
    away; a save without `archived` leaves it as it is, and `false` takes it out again.
  - `GET /collections/{collectionId}` answers `{ collection, tours, plans, highlights }`:
    the fields with `id`, `revision`, `createdAt` and `updatedAt`; its tours in
    the order of `tourIds`, with their figures and `images` (`id`, and where known
    `lat`, `lon`, `takenAt`, `width`, `height`), without links or points; its
    plans as `{ id, name, updatedAt, places, distanceKm?, durationSeconds?, outline }`, with at
    most 400 points for the map; and
    `{ chosen, suggested, cover? }`, each picture with signed `url` and
    `thumbUrl`. What names a deleted tour, plan or photo, or another
    rider's, is left out.
  - `POST /collections/{collectionId}/cover` takes a JPEG or PNG in the multipart field `file`, for a
    collection or a trip, and answers 201 with `{ ownCover: { id, url, thumbUrl } }`. It counts as an upload
    and refuses what `POST /tours/{tourId}/images` refuses. `GET /collections/{collectionId}` has the same
    `ownCover` beside `collection`, and the `coverUrl` of the list is its thumbnail before any
    photo. No save names it or changes it, and neither does it change `revision` or `updatedAt`.
    `DELETE` takes it away with 204, also where there is none.
  - `DELETE` answers 204. The tours and plans stay.
  - Errors: `400 errors.collectionInvalid` (the body), `404 errors.collectionNotFound`,
    `409 errors.collectionLimit` (100 of them), `409 errors.collectionChanged`
    (changed since it was read), `410 errors.accountDeleted` (`POST` only) and
    `429 errors.collectionRateLimited` with `Retry-After`. See
    design-decisions.md, "Collections".
- **Trips** (`/collections` with `kind: 'trip'`): days of riding. Every field of
  the body, with its limits, is in `functions/src/lib/tripSchema.js`: `name`,
  `description`, `startDate?`, `start`, `defaults`, `days` (1 to 42, at most 31 of
  them with a route) with their stops (at most 8) and their `end`, `stays`,
  `ideas`, `calendarSequence`, and what helps to plan it: `list?` (at most 100
  lines), `costs?` (at most 100 lines, money as `{ amount, currency }`) and `papers?`
  (at most 30 `https:` links), whose fields are in `lib/tripHelperSchema.js`. A save
  without one of these three leaves the stored one alone, as an older app does not
  know it; an empty one ends it. A place can carry the `countryCode` and `regionCodes`
  (ISO 3166) that `POST /places/lookup` found, `defaults` a `fuelRangeKm` and a stop
  `filledUp`. Dates are calendar days and times are minutes
  of the day, both as on the spot, never in UTC. The routes above hold for
  trips as for collections, except:
  - A day that is ridden can hold `tourIds` (at most 5 of the rider's tours, each on
    one day of the trip), `done` and `skippedStops` (ids of its stops: reached, and
    left out on the way). An id of a stop that is gone is accepted and means nothing.
  - The answers of `POST` and `PUT` add `dayRoutes: [{ dayId, routeId }]`: which
    route each day with one is to have. The app compares these ids and never works
    them out. A trip cannot be saved as a collection, nor the reverse (400).
  - A row of the list has `startDate?`, `dayCount`, `places` (its start, stops, hotels and the
    titles of its days), `ridesByDay` (the ride ids of each day to ride, so not of rest days) and,
    once every day has its route, `distanceKm`. It names the rides of all days in `tourCount` and
    `tourIds`, as saved.
  - `GET /collections/{collectionId}` answers `{ collection, dayRoutes, routes }`,
    where `routes` are those stored already, without their points. A day names only
    rides that the caller still owns.
  - `POST /collections/{collectionId}/routes` takes `{ dayId }`, or
    `{ lineId, points, heights }` for a line of the rider's own (2 to 5,000 points,
    and a height for each or none). It answers
    `{ routeId, distanceKm, durationSeconds, checkpoints, profile, outline, points }`
    and where known `motorwayKm`, `withinMotorwayLimit`, `hasToll`, `hasFerry`,
    `tolls`, `ferries` (each `[fromKm, toKm]`), `hasTimeRestrictions`, `climbMetres`, `highestMetres` and `curviness`; `isLine`
    marks a line, of which only the length, the heights and an estimated time are
    known. `checkpoints` has one `{ pointIndex, km, seconds }` for the start, each
    stop and the end; `profile` is at most 200 `[km, metres]`, `outline` at most 400
    points for the overview.
  - Its errors, beside those of `POST /routes/plan` for a day that has to be
    calculated: `400 errors.collectionInvalid` (the body), `400 errors.dayIncomplete`
    (rest day, or an end not known yet), `400 errors.dayLineMissing` (send the line
    first), `404 errors.dayNotFound`, `404 errors.collectionNotFound` (also for a
    collection, or a trip deleted meanwhile), `409 errors.collectionRouteLimit` (300
    routes, all in use) and `429 errors.collectionRateLimited`. See
    design-decisions.md, "Trips".
  - `POST /collections/{collectionId}/closures` takes `{ dayId }`, and the date, the
    hour and the route from the stored trip. It answers
    `{ closed: true, at: { lat, lon }, detourKm?, detourSeconds? }`, without the last two
    where no way round is left, else `{ closed: false }`, with `unchecked: true` where
    there was nothing to compare: the route is not stored yet, is the rider's own line,
    or is curvier than the quickest. That never means open. It stores nothing, asks the
    routing server twice at most and shares the rider's allowance with the routes.
    Errors: those of `POST /routes/plan`, and `400 errors.collectionInvalid`,
    `400 errors.dayUndated`, `400 errors.dayIncomplete`, `404 errors.dayNotFound` and
    `404 errors.collectionNotFound`. The app asks for the opened day only, once for each
    route, date and hour, and only where the route has `hasTimeRestrictions`.
  - The rules for changing, importing and exporting a trip are pure modules in
    `frontend/src/lib/` (`trip*.js`, `day*.js`, `booking*.js`, `itinerary*.js`,
    `calendarFile.js`); the screens are `frontend/src/ui/trip*.js`, `stay*.js` and
    `moveNight.js`. They load when a trip is opened or made (`ui/tripScreens.js`), so a
    visit without one loads a single module more than before.
  - Looking back has one model for trips, collections and years, `lookBack.js` in `frontend/src/lib/`:
    parts (a day, a ride or a planned route) with number, colour, line, places, figures, text and
    photos, each `ridden`, `planned` or `rest`. `ui/lookBack.js` has the cover, the actions, records and
    heights once for whichever panel is open; `ui/tripView.js` changes between plan, Today and look back
    of a trip. An address names the view: `#/collection/<id>/look-back`, `/today` and `/day/<day id>`,
    and `#/year/2026` a year, which is worked out from the list of tours and stored nowhere. See
    design-decisions.md, "Looking back".
  - On the road, the pure rules are `todayView.js`, `navigationLinks.js`, `offlineTrip.js`,
    `photoWaiting.js`, `tourMatching.js`, `riddenHalf.js` and `dayOffers.js` in `frontend/src/lib/`.
    Of the screens, `ui/connection.js` alone decides whether the page is offline,
    `ui/offlineStore.js` alone opens IndexedDB, and `ui/needsNetwork.js` lists the buttons that need a
    network. See design-decisions.md, "Without a network" and "Today".
- **Place lookup** (`POST /places/lookup`): the JSON body is
  `{ text, near?: { lat, lon }, language }` for a search, with 2 to 200
  characters of text and `near` preferring the area around it,
  `{ at: { lat, lon }, language }` for the name of a position, or
  `{ stays: true, at: { lat, lon }, language }` for hotels within about 10 km of it, or
  `{ town: true, at: { lat, lon }, language }` for the town there.
  The answer is `{ places: [{ name, detail, kind?, lat, lon, countryCode?, regionCodes? }] }`,
  at most five for a text, one for a position, none or one for a town, which is no
  more than 10 km away, and twelve hotels, the nearest first. A hotel can have
  `phone`, `website`, `checkInFromMinute`, `checkInUntilMinute` and
  `checkOutUntilMinute`, each only as a trip can store it. `kind` is `castle`,
  `mountain`, `pass` or `viewpoint`, only for a text and only where one of them
  fits. `{ kind, at: { lat, lon } }` asks for what a rider stops for, where `kind` is
  `fuel`, `food`, `viewpoint`, `sight`, `pass`, `motorcycleShop` or `campSite`, within
  10 km (food 3 km, viewpoints and sights 5.5 km). It answers
  `{ places: [{ kind, name, lat, lon, hours?, phone?, website? }], isCut }` in no
  order; `name` is empty where the map has none, and `isCut` says that there are more.
  Errors: `400 errors.placeInvalid`,
  `429 errors.placeRateLimited` with `Retry-After`, and
  `503 errors.placesUnavailable` with `Retry-After: 30`, also where the search
  is switched off. See design-decisions.md, "Place search" and "Places on the way".

## Key data rules

- There are places for 20 riders, and each may store 250 MB; the admin changes
  both. The limits and the list of riders are one item, `service.limits`, in the
  `users` container. The admin, and a rider given more space, may store 5 GB
  (design-decisions.md, "Limits for riders").
- Uploads are limited per rider: 1,000 tours, 100 uploads an hour, and 250 MB of
  uploads at once, then 50 MB a day, deleted ones included; with 5 GB of space
  2 GB at once, then 1 GB a day (#549; design-decisions.md, "Upload limits").
  The stored size is recorded on the documents: `gpxBytes` on a tour, `bytes`
  (full size plus thumbnail) on each photo entry.
- All requests of one rider together are limited to 600 in a burst, then one
  every 10 seconds (`429 errors.requestRateLimited` with `Retry-After`), except
  the admin's.
- Reading the whole account is limited per rider: the data export to one at a
  time, 5 in a burst, then one every 10 minutes (`429 errors.exportRateLimited`),
  and `GET /map` to 60 in a burst, then one a minute
  (`429 errors.mapRateLimited`), both with `Retry-After`.
- Route plans are limited per rider: one at a time, and 60 in a burst, then one
  every 30 seconds. Place lookups have the same burst and pace, two at a time.
- A rider can keep 100 saved plans. Saving one counts towards the 100 uploads
  an hour. Plans live in their own container and never count as tours.
- A rider can keep 100 collections. Creating and saving them has a budget of its
  own, 300 in a burst, then one every 12 seconds; listing them and opening one
  share the budget of `GET /map`. All answer `429 errors.collectionRateLimited`.
- `heatmapData` (the downsampled track points the map draws as routes) is
  stored apart from the tour, in the `tracks` container under the tour's id
  (#615). It is excluded from the tour list and from Cosmos indexing;
  `GetTour` reads it with one point read and `GetMapData` returns it by design,
  within a point budget. A plan's points stay in the plan's document, but out of
  the plan list and the index. The route of a trip's day is an item of its own in
  `collectionRoutes`, and its points come only with the day that is opened.
- A rider can keep 300 day routes; when they are used up, those that no trip names
  any more, and that are older than an hour, go first, which counts as a read of the
  map. Calculating one counts as a route plan, a stored one only as a request, a
  rider's own line as a save.
- Responses are projected, never the raw stored document: Cosmos system
  properties (`_rid`, `_self`, `_etag`, `_ts`) and `userId` stay server-side.
  `ExportData` returns every field of the caller's documents except those
  system properties and the admin role: a portability export is the user's whole
  data. In place
  of the stored blob references, which open nothing, each tour carries signed
  links to its GPX file and photos, valid until `linksExpireAt` (one to two
  hours).
- GPX > 5,000 trackpoints is downsampled before storing (keeps docs < 2 MB).
- Image GPS (EXIF) is read from the original before resize strips it; stored as
  `lat`/`lon` on the image record and used for map pins. The time the photo was
  taken is stored beside it as `takenAt`: the camera's local time without a zone
  (`2027-06-04T14:20:11`), absent where the photo has none or an impossible one.
- Each image record also holds `width`, `height`, `sharpness` and `look`,
  measured on the stored full size (`functions/src/lib/imageFacts.js`). Any of
  them, like `takenAt`, can be missing on an older photo, which means unknown.
  No tour response carries these five; the data export does.
- A picture to share is made in the browser and stored nowhere: the lines come from
  `GET /map`, the photo from its signed link, which a script may read because the
  CORS rule in `infrastructure/storage.tf` names the site (design-decisions.md,
  "Picture to share").
- Every error answers `{ "error": "<i18n key>" }` (`ERROR_KEYS` in
  `functions/src/lib/http.js`). An unexpected failure answers 500, or 503 with
  `Retry-After: 5` for Cosmos throttling after the SDK's retries, with the
  `invocationId` to find it in the logs and never the failure's own text
  (`lib/failureResponse.js`, around every registered handler).

See [Design decisions](../explanation/design-decisions.md) for the _why_.
