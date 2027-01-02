# Explanation: Design decisions

The _why_ behind the architecture. For _what_, see [Architecture](../reference/architecture.md).

## No frontend framework

Plain HTML/CSS/JS keeps the site truly static (no build pipeline) and trivially
hostable on GitHub Pages. Every third-party script is **vendored** in
`frontend/src/vendor/`: MSAL because loading it cross-origin from a CDN was
blocked by the browser (ORB) on GitHub Pages, Leaflet because a CDN that serves
altered bytes would execute in the app's origin, where the Entra access tokens
live. Vendoring lets `script-src` stay at `'self'`.

The vendored files stay byte-identical to the npm packages pinned as exact
`devDependencies` in `frontend/package.json` (`@azure/msal-browser`,
`leaflet`), so Dependabot proposes their updates (#564). The `verify-vendor`
hook (`scripts/quality/verify-vendor.mjs`) fails while `vendor/` differs from
`node_modules`, their license texts included; after a bump, `node scripts/quality/verify-vendor.mjs --write`
re-copies the files and rewrites the `.msal-source`/`.leaflet-source`
provenance with their SHA-256. A bump PR therefore cannot merge with stale
vendored code. `frontend/src/third-party-notices.txt` lists everything other
people made that the site ships, icons and font included, with its license; it is
published with the site, since those licenses ask for their text in every copy.

Without a bundler every module is a request of its own, and the tours wait for all that
`app.js` imports. So the planner, the profile, the statistics and the upload dialog load
later (`ui/screens.js`): a second after the tours are shown, or with the first tap on
their button. A plan kept from an earlier visit is the exception: its planner loads
before the tours, as the rider was in it. A screen that arrives late opens only if nothing
else was tapped or opened meanwhile (`openOnTap`). `frontend/test/startupModules.test.js`
fails once one of them is imported at the start again. Naming all modules up front
(`modulepreload`) was measured too and gained nothing in Lighthouse. Lighthouse measures over
HTTP/2, as the live site is served: over HTTP/1.1, six files at a time, the signed-in page took
5.6 seconds for its largest paint instead of 3.5, and failed only when a fast machine
painted the tours after the first picture and not with it.

MSAL is on 5.x, and `.github/dependabot.yml` still ignores its major updates:
each changed how the browser receives Entra's answer, and no CI job can sign in
to the real tenant, so a major move is a decision of its own with a manual
sign-in check. Since v5 every flow needs a redirect-bridge page at the redirect
URI; `index.html` doubles as the bridge (`app.js` relays a load carrying the
answer and starts nothing), so the redirect URI registered in Entra stays the
page itself. MSAL 5 also checks the `issuer` of Entra's discovery document, which
External ID names by the tenant-ID host, so `config.js` carries `entraTenantId`
and that host joins `knownAuthorities`; without it every sign-in and renewal
fails before leaving the page. Sign-in and sign-out are full-page redirects: a
v5 popup cannot tell when the user closes it and only times out, after 60
seconds by default.
Since v4 the localStorage cache is encrypted with a session-cookie key, so a
browser restart drops it; with Entra's 24-hour cap on a SPA's refresh token
and Firefox withholding the third-party cookie MSAL's hidden iframe needs,
that is why a lapsed session gets one silent `prompt=none` redirect per tab
(developer-guide.md, "Authentication & tokens"). `e2e/tests/entra-sign-in.spec.ts`
runs the vendored MSAL against a fake tenant (`e2e/fixtures/fake-entra.ts`)
through each of those flows.

**One rider per browser.** A sign-in removes every other account from MSAL's cache,
and the page keeps its account in memory (`bindToAccount` in `ui/api.js`), because
`getAllAccounts()` has no fixed order and other tabs share the cache. Once another tab
has signed that account out, or someone else in, the page renews nothing and asks to
sign in again; a token that comes back for another account is refused as well
(`lib/authFlow.js`). Otherwise a tab could show one rider's tours and act as the
other, or bring an ended session back through the hidden iframe.

## Node.js Functions on Flex Consumption

Node gives fast cold starts and first-class Azure SDKs for Cosmos + Blob. We run
on **Flex Consumption (FC1)**, not the legacy Y1 Consumption plan: new
subscriptions get a "Total VMs: 0" App Service quota that blocks Y1, while Flex
allocates from a different pool, scales to zero, and costs ~€0 idle. Flex deploys
code from a blob package container via the publish API (so we use Core Tools with
a remote build, **not** `azure/functions-action`).

## Microsoft Entra External ID (not B2C)

Azure AD B2C is closed to new tenants, so customer sign-in uses **Entra External
ID** (`ciamlogin.com`). The backend trusts the tenant's OIDC discovery document
for issuer + keys rather than hard-coding them, since the issuer host varies
across Entra surfaces. Both are cached per instance: the key set is looked up by
`kid` locally and refetched hourly, or for an unknown `kid` at most once every
5 minutes, so unauthenticated junk tokens cannot exhaust the key fetches (#537).
A failed refresh keeps serving the last good copy for up to a day (#571). See the
[Developer guide](../how-to/developer-guide.md#authentication--tokens).

## Cosmos partitioning & payload hygiene

`users` is partitioned by `/id`, `tours`, `tracks` and `plans` by `/userId`, so
a user's tours, their tracks and their plans live in one partition each (no
cross-partition queries). `collections` and `collectionRoutes`, for groups of
tours and multi-day trips, are partitioned the same way. They were created a
release before the code that names them: deleting an account purges every
container it names, so it would fail while one of them is missing. The one exception to "no
cross-partition queries" is the list of all users that the limits for riders need
(see "Limits for riders").
A tour's points (`heatmapData`) are the large part, so they live apart from the
tour, in the `tracks` container under the tour's id (#615): every query over the
tours reads small documents, and only the detail view (one point read) and the
map (one query, on a cache miss) read points. The tour keeps their number in
`pointCount`. Points are excluded from indexing and from list responses, and GPX
tracks over 5,000 points are downsampled to keep documents under Cosmos's 2 MB
limit.

Writes and deletes keep the tour whole: an upload writes the GPX blob, then the
track, then the tour, and rolls the earlier writes back if a later one fails; a
delete removes the tour first, then its track and blobs. An account purge lists
the tracks on their own, so a track a failed delete left behind still goes. A
tour stored before #615 (schema version 1 or none) still holds its points
inline and is read the same way until `backfillTracks.js` moves them (see
"Backfills").

## Images

Originals are never stored: uploads are resized to ≤2000px with `sharp` and
re-encoded as JPEG. GPS is read from the **original** EXIF before resize strips
it, so geotagged photos can appear as map pins. `lib/exifTags.js` looks up the
fields of the position and reads nothing else, so an upload costs what its size
allows, whatever the block claims to hold. Private blobs are served via
short-lived **SAS URLs** rather than public containers.

- Both sizes are rendered from the original, never one from the other, so
  quality does not degrade through chained re-encodes. The thumbnail is 320 px,
  the detail grid tile at typical device pixel ratios (#466); photos from before
  #466 fall back to the full image.
- Each photo entry keeps facts for picking pictures later: `takenAt` from the
  original's EXIF, and `width`, `height`, `sharpness` (variance of a Laplacian
  on a grey copy fitted into 256 × 256) and `look` (a 64-bit difference hash, 16
  hex characters: near-identical pictures differ in few bits). They are stored
  now because the original, and with it `takenAt`, is gone after the upload.
  - `takenAt` has no time zone, because EXIF names none. A time that does not
    exist (31 June, or the year 0 of a clock never set) is left out.
  - `functions/src/lib/exifTags.js` looks up the five EXIF fields itself. The
    `exif-reader` package builds every list a block claims to hold: a 65 KB
    photo took 6.7 s and 3.2 GB in it, enough to bring an instance down for
    everybody, and takes 6 ms now.
  - The other four are measured on the stored full size, not on the original, so
    the upload and the backfill give one file the same values. The thumbnail
    would be cheaper, but its JPEG quality hides the difference: a sharp 12 MP
    test picture measured 230 on the original, 231 on the full size and 84 on
    the thumbnail.
  - Cost on a 12 MP photo (a 3.2 MB JPEG, 10 runs of 40 uploads each, before
    and after): the handler took a median of 153 and 176 ms, 235 and 262 ms of
    CPU, with a peak memory of 293 and 310 MB. A picture of the same size with
    more detail took 160 and 196 ms. The entry grows by about 100 bytes.
  - No response carries them until a page needs them.
- The 100-megapixel input limit sits far below `sharp`'s ~268 MP default. A
  larger picture is refused from its header, before it allocates; one below the
  limit is decoded, and what that takes depends on how it is stored. A baseline
  JPEG is read in strips (105 MB for 100 MP). A progressive JPEG or an
  interlaced PNG, both honest formats, is held whole: 400 to 740 MB.
- So **one photo is decoded at a time** per instance, the rest wait in arrival order
  (`lib/workQueue.js`, which also bounds the GPX parses), the thumbnail is made
  after the full size, and `sharp`'s cache is off, since every upload is another
  picture. Six such photos of 100 MP at once peaked at 550 to 970 MB, against 1.3 to
  4.8 GB before, on an instance of 2 GB. The price is the wait: six ordinary 48 MP
  photos took 1.9 s instead of 1.0 s.
- As the others wait for it, no photo may decode without end. A JPEG that goes over
  its picture more than 50 times (`lib/jpegScans.js`; encoders write about ten scans)
  is refused as unreadable: one of 0.9 MB with 2,400 scans took over 100 s, and
  `sharp`'s own `timeout` does not end it.
- A photo `sharp` cannot decode, damaged or over that limit, answers
  `400 errors.imageUnreadable`, and its tile offers no retry. A decode that ran
  out of memory or threads stays a 500: it is no fault of the photo, and the
  failure alert should count it.
- Multipart bodies are streamed with a byte limit instead of read with
  `arrayBuffer()`: `Content-Length` can be absent or attacker-controlled. HTTP
  streaming is on (`app.setup({ enableHttpStream: true })` in
  `functions/src/lib/functionsApp.js`, which every handler takes `app` from, a
  dependency-cruiser rule), so the worker gets the body as it arrives and
  the 10 MB limit bounds its memory rather than applying after the whole
  request was buffered (#550). The host itself still reads a body that declares
  its length whole, which only `FUNCTIONS_REQUEST_BODY_SIZE_LIMIT` bounds
  (security.md, "Posture"). Streaming needs Functions host 4.28 or later.
- A JSON body over its limit is read to its end and dropped, not left unread:
  measured, the host then answered 500 after 8 to 13 seconds, and an unrelated
  request waited 6 seconds.
- Blob names are built from the token's user id and the ids in the route, never
  read back from a stored `blobName`, so a document can never point a request at
  another user's blob.
- A SAS URL expires at the end of the hour after the one it was signed in, so
  it works for one to two hours and every URL signed within the same clock hour
  is identical. Photos never reuse a name, so they are stored with
  `Cache-Control: private, max-age=3600, immutable`, and a map reload or a
  detail refetch within the hour is served from the browser cache instead of
  Blob Storage (#578). The frontend refetches signed URLs after 45 minutes,
  inside the shortest lifetime.
- A page may name the id of a photo itself (`POST /tours/{tourId}/images?imageId=`),
  so that it can send the photo again when the answer got lost. The API answers a
  photo it has with what is stored, before it reads the upload or counts the 20
  of a ride. Of two such requests at once one records the photo, and the other
  leaves the blobs, which both wrote under the same names. The document keeps no
  field of its own for that. Every upload of the page names one, and its retry
  the same, so after a lost answer the photo is there once.
- **Photos of a trip wait on the device** until their day has a ride, as a photo
  is stored with a ride (`ui/waitingPhotos.js`, `lib/photoWaiting.js`).
  - The original file waits, not a smaller copy, which would have lost the
    position and time that the upload reads from its EXIF. The page reads
    neither, so a photo keeps on its ride what any other upload keeps.
  - At most 30 wait, over all trips. The page says that they are only on this
    device and that the browser may delete them. After the first one it asks the
    browser to spare them (`navigator.storage.persist()`), which may say no.
  - They are sent only once the rider asks for it, one after the other, and each
    leaves the device after the server has it. Which ride a photo was given to is
    noted with it first, so a page that was closed, or lost the network, goes on
    by itself, with the same id for the same ride.
  - Of several rides on a day a photo goes to the last that had begun when its
    file was last changed, which for a photo from the camera is when it was
    taken.
  - A ride that is full or gone, or a damaged photo, is a final answer: what is
    concerned waits again and the page says why. Everything else may hide an
    upload that arrived, and is sent again.

## Write ordering and concurrency

A tour is a Cosmos document plus blobs, with no transaction across the two.
The order is chosen so a failure leaves something harmless:

- **Create:** blobs first, then the document; if the document write fails the
  blobs are deleted and the error rethrown (a rollback failure surfaces too). A
  document pointing at a missing blob would list fine and fail on download.
- **Delete:** the document first, then its blobs with `deleteIfExists()`. A
  leftover is an unreferenced blob that a retry or the account deletion reaps,
  never a document pointing at nothing. `DeleteAccount` queues the Entra object
  id first, so the intent survives a failure halfway through.
- **Concurrent edits:** `EditTour` patches per field, because the realistic race
  is an edit overlapping a photo upload. The app sends only the fields the rider
  changed, and opening a tour takes its name, description and date from the
  detail, so an app left open does not put an old text over one written on
  another device; of two edits to one field the later wins. `UploadImage` appends to `/images/-`
  atomically so concurrent uploads each keep their entry, with `IfMatch` on the
  tour it counted, so the 20-photo cap holds under concurrency: on a 412 it
  reads the tour again and counts again (the vnext emulator cannot evaluate an
  `ARRAY_LENGTH` patch condition, so the cap is an ETag, not a filter
  predicate); `DeleteImage` must
  rewrite the array, so it uses `IfMatch` and retries on 412. `GetMe` writes the
  claims only into empty fields, with `IfMatch`, and turns a first-login 409
  into a re-read. `UpdateProfile` patches the fields it was sent, so it never
  writes a role back that the operator just took away.

External ID sign-up does not reliably collect a display name, so BikeBuddy owns
it: the token's `name` fills an empty profile, never overwrites a chosen one
(#551). `GET /api/v1/health` does no I/O, so it cannot become an unauthenticated
probe of the backing services.

## Map endpoint

`GET /api/v1/map` returns every tour's points within a hard budget of 100,000
(`functions/src/lib/mapBudget.js`): each track keeps a floor of up to 20
points, and the rest of the budget is shared by point count. Each track is cut
to its share in one Douglas-Peucker pass that ranks every point by the largest
tolerance that still keeps it, and keeps the top of that ranking (#546). Past 64
splits in depth a stretch is halved instead of split at its farthest point:
winding rides stay below 30, a dead straight road may pass it and is drawn as
closely, to within a meter. A crafted line that loses one point per split held
the event loop for 0.6 s, now for 25 ms. The map draws polylines, so there is
no gap rule: a straight 5 km stretch can be two points. A per-tour overview computed at upload would move this cost off
the request path. The expensive part is that simplification, so an LRU cache
keys it on tour id and `pointCount` (a track is set once at upload): a warm map
reads the small tour documents and no track at all. It holds at most 1,000,000 points (about
75 MB, measured), so a warm instance cannot grow past that; a read refreshes an entry, so the
least recently used rider goes first (#578). The frontend
fetches `/api/v1/map` in parallel with `/api/v1/tours`, so a cold start is paid once,
and overlapping renders queue behind the load in flight instead of each
fetching it again (#580).

## Response size and cold start (#578)

- **Compression.** `apiRoute` compresses any JSON response of 32 KB or more for a client that
  accepts it: brotli at quality 4, else gzip at level 1, with `Vary: Accept-Encoding`
  (`functions/src/lib/compression.js`). On a 1.9 MB `/map` body those settings took about 60 ms
  and 25 ms, off the event loop, against 80 to 90 ms for the defaults. Smaller bodies go out
  as they are: the saving would be a few kilobytes.
- **The export stays one response.** It is built in memory, not streamed. The upload limits
  bound it: at most 1,000 tours of at most 5,000 stored points each. That worst case measured
  about 410 MB of heap and 107 MB of JSON, inside the Function App's 2,048 MB; 100 saved plans of
  the same size, not in that measurement, add about a tenth. It runs once per
  request for one's own data, so streaming it would add moving parts to a GDPR endpoint for no
  everyday gain.
- **Ownership reads stay.** `EditTour`, `DeleteTour` and `DeleteImage` read the tour before they
  write, because every tour-scoped handler loads the tour through `loadOwnedTour` (security.md,
  "Posture"). Since the track moved out (#615) that read is a small document.
- **sharp loads on first use.** Every function shares one worker, and `sharp` was 42 of its
  434 ms of `require` at cold start, paid by every function but only used by uploads.
- **The page wakes the API.** On load, before its scripts set up the session, the deployed
  page sends a `GET /api/v1/health` it does not wait for (`wakeApi` in `ui/api.js`), so a cold
  instance starts while MSAL and the translations load. It costs one execution per page load,
  inside the free grant. Always-ready instances would remove the cold start but bill while
  idle.

## Upload limits (#549)

Entra lets anyone sign up, so the API caps what one rider can make it store
and compute:

- **1,000 tours, and the space the rider has** (250 MB, or 5 GB; see "Limits for
  riders"; `lib/userQuota.js`), checked by
  `UploadTour` and `UploadImage` before the costly part (the GPX parse, the
  blob writes). The usage is summed from sizes recorded on the documents
  (`gpxBytes` on a tour, `bytes` on each photo entry): one single-partition
  query per upload, and a delete frees its bytes with the entry, so there is no
  counter to drift. Concurrent uploads can pass a cap by a few; the rate limit
  bounds by how many.
- **100 uploads an hour** per rider, tours and photos together
  (`lib/rateLimit.js`): a token bucket, so a tour with its 20 photos goes up at
  once. It lives in each instance's memory, so with N instances a rider could
  get up to N times that; `maximum_instance_count` (2) bounds N. A shared
  store (Cosmos, Redis) would make it exact at a cost per upload that this
  scale does not need.
- **250 MB of uploads at once, then 50 MB a day** per rider, counted by a second
  bucket in the same place: the GPX files and resized photos about to be
  stored. The space counts only what is there now, while a deleted file is billed
  for up to 28 more days (it stays 14 days as a previous version, and that one 14
  days in soft delete, #541), so the space limit alone would not bound the bill.
  With 5 GB of space it is **2 GB at once, then 1 GB a day**, which fits a history
  of hundreds of tours with photos. The refusal is the upload limit's
  (`429 errors.rateLimited`).
- **600 requests at once, then one every 10 seconds** per rider, over all
  endpoints (`lib/requestGate.js`, called by `authMiddleware`). It bounds what the
  database is asked for by endpoints without a limit of their own. The admin is
  exempt; since that takes a read, the role is looked up only once a caller is
  past the limit, and once a minute at most.
- **Exports and map loads** per rider: one export at a time, until its answer is
  built, and 5 in a burst, then one every 10 minutes; 60 map loads in a burst,
  then one a minute (a visit needs one), a page of the map (`?limit`) counting
  like the whole. An export of a full account is about 97 MB of JSON and stalled the
  event loop for 2 s, an uncached whole map of one for 6 s (measured with
  fakes); five such exports at once ran out of an instance's 2 GB. The map's
  message appears above its retry button.
- The platform ceiling: at most 2 Flex instances, and a budget that stops the
  Function App once the month's actual spend reaches it
  ([infrastructure.md](../how-to/infrastructure.md#budget-stop)).

## Limits for riders

The operator pays for what everybody stores, so there are places for 20 riders
with 250 MB each. Both are defaults that the admin changes in the app, with a
switch to pause new riders and one per rider for more space.

- **Who counts.** A rider is somebody with a document in `users`. Whoever has one
  gets in with one read of it, before any limit is looked at: a full, paused,
  missing or unreadable list never shuts anybody out who uses the app already.
  So does somebody with tours but without a document, from before `GetMe` created
  one; they get the document back, past the limit if need be.
- **One item for all of it.** `service.limits` in the `users` container holds the
  two limits, the pause and the list of places (`id`, `joinedAt`, `moreSpace`).
  Taking a place replaces the item under its ETag and tries again on a 412, so of
  two people signing up for the last place exactly one gets it; a counter beside
  the documents, or counting them, would let both in. The place is taken before
  the document is created. If that fails, the same person uses the place again.
  After it the deletion queue is read once more: a sign-up that crossed the deletion
  of the same account gives place and document up again, because the deletion job
  refuses an entry whose rider has a document.
  The dot in the id keeps it apart from riders: a token subject and the ids the
  deletion job accepts never have one.
- **Created on first need**, from the documents there are, more than the limit if
  there are more. There is no migration step, and deleting the item by hand resets the
  limits to the defaults without removing anybody.
- **The space limit waits for the admin.** Until an admin has opened the app
  once, everybody keeps the 5 GB they had, so a deploy before the role is set
  cannot limit the operator. The first `GET /me` of an admin puts it into force.
  Whoever then stores more than the limit keeps it all and uploads nothing new.
- **Unreadable limits** (a hand edit gone wrong; the item is held to the bounds
  the admin page has): riders carry on, with the space of before; new ones get a
  500, since letting them in on a guess could go past the limit. How to repair it
  is in [configuration.md](../reference/configuration.md#the-admin).
- **A deleted account frees its place**, as the purge's last step and best effort,
  since a deletion must never wait for it. `GET /admin/riders` repairs what was
  missed: it adds whoever has a document and no place, and drops a place without
  a document after an hour, by when a sign-up is long finished. The deletion job
  runs the same purge, and accepts no more than before.
- **Changes are made for the limits the admin saw.** `PATCH /admin/limits` sends
  back the `revision` it was shown, made of the limits themselves, so another
  change in between answers 409 while a rider joining does not.
- **Whoever is refused is signed out at once**, only in this browser, with a dialog
  that stays. Their token is kept in that dialog alone, for the one thing they may
  still want: `DELETE /account`, as Microsoft keeps the sign-in account they just
  made. Only the two error keys do this. Any other 403 on `GET /me`, such as Azure's
  own for a stopped app, ends no session and offers no deletion to a rider.
- **The admin's page is a dialog with an address** (`#/admin`), so Back, Escape and
  a bookmark work without a router. Its code loads when it is opened, as hardly
  anybody does, and the riders' names leave the page when it closes.

**The exception to "no cross-partition queries".** `users` is partitioned by id,
so "everybody" is a query across all partitions. `db.listUsers` is that query, and
only `lib/serviceLimits.js` may use it, for creating the item and for the admin's
page (`test/unit/crossPartitionReads.test.js` fails on a second one). The rule
protects request paths that riders use from costs that grow with everybody's
data; this one runs once in the item's life and when the admin opens their page,
over at most about a hundred small documents. The alternative, a second list to
keep in step with the documents, would be wrong exactly when it is needed: to
repair the first. The used space needs no such query: it reads each rider's
partition on its own, five at a time.

## API versioning and paging

Routes live under `/api/v1/` (#579), so a later breaking change can ship as
`v2` beside it. The unversioned paths stay as aliases for pages loaded before
the move: GitHub Pages deploys after the Functions, and an open tab keeps its
old modules. Each alias is registered by the same `apiRoute` call with the
same handler, so it cannot authorize differently; remove them once no page
that old can still be open. The upload is `POST /tours` with the metadata as
form fields beside the file, like every other write carries its data in the
body; the alias `tours/upload` still reads the query string.

`GET /tours` and `GET /map` page only when asked (`?limit`): the frontend
still loads everything, since a rider's tours fit one response. A page is
chosen by position (`OFFSET … LIMIT`, ordered newest first), and the
continuation token is that position, encoded. Not Cosmos's own token: the
emulator ignores `maxItemCount` on ordered queries and answers a forged token
with 500, so its paging could not be tested here, and a position is a number
the API validates itself. OFFSET reads cost more RU the deeper they go,
which the number of tours per rider bounds.

## Frontend behaviour

- **The theme is a choice of the app, not of the OS alone**: light, dark or system, kept per
  device in localStorage (`bikebuddy-theme`) like the line style. `theme-boot.js` resolves the
  choice to a `data-theme` attribute on `<html>` before any CSS paints (the CSP forbids an
  inline script); the tokens in `base.css`, the story page's bands and the map's tile filter key
  off that attribute, so a saved choice wins over `prefers-color-scheme`, which only the
  unresolved "system" follows.
- **Three places, and what lies on them.** `ui/places.js` alone knows which place is open:
  tours, collections or, on a phone, the map. `#app-layout[data-place]` and the bar's
  `aria-current` follow it, and Back leads from the others to the tours. A tour, a plan, a
  collection, a trip or the search is no place: it opens through `ui/router.js`
  (`pushLayer`) on top of one, and closing it leads back there. The bar of a phone shows only
  while nothing lies on top, but for You: a dialog that on a phone is a place of the bar as well, and ends above it.
- **Back closes what was opened last, at every width**: a menu, a selection, the large map, a dialog, a page. All of
  them are layers of `ui/router.js`.
- **What a dialog opens lies on top of it and leads back to it** (`openOnTap` in `ui/screens.js`): the picture, video
  and book of **Share**, the comparison, the search and the booking text of a hotel. The details of a hotel save what was
  typed before one moves the night, and stay open below; only a choice that makes them pointless closes both.
- **The rider sets how much is map.** One height was too small for a trip and too large for a list, so a grip
  below the map (`ui/mapGrip.js`) has three; the browser keeps one choice for the planner, a collection, a
  trip and an open tour, and a window under 600 px starts with the small map. The rain map
  lies on the map and needs its height: meanwhile the grip has only the two larger ones and stores nothing.
  The map fits its lines again only if they were all in view before.
- **A route fills a phone's map**: 20 px stay free around it. At the top there are 56 for the buttons, unless the
  route is narrow enough to go up between them, and 104 with photo pins, which stand on their place
  (`roomAroundRoute` in `lib/mapSizes.js`). Leaflet goes in whole zoom steps, so up to
  half the width can still stay free: steps in between would scale the tiles and blur their names.
- **What is chosen for the map does not lie on it.** Line style, the line chooser and the choice of a road
  are sheets of the page (`createMapSheet` in `ui/menuSheet.js`), without a veil: their effect is on the map.
  In the map's own container they were cut off by it and lay below the page's bar.
- **What can be done with a tour or a plan is in the menu of its head** (`ui/panelMenu.js`), not at the end of its
  page, where many photos hid it. The menu holds only what is possible just now, and what deletes comes last.
- **One photo is deleted at once, with Undo**, also in the viewer, which shows it again then. A finger has no
  bin on the thumbnails: it would hit it when it opens a photo.
- **A bar and a rail, one `nav`.** The same buttons in the same order at both widths; CSS alone
  moves them. No header row, so a phone keeps 56 px more for the list, and a laptop too.
- One Leaflet map: on mobile it moves into the detail panel instead of a second
  instance being created. Closing the panel keeps the map where it is; only
  "Show all" refits. From 1,100 px on the panel is a card on the map, and a fit
  leaves out what it covers (`coveredByCard` in `ui/map.js`); below that it takes the list's place.
  The other lines stay at a quarter of their strength and can still be clicked; on a phone
  the tour has the map to itself. A saved plan has such a card too (`ui/planCard.js`), from
  769 px on: looking at one does not load the planner over the list. It has no address of its own,
  and closing it fits all tours again, as the list of plans has no "Show all".
  A plan that becomes a ride leaves the map where it is, as the ride opens at the same place.
  Photo pin markers persist across renders to avoid flicker.
- A list has all its rows, without pages: a rider scrolls through a season, and a page of ten hid what a
  sort had moved. A row out of sight costs no layout (`content-visibility: auto` with the height of a row
  kept free). The browser remembers the height of a row it has shown, so rows are kept and only their
  status changes (`ui/keyedList.js`): made anew for each tick, they threw the list hundreds of pixels
  away. On a browser slowed down fourfold a tick takes about 0.1 s with 300 tours and with 1,000.
- A ride opens by itself when it is stored only if its rider still waits for it, at the upload or in the
  planner (`ui/newRide.js`). An upload takes long on the road, and whatever is read or typed meanwhile stays.
- The selection bar takes the place of the tabs, the sort and **Select**, so that nothing else
  can be meant while rows are ticked. The search field stays beside it where there is room.
- Ticking tours in select mode fits the map to them, except while the in-view
  filter is on: its list follows the map, so a refit would change the list the
  rider is ticking in. For the same reason closing the planner then brings back
  the view from before planning.
- Routes draw on one canvas, not an SVG path per tour that is
  re-projected on every zoom. Pin thumbnails load lazily, and pins are grouped
  on a grid, so a zoom compares each pin only with its neighbours (#580).
- A tap on a line opens its tour, with a mouse up to 6 px beside the line and
  with a finger up to 20: 8 and 22 px from the middle of a line of the usual
  width. The nearest line is meant, unless another lies less than 4 px farther
  off, as rides from one home share their roads: then a small list at the finger
  asks which one. A pin, or a number on a line, comes before every line. A tap
  waits 0.3 s for a second one, as a double tap on a line still only zooms.
  While planning, no other tour's line is drawn, so a tap there adds a stop.
- The app looks for these lines itself (`frontend/src/lib/linePicking.js`):
  Leaflet reports only the topmost. It keeps every line in units that no zoom
  changes, cut into sections of 50 points with a box around each. With 200 lines
  of together 100,000 points crowded around the finger, finding them took 1 ms,
  3 to 4 with the CPU slowed four times. The first tap after the points arrive
  also converts them: about 21 ms, and 70 to 100 slowed, once and on top of the
  0.3 s. Leaflet still turns the cursor into a hand, and looks under the pointer
  at most every 32 ms.
- Lines on a canvas cannot take the focus. For the keyboard the list has every
  line, and in front of the map stands "Lines at the map centre", there only
  while it has the focus; a cross marks the place.
- Where every line has its own colour, it also has a number and a white edge,
  since a colour alone tells some riders nothing. A selected line is drawn wider
  and the others pale; their numbers turn white instead, and stay readable. A
  number moves along its line where it would hide another. Selecting in the list
  moves the map only if the line is not fully in view, and never closer; a tap on
  the line itself never moves it. With 200 such lines of 500 points a zoom step
  takes about twice as long as on the map of all tours, which draws no edges.
- The mouse on a row of a collection or trip lifts its line, and on a line marks its row
  (`ui/linePointing.js`): neither selects, dims the others, moves the map nor scrolls the list. It looks for
  the line at most once a frame.
- "Reduce motion" makes the map jump to a tour or a line instead of flying there.
- Search (`lib/search.js`) runs in the browser over the lists that are loaded. It
  folds each text once per change of the lists, in two spellings: "ö" as "oe" and
  as "o", "ß" as "ss" and as "s"; what is marked is traced back letter by letter, for the
  rows shown only. Each word has to be in the name, a place, the description or
  the date, where all that is said of a date has to fit one day. A hit in the name
  comes before one in a place, that before a date, and the description last.
  Letters scattered over a name count only if nothing else is found. Of each group
  30 rows are drawn, the rest on demand. Over 3,000 rides a letter typed costs
  about 0.1 s on a browser slowed down fourfold.
- On a phone the search is a screen of its own, which closing empties. Until there is a last search it
  offers the five newest rides. Beside the
  rail its results take the place of the lists; a tab leaves it for the whole
  list, and **Select** shows the lists again with what the search has left, so that all of
  it can be deleted or collected. A filter finds no collections, as none of the four says
  anything of one.
- A render keeps the lines of the tracks it drew before and only adds or
  removes the rest: each track's segments are kept per points array, which a
  refetch replaces. The in-view list drops a tour wholly outside the view by
  its extent, without scanning its points. Pins are placed only for photos in
  and just around the view, re-placed on a debounced `moveend` (#580).
- The phone layout opens on the list with the map hidden, so it loads
  `/api/v1/map` only when the map is opened, or when the page grows into the
  desktop layout (#580). Turning a phone can cross between the two layouts: an
  open tour then takes the map along, in or out of its panel, and is fitted
  again. An enlarged map stays enlarged, and in the phone layout Back closes it,
  after any dialog in front of it.
  While planning, the map stays with the planner.
- The language is saved in the browser and applied before anything loads. A
  saved account language that differs reloads the page once on a new device;
  checking it before `/api/v1/tours` would delay every sign-in for that one
  case. Changing the language reloads. Photos upload at full size: shrinking
  them in the browser would drop the EXIF GPS the pins need (#580).
- Back closes the open panel or modal while the selection stays (#442, #443).
  Closing one with its button or Escape takes its history entry back too, so
  Back never lands on a closed layer, and a reload starts the depth over
  (#586). Forward reopens nothing: it steps straight back to the entry of what
  is open, so the next Back closes that. Taking an entry back is asynchronous, so
  a layer opened meanwhile (the longest ride, from the statistics) gets its entry
  once that is done.
- Open dialogs form a stack: Escape, the focus trap and returning focus act on
  the one on top (profile → delete account, a tour → question about it). A menu that
  uses Escape to close marks the key handled, so its dialog stays open. When
  the session ends, the whole stack closes the same way. With no dialog open,
  Escape closes the large map, and the focus goes back to the
  button that opened it.
- "You" is a dialog, and on a phone a place of the bar as well: it ends above the bar, which marks it
  and stays in use, so it is no modal dialog there (`aria-modal="false"`, no focus trap). The + closes it first, as a
  screen it opens would lie below it. A link out of it (the privacy notice) leaves a mark in the history
  entry, so Back opens it again even if the browser has dropped the page.
- In the phone layout, also at 200 % zoom on a desktop, an open tour covers the
  list. The list is then `visibility: hidden`, so neither Tab nor a screen
  reader enters it, and it keeps its scroll position.
- A malformed `#/tour/` link opens no tour, and blocked storage costs only the
  saved line style and language, never startup.
- One tour or plan is deleted at once, as Undo is the way back; a question before it would be one more tap
  for the same safety. Several are asked about, since the question names what a slip may have ticked.
- Deletes are undoable: the DELETE is deferred behind an undo toast for six
  seconds (`frontend/src/lib/pendingActions.js`). A page that is hidden or
  closed within that window sends every pending delete at once, with
  `keepalive` requests, instead of losing it with the timer; an Undo after
  that says it is too late. Signing out sends them too, before the token goes,
  and waits at most ten seconds for the answers: of a delete too large for
  that, the tours not sent yet stay. If the session expires instead, an Undo
  still stops the delete, but shows nothing until the rider signs in again. A
  404 counts as deleted (another tab was first), and a tour list reloaded
  within the window leaves the pending tours out (#559). Still best-effort: a
  browser killed outright sends nothing, and the server has no soft delete.
  Ctrl+Z or Cmd+Z outside a text field presses the newest Undo: by Tab the
  button is further away than six seconds. A delete therefore never leaves the
  focus in the search field, not even when it empties the list.
- Map tiles come from `tile.openstreetmap.org`: keyless, and within the OSMF
  tile usage policy for interactive viewing (attribution shown, a Referer
  sent, nothing prefetched, the service worker never caches tiles). The picture
  to share fetches its own tiles from there as well, at most the sixty its
  rectangle needs, and draws the credit on itself. The map has no
  dark style, so dark mode shows the light tiles through a CSS filter that
  inverts them and rotates every hue back, so water keeps its blue (#843); a
  saturation cut keeps the inverted greens of forests muted. CARTO was dropped when
  its keyless tiles started carrying an "API key required" watermark (September
  2026). OpenFreeMap's keyless vector tiles, drawn by MapLibre GL, were tried
  (#660) and dropped again: the grey OpenStreetMap map read best, and MapLibre
  added about 300 KB and main-thread rendering.
- Leaflet ignores a new view while a zoom animation runs, so a tour picked
  then would leave the camera on the previous one: the latest fit waits for the
  animation's end and then jumps there unanimated (`whenCameraFree` in
  `ui/map.js`). A tour opened before `/api/v1/map` has answered, like the one
  in the address, keeps the map as well: the other routes are drawn once it is
  closed.
- An upload whose answer never arrives may still have been stored. A new plan has
  an id the app picked, which makes a second try harmless; a tour has none. So the
  app says that the tour may be saved and reads the list again to show it, for an
  upload and for **Mark as ridden**.
- iOS page zoom is handled by a gesture handler instead of a `maximum-scale`
  viewport meta.
- The line style is saved on change, not on every input event.
- The account-deletion confirmation phrase (`DELETE`) is not translated: it is
  a typed safety check, identical in every language.
- Icons are inline SVG from one sprite (`icons.svg`), not emoji, so they render
  the same on every platform.
- The service worker asks for the page alone, network-first, and takes every other file from this
  device while the page is of the release that is here. It used to ask for each file on each load, some
  200 questions for a single reload, and GitHub Pages refused the address with its "Rate limit
  exceeded" page: its limits are undocumented, but they are there. The page's `ETag` could not say
  whether there was a new deploy either, as GitHub's servers name the same file differently, so some
  reloads loaded all 600 files again. Now `tighten-csp`, the last step before the upload, stamps the
  page with its release and writes `release.json`, a hash of each file (`functions/scripts/stamp-release.js`):
  a reload is one question, and a deploy the files of the start (about 210, once) and those whose hash
  has changed. A checkout is not stamped and behaves as before.
- What the worker loads is of one deploy: each file is held against its hash, at most ten at a time,
  and the first that fails ends it. The copy is replaced only as a whole, once every file has arrived
  in full: with a new worker, or a few seconds after a load that brought a new page. A load that brought
  a new page comes from the network until then, each file asked for with `no-cache`: GitHub Pages lets
  the browser reuse one for ten minutes, which mixed two deploys' modules and left the page a grey
  skeleton. It hands each file on with `no-cache`, too: with those ten minutes a tab that reloads runs
  the modules it still has in memory, without asking the worker, under the page of a newer deploy.
- **It decides once for each load of the page**: after the first file that fails, is refused (429 or a
  server error), or takes longer than two seconds, all of that load comes from the cache, as each level
  of imports would wait again. So neither the network nor the cache runs one deploy's HTML with
  another's modules. One gap is left: which loads run from the cache is known only to the running
  worker, so one that the browser stopped in between may fetch a later module from a newer deploy; a
  reload cures it. The worker deletes no cache but BikeBuddy's own: cache storage belongs to the whole
  origin, which a fork under `github.io` shares with its owner's other sites. Cache-first behind a
  hand-bumped `CACHE_NAME` was dropped after a missed bump left users on stale code (#544); the release
  is stamped by the deploy, so there is nothing to bump, and the name changes only to discard an old
  cache.

### One look for every screen

The screens grew one after the other and had four heads, five looks of "chosen" and twenty sizes of text. Now each
part exists once, and a screen says only what is its own.

- **Values** are properties of `css/base.css`: the colours, six sizes of text, the heights (44 px for what is tapped,
  52 for a row, 56 under Today), the layers and one shadow. Gaps are 4, 8, 12, 16 or 24 px. `css/controls.css` has what is
  tapped, ticked, dragged or written in, `css/dialogs.css` heads, dialogs and menus. The sizes of text are `rem`, so all of
  it follows the text size set in the browser.
- **Two forms on a phone.** A page (`.modal`) fills the screen, with the way back at the left: a form needs the height for
  the keyboard, a list for its length. A sheet (`.modal.sheet`, and the menus of `ui/menuSheet.js`) is as wide as the
  screen and lies at its lower edge, with a cross at the right: a menu, a question or a few buttons are at the thumb
  there, and the page behind stays in sight. Beside a map both are a card, and a menu hangs at its button, but never
  covers it: the second click of a double click would choose something. Turning the phone from one to the other closes
  an open menu.
- **Three dialogs stand over the list, not in the middle**: where to sleep, places on the way, and one more stop of a
  trip. They ask about a place on the map, so from 1100 px it stays in sight beside them, with what they found
  (`ui/foundPins.js`). Below that a dialog covers the map, and nothing is drawn there.
- **From 1600 px an open trip is 640 px wide**, where every other panel has 420: each night stands beside the day that
  ends there, so ten days are seen at once and are compared and moved without scrolling. The map still has the greater
  part. All views of a trip have that width, as the map would jump with the tab otherwise.
- **One head** (`.panel-head`, 56 px, more where larger text needs it): the way back, the name and what else there is to do, for a dialog, a menu, an open tour,
  a plan, a collection, a trip, the planner and the privacy notice. Only what is below it (`.modal-body`, or the panel)
  scrolls, and what ends a form stands in `.dialog-foot` below that, in reach however long the form is.
- **Chosen looks the same everywhere**: tab, chip, tile and map button have the ground `--color-chosen` and a blue frame.
  The filled blue, with dark text on it, is left to the one button that goes on. Orange (`--color-warning`) is only the sign of a warning.
- **Corners are square.** Round is only what is a circle: a place on a map, the avatar, what turns. The rule for all
  controls is the first one in `css/controls.css`; boxes set none. Whoever wants round corners again gives that rule, `.btn` in the same
  file and `.modal`, `.sort-menu-list` (`css/dialogs.css`) and `.toast` one property from `css/base.css`.
- **A test holds it** (`frontend/test/stylesheets.test.js`): it refuses a size of text outside `css/base.css` and a rounded corner that
  is no circle.
- **A notice covers nothing that can be used** (`css/feedback.css`): above the bar or the buttons at the lower edge,
  also of a page that is open over the app; above a menu; and below the head of a page while a sheet lies over it, or
  of a dialog beside a map. Whoever used the keyboard in it is back where they came from when it goes. One without a button takes the place of the one before;
  an Undo and an error stay their time, and the same error is shown once.

## Route planner

A rider taps or searches for 2 to 10 stops, sets a motorway limit, and may
prefer curvy roads or ask for a round trip; the route draws on the map,
downloads as GPX and can be saved as a plan.

- **Why Valhalla's public server.** It is free, which the €5 budget demands,
  and has a motorcycle profile. FOSSGIS e.V. hosts it, open to the public,
  under a fair-use policy enforced by rate limits. Running our own would need
  an always-on machine with the map data. Valhalla's README asks apps
  published to end users to announce themselves in its GitHub Discussions and
  to send `X-Client-Id`; `ROUTING_CLIENT_ID` in `infrastructure/functions.tf`
  does the latter, and a fork must put its own site there. FOSSGIS's
  [terms](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/)
  also ask for a User-Agent that names the app, which is the same value, and for
  a link to report errors in the map, which stands below the planner's credit.
- **Why at most 10 stops.** The server refuses more in one request ("Exceeded
  max locations: 10"), and splitting a ride into several would work around the
  limit of a service we use for free.
- **Why our API calls it, not the browser.** FOSSGIS sees neither the rider's
  IP address nor their account, only signed-in riders can use it, and the pace
  and the per-rider limit below can be enforced. The CSP needs no new host
  either.
- **The motorway limit** (`lib/planRoute.js`, `lib/motorwayAllowance.js`).
  Valhalla is asked only to prefer or to avoid motorways, not for a number of
  kilometres. So the first request prefers them, and a route that stays within
  the limit is the answer. Otherwise it is cut 2 km before the limit is used
  up, and a second request, from there on, avoids motorways. That spends the
  allowance at the beginning of the ride, to get out of a city. The rest must
  still reach the next junction, so it can overshoot: then the cut moves back by
  the excess plus 2 km, then plus 4 km, for up to three tries. A smaller step
  often stays between the same two junctions: in a model with random junctions,
  500 m lost the motorway altogether in about a quarter of the rides, this one
  in almost none. After the last try, and for a limit of 0, the whole way avoids
  motorways. "Avoid" is a strong preference, not a ban, so
  where nothing else is found the route goes over the limit, the answer says
  `withinMotorwayLimit: false` and the panel shows it.
- **Round trips.** The API adds a way home from the last stop straight to the
  first. Each direction has the whole allowance, so the ride can hold twice the
  limit: the way home spends it at its end, to get back into the city.
  Repeating the way out bores a rider, so the way home always asks for
  alternatives and takes the one that runs along the way out least
  (`sharedPart` in `lib/routeGeometry.js`), not the curviest. It can only pick
  from what the server offers: measured from Frankfurt, 26 % of the way home ran
  along the way out for Miltenberg, 33 % for Gersfeld and 88 % for Rüdesheim.
- **Curvy roads.** Valhalla has no such option, so the API asks for up to two
  alternatives and takes the one with the most degrees of bend per kilometre
  (`curviness` in `lib/routeGeometry.js`, which leaves out the sharp corners of
  city streets). It applies to the way out. Valhalla offers alternatives
  between two locations only, so with stops in between the rider picks the
  curves by placing them.
- **Tolls and ferries** (`lib/roadsToAvoid.js`) are avoided like motorways, by a strong
  preference (`use_tolls` and `use_ferry` at 0), not by a ban: Valhalla's `exclude_tolls` and
  `exclude_ferries` count only where the server's operator allows them, are ignored elsewhere,
  and would leave an island without any route. An alternative that has one all the same is
  dropped as long as another has none. Where every route has one, the app says so. In a trip
  they hold for every day or for one, on a transfer day too.
- **Seen on the map** (`frontend/src/lib/roadMarks.js`). A route keeps from and to which kilometre
  each toll and ferry is, not positions: so they fit the line in full as well as its outline.
  Valhalla tells it for a whole manoeuvre, so a toll can look longer than it is. A route stored
  before that is calculated once more when its day is opened, and answered as it was where that
  fails; the others were left alone, as a new fingerprint for all would have cost the shared
  server every day of every trip.
- **How much slower.** Either choice, curvy or least repeated, is made among the
  routes within the motorway limit that take at most 1.35 times as long as the
  quickest of them.
- **A day of a trip** (`lib/planDay.js`) goes by the same rules, but the rider says
  where its motorway is: at the start, at the end, or at both ends, with the whole
  allowance for each. At the end the quickest way is cut from behind and the way up to
  the cut asked for anew; the stops before the cut go into that request, so none is
  lost. For both ends the quickest way is cut twice, and one request goes from one cut
  over the stops to the other. If the quickest way needs no more motorway than both
  ends allow together, it is taken as it is. A transfer day is the quickest way,
  whatever its motorway. A loop with one stop is planned like a round trip, without
  the same road twice; one with more stops is one request over all of them.
- **Heights** come with the route (`elevation_interval`, every 100 m), so they need no
  other service and no further request. They are cut and joined with the line, each at
  its distance along the ride. The climb leaves out what is only noise, by the rule for
  uploaded tours (`gainAndLoss` in `lib/parseGpx.js`). Where the server knows no height
  the profile has a gap, and without any there is no climb instead of a climb of 0.
- **Every place of a day keeps a point on the line** (`checkpoints`). Distance and
  time are counted from the start through all the pieces, so the last checkpoint is the
  whole day, and the line is thinned around the places, never over them.
- **Pace.** Each instance starts at most one request a second to the public
  server, and refuses a request that would wait more than ten seconds. A plan
  takes one to five requests, a round trip two to ten (usually six in our
  runs), so it takes several seconds. A day of a trip takes as many, and once: it is
  stored then. Several instances together can exceed
  that pace; at this scale one is the rule. The panel waits 600 ms after the
  last change before it asks, and has one request in flight at a time, so
  changes made while it waits cost one more plan, not one each.
- **Per rider**: one plan at a time, so one rider cannot fill the queue all
  share, and 60 plans in a burst, then one every 30 seconds, since every moved
  stop plans again. A round trip counts as one plan, and so does a day of a trip that is
  not stored yet, or a request for the roads between two places. Both are kept in each
  instance's memory, like the upload rate limit, so a rider could get more
  across several instances.
- **In an outage** (the server is down, refuses us, or takes more than ten
  seconds) the API answers `503 errors.routingUnavailable` and the panel says
  so. There is no retry and no second provider; the rest of the app does not
  depend on it. Only Valhalla's error codes for "no such route" are the rider's
  to fix (`400 errors.routeNotFound`); any other refusal is logged as an outage.
  A request without any answer is given up in the browser after a minute, as the
  plan can neither be saved nor be calculated anew until it ends.
- **The figures and Save are one sticky line at the lower edge**, in the place of "Looking for a
  route" and of the error, not a block after the settings: what a change costs is the
  reason for making it, and on a phone that block was always out of view. **Save** is there only
  while something is not saved, so the line answers that question too, and so does the plan's row in the
  list. The sentence about the motorway limit would take the line two more rows, so
  it stands above it, and in the line the kilometres turn red.
- **The settings are one row that says what is chosen** and opens (`#planner-options`): most plans never change
  them, and the stops and the name need the room.
- **The old line stays on the map, pale, while a route is calculated**, as it is
  the guide for the next stop. It is a drawing only: nothing saves, exports or
  sorts a stop in by a route the plan no longer has.
- **A double tap zooms** (`tapMap` in `ui/plannerEditing.js`). The first tap adds
  its stop at once, as waiting for a second one would delay every stop; the
  second takes it back, before the 600 ms are over that a route request waits. A
  search that was running goes on, so zooming in meanwhile costs no request.
- **An empty planner opens on the rider's tours**, whose map data a phone
  otherwise loads with its map: a place search prefers what is near the map's
  centre.
- **The GPX** holds a track, not a `<rte>`, so a satnav follows the line instead
  of calculating a route of its own.

### The list of stops

- **Pointer events, no library** (`ui/plannerStopDrag.js`). Browsers' own drag
  and drop does not work with a finger. The rows stay in the DOM's order until
  the release and only move by `transform`, so nothing that arrives meanwhile
  meets a half-changed list. Only the grip has `touch-action: none`: a finger
  on the rest of the row scrolls the page.
- **Without dragging** (WCAG 2.5.7), a tap selects a stop. The arrows for it
  stand above the list, not in the row, which would take them away from under
  the finger with every step. The same bar replaces the stop: whatever place is
  found or tapped next takes its place in the list.
- **A new stop is the destination**, unless the tap is on the route: then it goes
  between the two stops it lies between (`lib/routeSection.js`). A place found
  by search is never sorted in by a guess at the best order; it is one drag away.
- **Undo** covers what a slip can lose: a stop removed, replaced, or dragged off
  by its pin. A changed order is dragged back. The notices go away with the plan
  they belong to.
- **An undone change costs no route.** Each earlier list of stops is remembered with its route
  and the settings it was calculated with (`ui/plannerUndo.js`). The routing server is asked
  again only if there was no route yet or the settings have changed since.

### Saved plans

- **A container of their own, not a status on a tour.** A stored tour counts as
  ridden in the list, the map, the statistics and the quota, and a plan is not.
  With a status field each of those readers would need a filter, and one
  forgotten, or a page or API from before it, would count a plan as a ride. The
  price is that account deletion and the export name `plans` explicitly
  (`lib/accountPurge.js`, `ExportData`).
- **What a plan holds** (`lib/plan.js`): the name, the stops with the names found
  for them, the settings, and the last calculated route, so opening a plan asks
  the routing server nothing. The points sit beside `route`, so the list selects
  the figures without them. A plan saved while no route was found has neither.
  A save replaces the whole document, so a route calculated for the old stops
  cannot survive one without a route.
- **Two tabs in the place of the tours, planned and done**, by the WAI-ARIA tabs pattern; an
  arrow key shows its tab at once, since both lists are already loaded. Done is
  the default, and the tab is view state only: neither in the URL nor stored.
  Search, sort and selection sit above the tabs, as both lists have them
  (`ui/listRow.js` builds the rows of both), and each tab's number shows, while
  rows are selected, how many of them a search leaves. A selection belongs to the tab it was made in and
  ends with it. The in-view filter shows with the done tab alone, as plans are not
  on the map. A failed load marks the tab of its list, as riders on the other one
  would not see it, and hides the number, as 0 would read as no rides at all. The
  done tab is named after the rides where "done" alone would mislead: "Ridden" in English, where "Done"
  reads as a button; "Completati" and "Concluídos", as "Fatti" and "Feitos" also
  mean facts and deeds; "Erledigt" in German, as "Gefahren" also means dangers. Cards,
  rows and menus say the word of the tab, so one state has one name.
- **A suggested name follows the stops** (`ui/plannerName.js`), as a plan saved
  without a name would otherwise be called the wrong way round once it is reversed.
  A name the rider typed stays, and so does that of a stored plan nobody has
  changed when the names of its places arrive late: it would count as unsaved.
- **No backfill.** Plans are a new document type with a version of their own
  (`PLAN_SCHEMA_VERSION`); no existing document changes.
- **100 plans per rider**, about 10 MB at the most points a route can have.
  Saves share the uploads' rate limit. Saves at the same moment can pass the
  100 by a few, as uploads can pass their cap.
- **Two devices.** A save sends back the `updatedAt` its plan was opened with.
  If the stored one is newer, or changes before the write (`IfMatch`), the API
  answers `409 errors.planChanged` instead of overwriting it, and the next save
  keeps the rider's version as a new plan. The planner first reads what is
  stored: if that is what it sent now or since the last answer, an answer was
  lost, and it saves over it. `updatedAt` travels in the body
  because `_etag` stays server-side and the platform's CORS settings do not
  expose an ETag header.
- **The app picks a new plan's id** (`POST /plans`), and sends the same one on every
  try, so a save whose answer got lost can be repeated: the API answers 409, and the
  app saves over what that first try stored, as long as nobody has changed it since
  (its `updatedAt` is still its `createdAt`). Otherwise it is the conflict above. The
  id counts within the caller's partition only, which comes from the token, so one
  that another rider already uses neither reaches nor reveals their plan.
- **An unsaved plan outlives the page** (`ui/keptDraft.js`). Signing in again after
  the session expired loads the page anew, and so do a reload, a change of the
  language and a phone that dropped the tab in the background. So the plan waits in
  `sessionStorage` with its Entra account id: it is gone with the tab, taken out as
  soon as someone is signed in, before anything loads, and shown only to the same
  rider. It is written when the page goes and when it is hidden, since a phone
  gives no other sign before dropping it, and again when a save, a finished ride
  or the sign-in changes it while hidden; back on screen it is removed again.
  Therefore neither the logo's reload nor the language asks about unsaved changes;
  signing out does.
  A plan that is stored as it is, an empty one, and any plan after signing out or
  deleting the account are not kept.
- **From plan to tour.** The API has no operation for it. The browser uploads the
  recorded GPX, or for **Mark as ridden** the plan's own, through the unchanged
  `POST /tours`, and deletes the plan after that succeeded. A failure in between
  leaves a plan too many, never a lost ride.
  **Mark as ridden** asks first instead of offering Undo: undoing would have to
  delete the new tour, and a failure there would leave a ride that never was.
  Uploading the recording needs no question, but its dialog names the plan it
  replaces.

### Collections

- **Ids only** (`lib/collection.js`). A collection names tours, plans and photos and
  copies nothing of them, so a renamed tour or a new photo shows at once. A
  deleted one is left out when the collection is read, and the next save, which
  sends back what was read, forgets it. Deleting a tour therefore writes to no
  collection. Until that save the list's `tourCount` and `tourIds` still name it:
  checking would mean reading all of the rider's tours for the list. The app leaves
  out what it does not know.
- **Plans beside the tours** (`planIds`, `itemOrder`; version 4). The ids of plans stand in a list of
  their own, as tours and plans live in two containers.
  `itemOrder` holds both for the order of the rider's own and is read with it alone; an id it lacks goes
  last, so a stored collection needs no backfill: without the fields it holds tours only, in the
  order of `tourIds`. Both kinds share the limit of 200. An app from before the fields does not send them, and
  its save leaves the stored ones alone. Plans are looked up in the caller's partition only, so another rider's id
  finds nothing and says nothing. Neither field is indexed, as no query asks for them.
- **The rule of a collection** (`rule`, version 5; `lib/collectionRule.js`). A collection may be filled by
  what rides have in common: year, months, a part of the map, length, words in the name. Only the app
  reads the rule, from the list of tours it has anyway (`frontend/src/lib/collectionRule.js`); the API
  checks shape and size, so no request reads all tours for it. The rides that fit are saved in `tourIds`
  like any others: whatever reads a collection needs to know nothing of rules, and texts, highlights and
  the order work as before. A ride taken out by hand stays out through `leftOut` in the rule, the 200
  latest. The rule is followed when the collection is opened. A stored collection has none and
  is a plain list, so there is no backfill. An app from before the field names none in its save, and the
  stored one stays; `{}` ends it. It is not indexed, as no query asks for it.
- **State is worked out, never stored** (`frontend/src/lib/ridden.js`). Whether a collection is
  planned, partly ridden or ridden follows from what it holds and which of it is a ride. Stored, it would
  have to change with every upload and delete, in documents that name the tour and that the API would
  have to find first. The list of tours and the list of plans are on the page anyway. A trip counts its days
  with a route, a rest day never; an empty collection has no state. While one of the lists is missing, what a
  collection names counts as still there, and its card gives no length.
- **Trips and collections share a page** (`ui/collectionsPage.js`). To a rider both are "the Alps
  this summer": things to look forward to, and then to look back on. In two groups above two lists they
  pushed the tours down and hid one behind the other's tab. A trip is a collection with days, so nothing
  nests: neither goes into the other. A rider who has both can show only one kind (`lib/cardShelves.js`,
  #835): a filter over one list, not a place of its own, which a phone's bar has no room for. It shows
  everything again with each visit, or a card would seem lost.
- **The archive is a mark on the document** (`archived`), of either kind, so it is the same on every device.
  What lies in it is listed under one line below the cards, and is left out where the rider picks a
  collection or a trip to add to. It is still found by the search and still counts everywhere, as nothing
  about the rides changed. Nothing goes there by itself. A save that does not name it leaves it, as a page
  from before the archive does not; the same goes for the cover of a trip.
- **The rides of a trip are not in the list of tours**, which says below it how many there are. To a rider
  they are parts of one journey, and ten of them bury the round of last Sunday. Statistics, years, map and
  search have them all, as they were ridden. A collection only groups rides, so its rides stay listed.
- **A ride takes the place of a plan** (`frontend/src/lib/collectionItems.js`) in one operation that names
  both ids, never a position, so it survives a conflict and Undo is one step. It asks first:
  a ride can start where a plan starts and be another. The plan itself stays saved, as it can be ridden again.
  Only a ride uploaded for its plan, or marked as ridden, is not asked about: the plan is deleted then, so
  the ride takes its place first, and if that cannot be saved the plan stays.
- **What fits a plan is measured on the plan** (`matchPlans` in `frontend/src/lib/tourMatching.js`): the
  ride follows at least 60 % of its line. For the days of a trip the shorter line counts, as the date
  narrows them down; without a date a ride to the baker's would fit every tour that begins with that road.
  The same two ends count only where they lie more than 20 km apart, or every round from home would fit.
- **One question after an upload**, however many rides there were, with a tick for each. A refused pair is
  remembered on the device and not asked again; closing the dialog refuses nothing. The rider can still
  choose any ride by hand (`ui/chooseRide.js`), with those that fit first.
- **The list names the tours** (`tourIds`), because the panel of a tour says which
  collections it is in, and the dialog that adds tours ticks where they already are.
  With 100 collections of 200 tours each, the most there can be, the answer is about
  840 KB, and 410 KB compressed; with ten of 20 it is about 15 KB. That is accepted
  for this list only, and it is read once per page load: the ids stay out of any
  other list, and highlights, texts and dates out of this one.
- **One container for collections and trips**, told apart by `kind`. Both
  are listed together and count towards one limit. Readers skip a kind they do not
  know, and answer 404 for it, so during a deploy an old instance neither breaks on
  nor overwrites what a new one stored. No existing document changed when trips came,
  so there is no backfill (`COLLECTION_SCHEMA_VERSION`).
- **Strict on every field**, unlike a plan. Saving replaces the whole document, so
  an unknown field dropped in silence, or a missing one filled with a default,
  would lose what the rider wrote.
- **A revision and a save id.** Collections save by themselves while they are
  changed, so an answer that got lost is common, and must not look like a change on
  another device. The document remembers its last ten save ids: one of those sent
  again is answered with the current state and written once, also when both arrive
  together. Any other save from an old revision, or one that loses the race to the
  write (`IfMatch`), answers `409 errors.collectionChanged`.
- **Creating is repeatable.** The app picks the id, as for plans, but a repeated
  request is answered with what is stored, not with a conflict.
- **Changes are operations in the browser** (`frontend/src/lib/collections.js`,
  `saveQueue.js`). Each names what it is about, never a position, so after a conflict
  it is applied again to what the other device saved, and what no longer fits is
  given up and said so. What is not saved stays in the tab (`bb-changed-collections`
  in `sessionStorage`, per rider), as an unsaved plan does.
- **Its screens load on first opening** (`import()` in `collectionList.js`), and their
  stylesheets with them, like that of the picture to share: `index.html` links these
  as `disabled`, which keeps their place in the cascade, and `ui/styles.js` enables
  them. Only the read of the list is part of the page; what draws the cards loads when
  the place of the collections is opened, and a tour's "In: …" with the first tour that has one. All of it at once took the signed-in
  page past Lighthouse's 5 seconds for the largest paint; every module and stylesheet
  before that paint counts.
- **Numbers on the map give way.** Of two that would half cover each other only one is
  drawn, or 40 tours from one home are a heap on a phone. The other comes back with
  more zoom, and always for the selected tour.
- **A budget of its own for saves** (300, then one every 12 seconds): saving by
  itself would use up the 100 uploads an hour a rider needs for rides and photos.
- **The length of a trip costs the list one more query**: the routes of its days lie in a container of their
  own, and the card says how far a trip is. One query for the routes of all trips, for their length only;
  an account without a trip pays nothing.
- **Reading them shares the map's budget** (60, then one a minute). Cosmos
  bills a query by the documents it loads, not by the few fields the list answers,
  and a rider's 100 collections can hold tens of megabytes of texts.
- **Highlights** (`lib/highlights.js`) are suggested on every read and never
  stored: up to 24 with the chosen ones. The first round takes the sharpest photo
  of each tour that has none, so no ride is missing; further rounds add the next
  best, at least 2 km and 20 minutes from those before. Photos whose
  look differs in fewer than 10 of 64 bits count as the same one. A photo from
  before these facts were stored is judged by what is known of it and comes last.
  The cover is the chosen one, else the best of the starred photos, else the best of the suggested
  ones: the sharpest wide one, else the first. The list finds it by the same rule, so the card shows
  the picture of the open collection, also after the chosen photo was deleted, with one more query for the
  photos of the rides in all collections: only what the rule judges a photo by, and only of rides that have any.
- **A cover of the rider's own** (`lib/ownCover.js`) is a picture uploaded for a collection or a trip, as
  one that is only planned has no photo to choose from. It comes before every photo of a ride.
  - It is stored like a photo, in two sizes under `<userId>/covers/`, so the deletion of an account finds
    it by the same prefix. There is one at most: the next one replaces it, and a photo of a ride chosen as the
    cover deletes it first, so no picture lies there that nobody sees.
  - The API alone writes `ownCoverId`, with a patch that leaves `revision` as it is: an upload is no conflict
    for a page that is just saving something else, and a save cannot name a picture that is not there.
  - It does not count in the used space, which is summed from the tours alone. It is bounded by the
    100 collections of a rider with one each, and by the limits for uploads, which count it. A rider
    without space left cannot upload one either.
- **Links for the highlights and the cover only**, not for every photo of up to
  200 tours; the rest come with `GET /tours/{tourId}` when a ride is opened.

### Trips

- **A trip is one document** (`lib/tripSchema.js`): days, stops, hotels and ideas are
  read, changed and saved together, and 100,000 characters of text are the limit of
  all. How a trip is read, that is which days are ridden and from where to where, is
  one rule in two places (`lib/trip.js` and `frontend/src/lib/tripDays.js`), which one
  test holds together (`test/unit/tripContract.test.js`), as it does the limits and what
  the API takes with what the app makes.
- **Routes are stored apart**, one item for each different route of a trip
  (`collectionRoutes`), as tracks are apart from tours. The document stays small to
  save, and opening a trip reads the routes without their points: one point read and one
  query, 400 KB for 31 long days, where the points would add 2.9 MB. So many days of a trip can have a
  route, a month of riding; 11 more can be without one.
- **A fingerprint tells which route a day needs** (`lib/routeFingerprint.js`): a hash of
  the places, the motorway, the kind of road and what to avoid, and of nothing else; tolls and
  ferries only where they are avoided, which left the routes from before that valid. So
  renaming, moving a date or putting in a rest day calculates nothing, taking a change
  back finds the old route, and days that ask for the same share it. Only the server
  works it out: every save answers which route each day is to have, and the app asks for
  those it lacks, one by one. `ROUTE_RULES` is raised when the rules change; stored
  routes are then no longer named and calculated anew when a day is opened.
- **The server calculates from its own copy of the trip.** The request names the day
  only, so a stored route is always that of the stored day.
- **A copy of a trip takes its routes over**: the same fingerprint in another trip of
  the same rider is copied instead of asked for. It counts as a save, not as a route plan.
- **300 routes per rider, cleaned up only then** (`lib/dayRouteStore.js`). Deleting a
  route as soon as no day names it would lose what an undo needs a moment later. At the
  limit those no trip names go, but for the last hour's, which an unfinished import may
  still be about to name. Requests at the same moment each find room before the others
  store, so one that stored a route counts again and takes it back if they were too many
  together; the limit of 100 collections and trips is only counted then. The clean-up reads every trip of the rider, so for a
  calculated day it runs only once the request has its turn at the routing server, and
  each time it takes from the budget of the map, the other read of a whole account.
- **A rider's own line is taken as it is.** The browser sends it once under an id the
  day then names; the first line stored under an id stays. Its time is an estimate from
  its length, and nothing asks the routing server about it.
- **What a rider does to a trip is an operation** (`frontend/src/lib/tripOperations.js`),
  as for collections, and waits in the same save queue. The functions that make one
  (`tripChanges.js`, `tripBlocks.js`, `tripTurning.js`, `tripCopies.js`) answer the reason
  where it is not possible, and never make a trip the API refuses. Undo puts the whole trip
  back (`tripHistory.js`), so it is refused once another device's change has come in.
- **One store for the open trip** (`ui/tripStore.js`): screens read `trip()` and `routes()`,
  change it only through `change(operation, { label })` and draw again on `TRIP_CHANGED`,
  so each change is saved, kept and undone the same way. It shares the holding of open
  documents (`ui/heldDocuments.js`) with the collections, but not their list: both come in
  one answer and are parted at once (`ui/collectionData.js`), so that no picker offers a trip.
- **The app asks for missing routes one after another**, the selected day first, and only
  for a day whose change is saved. It keeps routes by what shapes them, never by the day,
  so a day that moves or a change taken back has its route at once. Where a rider has asked
  for too much it waits 5 and then 30 seconds, and says so, as the browser may not read when
  the API wants to be asked again. While the routing server is down, or the page is offline,
  three tries stop all days, and one "Try again" goes on with all of them.
- **On the map another road is a stop** that is only ridden through, put where the chosen
  road is farthest from the present one (`lib/otherRoads.js`). So the day needs no field of
  its own for it, and the rider can drag it like any other stop.
- **Nights in a row at one place belong together**, be it a hotel or only a place on the
  map: they get their hotel together, and a day that arrives moves with them. Days that
  lead home do not, since each can be ridden in any order; only the days of rest at home
  belong to the day before them.
- **Every night of a new trip is a hotel** (`lib/tripHotels.js`), if only with the name of
  the place: a booking, details and rest days belong to a hotel. The place where a trip
  ends is none until a day follows. The API takes nights at a mere place all the same.
- **Text is read by rules, not by an AI service** (`itineraryText.js`, `bookingText.js`):
  no cost, no further company that sees a trip, the same answer each time. The app gives the
  rider a question to put to an assistant of their own, whose answer has a layout it can
  read. What is not understood is shown as such, a date that can be read in two ways is
  asked about, and nothing is saved before the rider agrees. A day whose number is left out
  becomes a day of rest, so that the days behind it keep their dates.
- **The places of an itinerary are chosen as a chain** (`placeChain.js`): of all hits for all
  names, those that make the shortest ride. The first hit for "Munster, FR" is a village
  more than 100 km from the one a ride through the Vosges means. A name whose hits lie more
  than 30 km apart is marked for the rider to check.
- **A GPX becomes days in two ways** (`tripImport.js`): as the line it is, or as up to nine
  points of it that can be moved, with the roads between them calculated anew.
- **A trip leaves as a file, a GPX or calendar entries**, all made in the browser. Times in
  the calendar are local without a time zone, as a rider's day is. Each entry keeps its id
  and the trip counts its exports (`calendarSequence`), so a calendar changes the entries it
  has; what is no longer in the trip is written once more as cancelled, for which the device
  remembers what it exported last, until a sign-out.
- **What happened on the way is kept beside the plan** (`frontend/src/lib/tripRoadOperations.js`).
  A tick, a stop left out and a ride are ids at their day (`done`, `skippedStops`,
  `tourIds`); no stop moves and no line changes, so "Planned 212 km, ridden 231 km"
  stays true. Ending a trip early skips the later days, which keeps them and their
  hotels for Undo, and needs no field of its own. A copy of a day or trip and an
  exported file leave all of it out.
- **A trip may name a ride that is not the caller's, and never shows it.** Saving does
  not look the rides up: a ride deleted on another device would otherwise block every
  later save. Reading does (`GetCollection`), with one query in the caller's own
  partition, only for a trip that names rides, and leaves out what is not found there.
  The list names the ids as they were saved, because offering rides must know which
  belong to a trip already.
- **A ride is offered to its day, never put there** (`lib/tourMatching.js`, in the browser,
  which has both lines). It fits on the same date if 60 % of the shorter line lie within
  1 km of the other, or if start and end are within 10 km; whichever way round, so half a
  day and a way there and back count too. A date that is one off is said to be a guess,
  and is offered only for a day that has no ride and none that fits. The date is the one
  where the ride began: by the device's clock, and by the sun to the hour where the ride
  was too far from the device for that. A ride over midnight belongs to the day it began.
- **"Mark as ridden" uploads the planned line as a GPX file** with the date of the day, like
  any recording, so it needs no endpoint and no field of its own. Its description says
  that it is no recording; its time is noon UTC, as nobody knows another.

### Weather of a trip

- **The browser asks, not the API.** Open-Meteo allows it, takes no key, and limits by
  IP address: from the API all riders would share one allowance. No weather is stored.
- **Asked seldom** (`lib/forecastKeeper.js`): all places of a trip in one request, again
  after two hours or for new places only. A refusal, or two tries in vain, means a quarter
  of an hour without asking, unless the rider presses "Try again"; until then a forecast
  up to a day old stays, with its time, so that the one of the evening is there in the morning
  without a network. It is kept in the memory of the page and in the copy of a trip on the
  device ("Without a network").
- **Two services.** Open-Meteo has numbers for each hour but no pictures; the Deutscher
  Wetterdienst has pictures of the rain but no numbers for a place. They come from
  different models and may disagree. Once the rider has looked at the rain map of a day, its
  advice counts as wet what either of them has as wet (`lib/rainAdvice.js`), and says that
  the two do not agree where half a millimetre falls that the pictures do not have. What was
  seen counts for two hours or until another day is opened, also after the rain map is
  closed: a day must not look dry again because of that, nor stay wet the next morning
  because of the pictures of the evening.
- **Moving the rain map does not change the advice** (`ui/rainMapEntry.js`). Pictures count
  only if their section holds the whole line of the day, and coarser ones do not replace finer
  ones. Where a picture sums up three hours and Open-Meteo has rain in one of them, the
  rain counts in that hour only.
- **Symbol and sentence say the same.** An hour is wet from 0.2 mm or a chance of 50 % on, and shows
  rain even if its weather code is dry. An hour whose code is drizzle or worse is wet
  whatever its sum: in a real answer the two differed in one hour of six.
- **No departure into more danger.** Another start is offered only if storm, thunderstorms, ice,
  frost and slippery passes are no more than with the planned one.
- **Today only what is ahead counts**, for the rain and for the warnings.
- **An hour's rain is the sum of the hour before**, so 11:30 reads the entry of 12:00;
  temperature is that of the moment (`lib/weatherHours.js`).
- **Open-Meteo writes all 16 days with the offset of today**, also those behind a change
  to or from summer time. The app reads each hour by the clock of the place instead,
  otherwise all advice after the change would be an hour off.
- **What is not known is not dry.** Without a forecast for a part of the way the app does
  not say that it looks dry, and counts that part as wet when it compares departures.
- **Advice about hours ends after seven days**, counted from today. The days after
  that, up to the fifteenth, are a trend. Another start date is offered only while no
  hotel is booked, and only if the whole trip lies within the seven days; another order of
  loops and days of rest at one hotel also with a booking, as the nights stay the same.
- **The rain map names the run of the model.** Pictures of a run appear one after the
  other for hours, and without `dim_reference_time` a step that is not there yet is
  refused. A run is taken nine hours after its start (`lib/rainPictures.js`).
- **Its pictures get coarser with the days:** radar every 15 minutes for the next hour and
  three quarters, a forecast for each hour up to about two and a half days ahead, then one
  for three hours, and at last the model of the whole world, up to about a week.
- **A grey pixel means two things**: light rain in the forecast, no data in the radar.
  A transparent one means no rain in both. The app reads the pixels against the legends
  and paints them in its own four colours, the same for all pictures (`lib/rainPixels.js`);
  a colour no legend has counts as no data, never as rain. The credit names the change,
  as the licence asks.
- **One set of pictures for a section.** It is a fifth larger than the map on each side, 512
  pixels at most, and stays while the map shows a part of it at no more than four times its
  size. So playing and small moves ask for nothing: a day is 24 requests, two at a time,
  and none is made before the tap. Read, the 24 take less than 7 MB until another day is opened.
- **Closed roads** are found by comparing two routes, one at that day and time and one at any time.
  A road counts as closed when the way round is more than 5 km or 10 % longer
  (`functions/src/lib/closureAnswer.js`); smaller differences are lanes and turns, so
  a shorter way round that takes longer is missed. Both ask for the quickest way
  (`lib/closures.js`): the server gives no alternatives at a given time, and two different
  wishes would differ without a closure. The second route also has to leave a road that is
  not always open and that the rider's own route takes; without such a road there is
  nothing to compare, and the day says that it could not be checked. The app never says
  that a road is open: OpenStreetMap does not know every closure. Breaks and visits are
  not sent, so a road that is closed for some hours only is checked for a little too early.

### Without a network

A trip that runs, or starts within a week, opens on the road where there is no network.

- **A copy on the device** (`ui/offlineStore.js`, IndexedDB) of the trip, its routes with all
  their points, its forecast and closed roads. It is written whenever the open trip was read,
  saved or given a new forecast, and for the other near trips after the list was read
  (`ui/tripCopies.js`), without a forecast, as nobody has looked at them. It goes seven days
  after the last day. No map tiles are fetched ahead, which OpenStreetMap forbids: without a
  network the line of the route lies on whatever the browser still has.
- **The device belongs to one rider** (`claim`). A record of anybody else is refused in the same
  transaction, so another tab cannot write one back after a sign-out. What a
  sign-out, the deletion of the account and another rider take away is one function,
  `forgetDevice()`, and the page waits for it before it leaves for the provider.
- **A network that answers nothing is the usual case**, not one that is gone, and the browser
  calls it online. So nothing waits for an answer without a limit: the worker two seconds, the
  sign-in and the first answer of the API three, a trip or its save ten. After that the page asks
  `/api/v1/health` (`ui/connection.js`), and without an answer it goes on with the copy.
- **While it is offline the page sends nothing** (`ui/api.js`). A request without a token would
  only end the session. What needs a network says so and stays within reach of the keyboard:
  one list of them all, `ui/needsNetwork.js`, which loads with the first copy, as nothing loads later.
- **Copies are written and dropped one after the other** (`ui/tripCopies.js`), or a trip that was
  deleted elsewhere could come back from a copy that was just being written.
- **Back again** it asks every half minute, when the rider looks at the page and when the browser
  reports a network, then for a token, and sends what waits. If only a sign-in helps, it asks with a
  button and leaves the copy on the screen.
- **Unsaved changes of a trip** wait in the save queue as always, and are kept on the device as well
  as in the tab. The tab's storage is written at once, the device's a moment later but it
  outlives the tab. Each page holds a lock (Web Locks) while it has some: only the changes of a page
  that is gone are taken over by the next one, so no change is sent by two tabs. They are merged with
  what another device saved by the same rules as ever.
- **Only a device with a copy goes offline.** Everywhere else a failed request is reported as before.
- **A GPX file from another app** (`share_target`) reaches the worker as a form, which any website
  can send: it takes one file of at most 10 MB from exactly that form, and all it does is fill
  the upload dialog.

### Picture to share

- **Made in the browser** (`ui/sharePicture.js` on a canvas, `lib/shareLayout.js`
  for the places on it). Nothing about it reaches our API. The lines follow
  OpenStreetMap's roads where planned, and the tiles of the ground come from there
  too, so the credit is always drawn.
- **The ground behind the lines is the map itself** (#842): tiles of
  `tile.openstreetmap.org` (`lib/shareTiles.js` chooses them, `ui/shareTiles.js`
  loads them with `crossOrigin`, or the canvas would be tainted), kept inside the
  map's rectangle and as dark as the map's own tiles in the dark theme.
  `lib/darkTiles.js` calculates that pixel by pixel, as Safari has no canvas filter;
  a test holds it to the CSS filter. Under the tiles, and where they cannot be read,
  lies a graticule of parallels and meridians in the lines' own projection
  (`lib/shareGraticule.js`). One tile that cannot be read, or takes more than ten
  seconds, leaves all of them out, and the picture says so (`share.mapFailed`).
- **Nothing of the rider's other tours is on it**, and the grid has no gaps around
  their homes: who shares one ride shows that one only.
- **Hide map** leaves the tiles out and keeps the grid. With **Hide home** the map still
  shows where the cut ends of the lines lie, and so roughly where the circle is: **Hide
  map** or a larger circle tells less.
- **The homes of all the rider's tours are hidden** (`lib/shareLines.js`), not only
  those of the tours on the picture: a ride may pass the home another one starts
  from. While the points of any tour are missing there is no picture with
  **Hide home** on.
- **Of a trip only its start is a home** (`lib/tripPicture.js`): the days end at hotels,
  and circles around those would tear every line apart. The homes of the tours are hidden
  on it as well. It says that it is planned, and has dates only once the trip is over, as
  they would tell when nobody is at home.
- **Only the visible length is told.** The full length, climb or riding time beside
  a line with a gap would tell how much is missing, and so how far away home is.
- **The circle is moved off the home** by a random number kept in the browser
  (`ui/shareShift.js`). It stays the same there, because circles that differ from
  picture to picture would together point at the home. **What is left:** another
  browser, or cleared browser data, draws another number.
- **The photo is fetched anew** (`cache: 'no-store'`). The copy the page already
  shows was loaded without CORS and is cached as `immutable`, so the browser would
  refuse to let the canvas use it.
- **Numbers on the lines all or none** (`lib/shareDiscs.js`): some without the others
  would look like rides that are missing.

### Today

- **The first stop that is neither ticked nor skipped is next** (`lib/todayView.js`), whatever the
  phone knows: no position is needed for it, and none is asked for. Until 04:00 it is still the day before.
- **Skipping changes neither the planned day nor its line.** A way the day's route does not have,
  as after "Straight to the hotel", is asked of `POST /api/v1/routes/plan` (`ui/todayWay.js`), which
  stores nothing, and is kept for the visit only. Until that answers, and without a network, it is the
  straight line × 1.35 at 55 km/h, and the page says that it is estimated.
- **Arrivals count from the planned departure** until the first tick or until the planned arrival at the next
  stop has passed, and from now on after that. The rain and the warnings count from the same times, and all of
  them are drawn again each minute while the page lies open.
- **On a phone the map of an open trip takes 34 % of the height** (`css/trip-map.css`), so that "Navigate" is there
  without scrolling. Today, the plan and the look back share it: with a height each, the switch between them
  jumped away from the finger. The rain map takes the usual height.
- **It opens by itself once per opened trip**, and not if the address names a day. It selects its day, so that the map
  shows it and its closed roads are looked up; whoever selects something else on the map gets the plan.
- **The position is asked for only after a tap** (`ui/position.js`), shown on the page, and forgotten when Today is
  left. It goes nowhere: not to our API, and into a message only if the rider shares it.
- **Navigation apps get links, made of numbers only** (`lib/navigationLinks.js`), so no key and no script of
  theirs is needed. Google Maps takes three stops on the way in a phone's browser, so its link has the next
  four places and Today says so; Apple Maps documents no limit. Its addresses open the app from iOS 18.4 on. Both are
  told to avoid motorways on a day without any, and choose their own roads all the same: ours are in the GPX file.
- **The numbers for an emergency and the chosen app are in `localStorage`** (`bb-emergency-numbers`,
  `bb-navigation-app`): they must be there without a network, and are nobody else's business.

### Looking back

- **One model for a trip, a collection and a year** (`frontend/src/lib/lookBack.js`). Story, records,
  heights, replay, video, slide show and the files to take along read the same parts, so none of them
  decides anew what counts. A part is `ridden`, `planned` or `rest`: where a day has rides, their line and
  figures stand for it; without one its plan is shown as planned and counts in no sum, record or replay.
- **A figure nobody knows is missing, not zero**, and an average is given only where every ride says how
  long it moved.
- **Nothing is stored for it.** The rider's text of a day is the note of the plan. How long this rider
  needs is worked out from the ridden days (`lib/riderPace.js`), and what follows from it goes into
  `breakMinutes`, a setting each day has, so a trip needs no field of its own for it.
- **No second page.** A collection has its cover, sums and highlights already, so a look back adds blocks
  to the panel that is open (`ui/lookBack.js`, slots `data-look-back` in `index.html`). The blocks are on
  the page once and move, so an id stays unique and an open panel needs no copy of them.
- **A trip that is over and has a ride opens on it, once per opening** (`ui/lookBackEntry.js`), and not if
  the address names a day or a view. A trip that is over without a ride opens on its plan. "Over" is said
  on the card of a trip only where nothing was ridden; otherwise its card says how much was.
- **The map of a look back has no pins and no menus of the plan**: nothing there can be changed by a tap.
- **Loaded with the first look**: `lookBackEntry.js` comes with the trip, all else with `import()`. Photos
  are thumbnails but for the cover, and the rides are read at most four at a time.
- **Links to photos and GPX files run out**, so all that reads them goes through `ui/rideFiles.js`: four at a
  time, and those that fail once more with new links.
- **Bends are told in degrees per km** (`lib/records.js`), from points at least 60 m apart and turns of more
  than 5°, so that the trembling of a receiver is no mountain road.
- **The heights of a look back are read from the GPX files** (`ui/rideHeights.js`), as a stored ride has
  only its lowest and highest point. That is a file per ride, so they are read once the profile is in sight,
  four at a time, thinned to the lowest and highest of 150 steps, and kept while the page is open. Above
  40 rides, as in a busy year, there is no profile (`fitsProfile`): it would cost as many files, for bands
  too narrow to tell apart. Storing a profile with each ride would need a backfill over every GPX file.
- **The pace is measured without the planned pauses** (`lib/riderPace.js`): from start to end of the rides,
  against the road and the visits alone. Measured against the plan with its pauses, an offer that was taken
  over would come back smaller each time. The middle of at least five days counts, of the open trip and the
  last three others; a day that went elsewhere, or whose recording was cut short, does not. It is asked for
  when the roads of a day to come are unfolded, as each trip and ride is a request, and is never applied by
  itself.
- **A year is worked out from the list of rides each time** (`lib/yearView.js`, `lib/riddenYears.js`): a
  stored one would have to follow every upload and deletion. It has no moving time and no highest point: the
  list does not know them, and a ride that was opened would speak for the whole year. A running year is compared with the same days
  of the year before, and a finished one in percent only up to three times as much. Its lines have no
  numbers: hundreds would cover the map, and the page has no list of rides to match them with.
- **Sums name what they leave out.** They are of what is known, so in one line beside them stand the days or
  rides without times or heights (`lackingIn` in `lib/lookBack.js`): up to three by name, more as a number.
  A sum nobody can tell has no such line.
- **A trip is suggested only when it is certain enough** (`lib/tripSuggestion.js`): each ride begins within
  15 km of the end of the one before, every night is 80 km or more from where the rider usually starts, and
  there were rides on two days in a row; one day of rest may lie in between. The first night may be nearer:
  a ride of the day before that ended where the next began, and not at home, is part of it. It is asked for once the
  rider is back or two days have passed, one at a time and once per visit. Lines are what a phone does not
  load at the start, so there they are only asked for when the dates of the last 30 days allow a trip.
- **A rule takes rides in when its collection is drawn** (`ui/ruleBox.js`), as a change like the rider's
  own, saved with the revision it was made on. The server never fills a collection: it would need every
  ride's line. A card counts what will come in, except by a region, which needs the lines.
- **"Not a trip" is kept with the account** (`notTrips` of the user, at most the last 500 rides): kept on the
  device alone it was forgotten with each sign-out, and the same trip was suggested again. The device keeps
  it too, for an answer without a network, which the next visit sends. Nothing is suggested before the
  account has been read.
- **"Hide for today" stays on the device** (`ui/offlineStore.js`): one date, which goes when the rider signs out.
- **A replay takes 45 seconds, whether it is one day or thirty** (`lib/replayTimeline.js`). A ride has time
  by the root of its kilometres, so that a short one is seen too. It stands still for 1.5 seconds at a
  photo, so at most 18 are played, the first of each ride before a second one: all of 300 would leave no
  time to ride. The slide show has them all. Bar, map and video read the same timeline. It begins with the
  part that is selected, and marks the row of the one it is at without scrolling.
- **With reduced motion nothing moves by itself**: the slider has a step for each ride, and its photos are
  in the bar. A screen reader hears each ride once, at most every four seconds, and only while it plays.
- **The video is recorded from a canvas** (`ui/videoMaking.js`), so it takes as long as it plays; the
  encoder of WebCodecs would be faster, but needs a library to write the file. MP4 with H.264 comes before
  WebM, as messengers and phones play it. A browser records only a page that is seen: behind another tab
  drawing and recording both pause.
- **The video has no map**, as on the picture to share, and no dates.
- **The app never plays the video itself**: its Content Security Policy has no `media-src`, and the canvas
  has shown it already.
- **Everything to take along is made on the device**: no endpoint, nothing stored, no library.
  One button leads to it and to the picture to share. One dialog (`ui/makeDialog.js`) makes all four files: what is in it, the home, how far it is, a way to stop, and
  what is missing. It keeps what it has read until it closes, so a second try loads only the rest.
  - **Our own ZIP writer** (`lib/zipFile.js`): photos and tracks gain little from compression, and storing
    files needs headers and a checksum only. Files are read one after the other and handed on as Blobs, so
    a tab never holds all of them. Above 300 MB the files are spread over several ZIP files, each
    complete in itself, as phones give up on larger ones; this also stays far below the 4 GB that would
    need ZIP64.
  - **The page to pass on has no script and may load nothing**: it brings its own Content-Security-Policy
    (`default-src 'none'`), every name and text is escaped, and photos are in it as data URLs of at most
    1280 pixels, so that it can still be sent. Its map is only the lines: tiles would have to be loaded.
  - **The photo book is the browser's own print of A4 pages** (`css/photo-book.css`), as the road book of a
    trip is. No photo is cropped but the cover, and a long text gives the photos a page of their own.
- **Whatever leaves the app of a look back hides the home in one way** (`lib/lookBackForOthers.js`), on unless
  the rider turns it off: video, page and photo book by the circles and with the distances of the picture to
  share. Where a line is cut, climb and time go and only its visible length is told, as they would say how far
  away the home is. The place a trip starts at is called "Start" in every name, without its town: it may be a
  street, and which part of an address is one nobody can tell for sure. So is each place of the trip within
  the chosen distance of it, as the way back may end at the house next door, and a planned route in a
  collection loses a name that is made of its two ends. Days still to come lose their dates. If the
  lines could not be loaded, nothing is made. The GPX files stay complete: they are the rider's own copy, and
  the dialog says so.

### Place search

- **Why Nominatim's public server.** It is free, and it is OpenStreetMap's own
  search, over the same data as the map and the routes. The OpenStreetMap
  Foundation runs it under a usage policy: at most one request a second for the
  whole application, a User-Agent that names it, cached answers, attribution,
  and no search-as-you-type. So only submitting the search sends a request, and
  the planner shows the credit.
- **Why our API calls it, not the browser**: for the same reasons as Valhalla.
  The Foundation sees neither the rider's IP address nor their account.
- **POST, not GET** (`POST /places/lookup`): Application Insights records request
  URLs, and a search text or a position does not belong there. For the same
  reason a failure is logged without its cause, which can quote either.
- **Off unless configured.** Without `GEOCODING_URL` there is no place search,
  so no local stack or test calls the public server by accident, unlike
  `ROUTING_URL`. Both settings sit in `infrastructure/functions.tf`, where a
  fork that deploys must put its own name. A URL without `GEOCODING_USER_AGENT` is off too: a request is
  never sent under a library's default name. A wrong value logs an error and
  switches only the search off, where a wrong `ROUTING_URL` stops the API: the
  setting may have to change in a hurry (infrastructure.md, "Switch off place
  search").
- **Pace** (`lib/nominatim.js`): one request a second per instance, searches,
  town halls and names of tapped stops together; one that would wait more than
  five seconds is refused. The last 500 answers are kept in the instance's memory, without a
  rider id, and answer a repeat without a request. As with Valhalla, several
  instances together can exceed the pace; at this scale one is the rule.
- **Per rider**: two lookups at a time, since the pace is shared and one rider
  could otherwise keep the queue full for all, and 60 in a burst, then one every
  30 seconds. The planner itself never has more than a search and one stop's
  name on the way, unless the rider changes a search that is still running.
- **One entry per place** (`lib/nominatimPlaces.js`). Nominatim often returns a
  town twice, as an area and as its settlement: a point, or a boundary linked to
  one (`extratags.linked_place`). The settlement's position wins, because an
  area's centre can lie in the woods. If the best hit is a town with no such
  position (Rüdesheim am Rhein), a second request asks for its town hall and
  takes that position if it lies in the area; without one, the centre stays.
  Nominatim implements that query's `[amenity=townhall]`, but documents only
  keywords such as `[pub]`. Places that only share a name all stay, told apart by
  their county.
- **Recognising the place.** Nominatim names a place in the rider's language, so
  who searches for "koenigsbourg" in German finds the "Hohkönigsburg". The detail
  therefore starts with the local name (`namedetails.name`) where the result does
  not already say it; one without any Latin letter is left out, as all seven
  languages use Latin letters. `kind` names what riders aim for and a name often
  does not say: castle, mountain, mountain pass, viewpoint. It is a fixed key that the
  frontend translates, never OpenStreetMap's text. Both only help to choose: a
  stop keeps the name alone, and a tapped position is named without them.
- **Hits left out of a search**: church districts
  (`boundary=religious_administration`), which nobody rides to, and those that
  would read exactly like a better one in name, detail and kind, such as further
  stretches of a road. So of two villages with one name in one county only the
  first is offered; the other can be tapped on the map. Later hits move up.
- **Hotels nearby** (`lib/nominatimStays.js`) are one search for `[tourism=hotel]`,
  bounded to about 10 km around the position, never one per house or per page. The answer
  is sorted by distance here, because Nominatim does not, and cut to twelve; it gives at most
  40, so in the middle of a large town a nearer one can be missing. Guest houses
  carry another tag and would need a second request, so they are found only by name. Phone,
  website and check-in hours are OpenStreetMap's `phone`, `website`, `check_in` and
  `check_out`; what a trip could not store, such as an `http:` link or "after 3 pm", is left
  out. It is asked for by a tap only, shares pace, cache and limits with the search, and is
  off with it.
- **The detail names the street** of a place, with the number where it is known, since two
  hotels of one name in one town are told apart by nothing else.
- **In an outage**, or switched off, the API answers
  `503 errors.placesUnavailable`, and tapping the map still works. A stop whose
  name was not found shows its coordinates.

### Places on the way

- **Why Overpass, and why this server.** Overpass answers one precise question about
  OpenStreetMap, such as "petrol stations around here". The best-known public server
  (`overpass-api.de`) is for the OpenStreetMap community and discourages apps.
  `ovp.dresel.systems` allows them, covers Europe with the data of the day before, and
  is run by one person, who warns against building anything on it that an outage would
  harm. So the app must be whole without it: it is one setting (`OVERPASS_URL`), off
  unless configured, and nothing but these places depends on it. Hotels stay with
  Nominatim, also those that are looked for on the way.
- **Fixed questions** (`lib/overpassPlaces.js`). Seven kinds with their tags and
  radius are in the code; the request names one of them and a position. A free query would
  let a rider run anything there in our name. A sight is an attraction, castle, monastery,
  monument or ruin with a name: without one it is mostly a wall or a board, and
  `historic=memorial` is left out, as it is on every village square.
- **A place to sleep ends the day** (`sleepOnTheWay` in `ui/stayMoves.js`). A stop at a
  hotel leaves the day's destination where it was, so hotels and camp sites have **Sleep
  here** first. Behind the last stop the night moves there. With stops still ahead, or on
  the way home, the day is split, as on its line on the map: nothing is taken out, and the
  notice says which day has the rest.
- **Pace** (`lib/overpass.js`): one request at a time for all riders of an instance, and
  the fourth who would wait is told that it is not available. After "too many
  requests" the server is left alone for a minute to an hour, as it asks. The last 300
  answers are kept for three days in memory, by a position rounded to two decimals:
  that is precise enough for a circle of 10 km, says less of where the rider will be,
  and lets riders on one road share an answer.
- **"Not available" is never "nothing there".** Overpass answers 200 with a remark
  when it ran out of time. That is an outage here, `503 errors.placesUnavailable`.
- **No claim beyond the map.** Hours are shown as OpenStreetMap has them, never as "open
  now"; there are no prices, and the source stands beside the list.
- **On a tap only**, one section of the map at a time. Nothing is loaded ahead, and a hint
  names where the tank runs low without having looked for a station.
- **The range is counted, not guessed** (`frontend/src/lib/fuelRange.js`). 85 % of what
  the rider said, over nights and rest days, until a stop marked as filled up. Where the
  route of a day is not known, nothing is said until the next full tank. A petrol
  station added in the dialog counts as one, or the hint would stay after its own
  button had settled it. The way on a ferry counts too, which is
  on the safe side, and the opened day says so. Where to look is a distance along the day, not a position: on a
  road ridden there and back a position would stand for two.
- **Written by strangers** (`frontend/src/lib/nearbyPlaces.js`). Names and hours are
  shown as text, without control characters and those that turn the direction of
  writing. A website is a link only over `https` and without a user name in it, and shows
  the host it leads to; a phone number only where it is nothing else.

### What helps to plan a trip

- **The list, costs and papers are fields of the trip** (version 6;
  `lib/tripHelperSchema.js`), not documents of their own: they are read, saved,
  copied, exported and deleted with it, and share its limit of 100,000 characters. A
  stored trip has none of them, which means the same as empty, so there is no backfill.
  An app from before does not send them, and its save leaves the stored ones alone; an
  empty one ends them. None is indexed.
- **A copy starts anew.** It keeps the list without its ticks and what is planned to
  cost; what was paid, and the papers, belong to the trip that was booked. A trip file for
  somebody else has the list only with the notes, the costs only with the prices, and
  never the papers.
- **Papers are links, never files.** A ticket holds names, dates of birth and booking
  codes. Storing them would make BikeBuddy a store of documents, with a duty to guard them
  that a site with one maintainer cannot promise. The dialog says so in one line.
- **Costs stay in their currency.** A rate would be wrong on the day it matters and
  another service to ask, so each currency has its own sum. There is no "who owes whom".
  Sums are added in whole cents, and a share is rounded down, with the rest said.
- **A hotel's price is the one of the stay**, in one place: the costs show and change
  the field of the hotel. Only what was paid is a line of the costs, and it stays when the
  hotel goes. The price is for all nights, as its label says, and is never multiplied.
- **A line is changed in its place** (`ui/lineDialog.js`): list, costs and papers have one
  form each, which moves into the line. Nothing opens over a dialog, and drawing the
  lines again after a save keeps what is being typed.
- **The road book has a page per day**, in A4 portrait, with heights in millimetres. The way is
  a line drawn from the stored route (`daySketch`), not a map: a printed map would need
  tiles in print size, which the tile servers do not allow in bulk.
- **Places keep the codes of their country and region** (ISO 3166, from Nominatim), which
  only holidays need. A place from before has none, and then nothing is said.
- **A loop is found from one ring** (`POST /routes/reach`, `lib/loopSuggestion.js`): how far
  one gets in 0.3 of the wished time, then at most three routes over points of that
  ring. Points on a plain circle were tried first: in the mountains they gave rides of up
  to four times the wished length, or the same road there and back.
- **A first draft is one route, cut by riding time** (`lib/firstDraft.js`): a single
  question to the routing server, whatever the number of days, and one to the place search
  per night. Equal kilometres would make a day in the mountains twice as long as one on
  main roads. A cut then moves to where the road passes the town that was found, by 20 km
  and a third of a day at most, so that no day vanishes. A round trip is asked for as one,
  so that the way home takes other roads. Nothing is stored before **Create trip**, and
  then the days are read as those of any import. A town that is not found keeps its
  coordinates; nothing is asked for again by itself.
- **A loop is measured, not trusted** (`lib/loopRoads.js`). One is offered only within a fifth of
  the wished time, without a ferry and with at most half of it ridden twice; less there and back
  comes first, then less of what the rider knows. Two ways count as one road within 30 m, unless
  they are less than a kilometre apart along the line, which is a hairpin. "Ridden before" is
  within 100 m, as the outlines of rides leave out points. An outage is said as one, never as "no
  loop".
- **A loop that is taken is planned without motorways and not as curvy roads**, which is how it
  was found. The settings of the trip would lead it another way than the picture showed.
- **Roads already ridden are one line of at most 20,000 points** (`lib/riddenRoads.js`), drawn
  first and under the trip, out of the outlines the start page has loaded already. Without the list of
  tours, as offline, the app says that it could not load, never that there are none.
- **All of a page's questions to map services wait in one place**
  (`ui/mapServices.js`): one lane for places, one for the routing server, each one after
  the other. What the rider no longer wants is taken out before it is sent. A search the
  rider types goes at once, so that a new one waits for no older one, and so does a day's
  route that is stored already, which needs no calculation.
- **One screen each, loaded when it is opened.** Every helper is a module of its own behind
  `import()`, reached from the menu of the trip, the day, the stop or the line, or from a
  hint. The first screen of a trip is no fuller than before.

### Holidays

`frontend/src/lib/holidayTable.js` is a fixed table of public holidays, by country and, where
they differ, by region. A service would be asked for something that changes once a year, and the
open ones know regions only for some countries. A day whose place has no code, or a country or
year the table does not have, says nothing: no line is better than a wrong one. A day that crosses
a border says one line for each country, the one where the most is closed: a rider who leaves one
holiday behind and meets another needs both.

**Every November**, look it over:

1. Compare each country with its official source: for Spain the yearly resolution in the
   state gazette (BOE), for the United Kingdom the file on GOV.UK, for the others the law,
   which changes seldom.
2. Add the days of the year after next, and for countries whose regions are published a year
   at a time move `regionsUntil`.
3. Only then move `reviewed` and `until`. After `until` the app says nothing about any day.

It is a date in the maintainer's calendar and not a test: one that fails because a year is over
would block a fix that has nothing to do with it.

## Privacy notice (#542)

`frontend/src/privacy.html` is the Art. 13 GDPR notice. It covers:

- the controller
- the data processed, including the GPS position and the time read from a photo's
  EXIF data, what is measured on the stored copy, the stops, the searched places
  and the saved plans of the route planner, and the rider's place among the
  limited ones
- the purposes and their legal bases
- the person who runs BikeBuddy: what the admin page shows them of each rider, and
  that they can also reach the database
- the other recipients: Microsoft for Azure and Entra, the OpenStreetMap Foundation's
  map tiles, which show it the areas a rider looks at, FOSSGIS e.V. for the
  planner's routes, which receives the stops but not whose they are, the
  OpenStreetMap Foundation again for the place search, which receives the search
  texts, the rough map area and the positions of stops, also without whose they
  are, Open-Meteo for the forecast and the Deutscher Wetterdienst for the rain map,
  which the rider's own browser asks and which therefore see its IP address, Google Maps
  or Apple Maps, which receive the next places once a rider taps Navigate, and GitHub,
  for Pages and for the daily deletion job, which reads the
  account ID
- retention, including the sign-in account of somebody who found no place, Entra's
  30-day recycle bin, the 7-day database backups and the 14 to 28 days of deleted
  files (the notice says up to 30, as the rule removing them runs a day or two
  late), the 90 days of the technical logs, which can hold the account ID, and the two
  days or so a deletion stays queued. The 90 days are
  [Azure's default for the Application Insights tables](https://learn.microsoft.com/azure/azure-monitor/logs/data-retention-configure#log-tables-with-90-day-default-retention);
  the 30 days in `infrastructure/monitoring.tf` apply to the workspace's other
  tables
- what the browser stores, among it what stays on the device for a trip on the road, and
  that the rider's position is neither stored nor sent
- the rider's rights

It is a page of its own, so it opens without signing in and the Entra sign-up
page can link it. It uses the app's i18n, so every sentence is in all seven
locales. The help, the sign-in screen and the profile link it. The controller's name and email address
are not translated: they sit in the page itself and match nobuddy.org's About
page, which also gives the postal address. That page is also BikeBuddy's legal notice, as
both sites have the same owner: help, sign-in prompt and profile link it. A change
to what the app collects, whom it sends data to, or how long it keeps it updates the
notice in the same change.

## Account deletion (GDPR), out-of-band

`DELETE /api/v1/account` purges all app data immediately (tours, plans, blobs, user doc)
and **queues** the user's Entra directory object id, with the app user id (the
token's `sub`) it belongs to, in a `deletions` container. A **scheduled GitHub
Action** (`process-deletions.yml`) then purges that app user's data again and
deletes the user from the External ID tenant via Graph.

Until the job runs, the identity still signs in, and an access token already
issued counts for up to about an hour and a half after the identity is gone,
since the API checks it without asking Entra. So that nothing can be created
that no process would ever delete (#538), `GetMe`, `UpdateProfile`,
`UploadTour`, `CreatePlan`, `PlanRoute` and `LookUpPlaces` answer **410** (`errors.accountDeleted`) to a
caller whose object id is queued, and the frontend signs that session out. The job's second purge
(`lib/accountPurge.js`, the same code the API runs) catches what the API's first
one missed: a partial failure, or a write from another device in between.

The entry therefore stays queued after the identity is deleted, and only a
later run that finds it gone (Graph answers 404) purges once more and removes
it, normally a day later. Two real runs within that hour and a half, the second
started by hand, would remove it too early.

Why out-of-band: deleting a directory user needs a tenant-wide
`User.ReadWrite.All` Graph credential. Keeping that **only in CI** (never in the
internet-facing Functions app) means a compromise of the web app cannot call
Graph itself. It can still write the queue, since the app holds the Cosmos key.
So the job deletes only entries that look as the API leaves them (below), and
it cannot prove more: a signature the app could not make would be the next step
(#570 chose validation only). GDPR allows the identity removal to complete shortly after (the
app data — the bulk of personal data — is already gone).

Deleted data stays in the backups for a bounded time and then expires on its
own: Cosmos continuous backup can restore it for 7 days, and blob soft delete
and previous versions, one after the other, keep it for 14 to 28 (#541). That window is what makes an
accidental or malicious delete recoverable; nothing outlives it.

What the job accepts (`functions/scripts/lib/deletionJob.js`, unit-tested with
fakes; a change to it is security-relevant):

- Only queued ids shaped like a GUID reach Graph, URL-encoded. Anything else
  (`../groups/…`, `a/b`) stays queued and fails the run for a human to look at.
- An entry must name the app user it was queued for (`userId`, a token subject:
  never empty, never with a `/`, which would widen the blob prefix), and that
  user's document must already be gone, as `DeleteAccount` leaves it (#570).
  Anything else is rejected before any purge or Graph call: it stays queued
  and fails the run. The API deletes the user document whatever else fails, so
  that the job can finish what is left. What stays rejected is an entry from before
  #538, which has no `userId`, and one where just the delete of the user document
  failed. Either needs a human: after checking the account, delete the identity in
  the Entra admin center and remove the entry; for the second, delete the user
  document instead, and the next run finishes. The user cannot repeat the request: the
  app refuses an account that is queued.
- The `userId` is purged before the Graph call; the identity is deleted and
  the entry removed only when the purge succeeded.
- A Graph 404 removes the queue entry; a 204 keeps it for the next run, which
  gets the 404, so a re-run is idempotent. A 5xx, 429 or network error keeps it
  too and fails this run. One failing id never stops the others.
- Logs carry counts and a hash per id (`id#` and 8 hex digits of its SHA-256),
  never an object id, a part of one or an app user id, not even inside an error
  message (#570). Entra keeps a deleted user in its recycle bin for 30 days;
  the privacy notice says so.
- `--dry-run` lists what a real run would do without Graph credentials, so it
  cannot tell an identity still to delete from one already gone; manual
  runs of `process-deletions.yml` default to it (input `dry_run`), the daily
  cron runs for real, and runs never overlap.

By hand, `./buddy.sh maintenance delete-users --dry-run` shows the queue; it
reads the production Cosmos key and Storage connection string through `az`, so
it is for an operator with a reason, never a routine local command.

## Backfills

A document-shape change ships a backfill with a dry run (CLAUDE.md, "Data and
authorization changes"). The existing ones, `functions/scripts/backfillTourStats.js`
(elevation and moving-time stats) and `backfillImageThumbnails.js` (thumbnail
blobs; the blob name is derived from the image's, so no document changes), are
**dry by default**: they read in pages, report what they would change and what
would fail, and write only with `--apply`. They are idempotent, fail the exit
code on any failed item, and need `COSMOS_CONNECTION_STRING`, `COSMOS_DATABASE`
and `BLOB_CONNECTION_STRING`. The stats backfill recomputes every tour's
distance and stats from its GPX (`functions/src/lib/tourStats.js`, the mapping
`UploadTour` stores) and sets only the fields that differ: it fills a tour from
before the stats, and corrects the distance, moving time and average speed of a
tour from before #552, which counted the gap between two segments as riding. A
tour that already matches its GPX is not written.

New documents carry `schemaVersion` (#577,
`functions/src/lib/schemaVersion.js`); one without it predates versioning.
`backfillSchemaVersion.js` marks a tour as version 1 once it has its stats (adding the `images` array a tour from
before photos lacks) and counts the tours still waiting for the stats backfill.
Once its dry run reports nothing left to mark or wait for, the shims for old
shapes can go: the `images`-less branch in `UploadImage` and the `?? null`
stats in `toTourResponse`.

Runbook, from a machine with `az login` to the subscription:

1. Note the time: Cosmos keeps 7 days of point-in-time restore
   ([infrastructure.md](../how-to/infrastructure.md)).
2. `./buddy.sh maintenance backfill tour-stats`, read the dry run, then again
   with `--apply`.
3. The same for `thumbnails`, then `schema-version`, then `tracks`.
   `tracks` (`backfillTracks.js`) first writes each tour's track item, rebuilt
   from its GPX file with segment breaks (#552), or from its inline points as
   one line when the file is missing or unreadable. Only then does it remove
   the points from the tour, set `pointCount` and take a version-1 tour to 2.
   A failure between the two writes leaves the points in both places, and a
   rerun finishes it.
   Then `stored-bytes` (`backfillStoredBytes.js`), which takes a version-2 tour
   to 3: it reads the size of its GPX blob and of each photo's two blobs and
   records them (`gpxBytes`, and `bytes` on each image entry), which the
   upload quota sums (#549). It sets the whole `images` array under the ETag
   it read, so a photo added meanwhile fails that tour and a rerun takes it.
   Until it has run, older sizes count as nothing: the quota under-counts,
   never refuses wrongly.
   Last `image-facts` (`backfillImageFacts.js`), which takes a version-3 tour
   to 4: it downloads each photo's full size, measures `width`, `height`,
   `sharpness` and `look` as an upload does, and sets the `images` array under
   the ETag it read. The dry run downloads and measures too, so it shows what
   would fail. `takenAt` cannot be added: the original is gone. A photo whose
   blob is missing keeps its facts unknown, as every photo does until this has
   run; no reader needs them.
4. Put the dry-run and apply summaries in the PR or issue that needed the
   backfill: that is the record that it ran.

## OpenTofu, reproducibly

Infrastructure is OpenTofu with remote azurerm state, so local runs and CI share
one source of truth. Globally-unique names carry a random suffix so the config
applies cleanly in any subscription; what a fork changes is in
[Host your own copy](../how-to/host-your-own.md). The state-backend storage account is the one
bootstrap prerequisite (it can't create itself).

The Cosmos account is not zone-redundant: at this scale the cost target wins,
and zone-redundant accounts are capacity-constrained in West Europe. Backup,
not redundancy, is the answer to losing data (#541): Cosmos runs continuous
backup at the free 7-day tier (point-in-time restore into a new account), and
the storage account keeps deleted blobs and containers for 14 days, with
versioning so an overwrite is recoverable too; a lifecycle rule expires
previous versions 14 days after their upload, which starts their soft delete, so a
deleted file is kept, and billed, for 14 to 28 days. Neither protects against losing the
region, which LRS and a single-region Cosmos account accept for the cost
target. The restore steps are in the
[infrastructure guide](../how-to/infrastructure.md#restore-user-data).

## Encryption at rest

All stored data is encrypted at rest with **Microsoft-managed keys** (AES-256),
on by default and verified:

- **Blob Storage** — `keySource = Microsoft.Storage`, blob + file services encrypted.
- **Cosmos DB** — platform encryption is always on (no `keyVaultKeyUri`/CMK).

We deliberately stay on **platform-managed keys**. Customer-managed keys (CMK)
would add an Azure Key Vault (cost + operational overhead) and push past the
< €5/month target without a real threat-model benefit here. Note that
`infrastructure_encryption_enabled` (a second encryption layer) is fixed at
account creation, so it isn't retrofitted to the existing storage account; it
could be enabled on a fresh deployment if ever required.

## No CI output on pull requests

The gate writes nothing into a pull request: no bot comments, no issues, no
check runs of reporting actions (`comment: false` for Codecov, `check_run:
false` for the JUnit reporter, `allow_issue_writing: false` for ZAP). The
exceptions are statuses GitHub or Codecov attach to the commit, not text:
code scanning's per-tool checks for the SARIF uploads, and Codecov's patch and
project statuses. Beyond those, each job's pass/fail is the signal; tables and
numbers go to the run's job summary, reports to artifacts, and SARIF findings
to code scanning ([Where to find CI results](../how-to/developer-guide.md#where-to-find-ci-results)).

Why: comments pile up with every push and go stale, a second check run per tool
doubles the list a reviewer scans, and a reporting action that can write to the
PR needs `pull-requests: write`, a permission an untrusted PR's workflow should
not hold. The summary is one click away and always matches the commit it ran
on.

The same rule keeps every check runnable locally: a job's command is a
`buddy.sh` or `npm` script a contributor runs as is, and the summary step only
formats its output ([Run the checks CI runs, locally](../how-to/developer-guide.md#run-the-checks-ci-runs-locally)).

## Dependency updates and npm audit

Dependabot opens monthly, grouped PRs for npm (`functions/`, `frontend/`,
`e2e/`), GitHub Actions, pre-commit hooks and the OpenTofu providers, each with
a 7-day cooldown; security updates follow neither the schedule nor the
cooldown. Only **patch and minor updates of direct devDependencies** merge
themselves (`dependabot-auto-merge.yml`): a devDependency reaches the CI
runner, a runtime dependency (`sharp`, `jsonwebtoken`, `jwks-rsa`, `@azure/*`)
reaches production, and an action reaches the deploy credentials. The vendored
`@azure/msal-browser` and `leaflet` are devDependencies by manifest but ship to
the browser, so they have a group of their own and never merge themselves.
Groups are split by dependency type, because a mixed group reports as
`direct:production` and would never qualify; a grouped PR reports its highest
update type, so a major stays outside the groups that merge themselves. Every
lockfile entry must resolve from the npm registry over
https with an integrity hash (lockfile-lint, pre-commit).

Two majors are held in `.github/dependabot.yml`, because the tooling cannot run
on them yet. Under vitest 5, Stryker's vitest runner reports a 0 % mutation
score. TypeScript 7 drops the JavaScript API that typescript-eslint, SonarJS and
Stryker call. `vitest` and `@vitest/*` form one group: each requires the
other's exact version, and separate PRs could never pass. The hold is lifted in
one reviewed PR once Stryker and typescript-eslint support them.

`npm audit` findings are handled with the smallest change that removes them:

1. An in-range lockfile update (`npm update <pkg>` or a plain `npm audit fix`)
   when the parent's semver range already allows the fixed version.
2. Otherwise a targeted `overrides` entry with a floor at the fixed version,
   and a line in the PR saying which parent pins the vulnerable one.
3. When no fix exists, the risk is written down here: package, advisory, why it
   is not reachable (e.g. dev tooling only), and when to look again.

Never `npm audit fix --force` (it jumps majors) and never a from-scratch
lockfile regeneration (it moves every transitive dependency at once).

What Dependabot does not see is pinned by hand, so every run uses the same
build until someone bumps it on purpose (#566):

- **OpenTofu providers**: `infrastructure/.terraform.lock.hcl` is committed,
  with hashes for linux and macOS on amd64 and arm64. To bump:
  `tofu init -upgrade -backend=false`, then
  `tofu providers lock -platform=linux_amd64 -platform=linux_arm64 -platform=darwin_amd64 -platform=darwin_arm64`.
- **Emulator images**: the Cosmos emulator and Azurite run by digest (a
  multi-arch index) in `scripts/development/start-{cosmos,azurite}.sh` and
  `setup.sh`. To bump: pull the tag, then copy the digest that
  `docker image inspect --format '{{json .RepoDigests}}'` prints.
- **Scanners**: OpenGrep, TFLint and Trivy download a pinned release and check
  its sha256 before running (`scripts/quality/opengrep.sh`, `iac.sh`).
- **Function package**: `functions/.funcignore` keeps tests, scripts and tool
  configs out of what `func azure functionapp publish` uploads.

Current overrides: `functions/` and `frontend/` pin `qs` to `^6.17.1`,
because Stryker's `typed-rest-client` pins a vulnerable `qs` exactly
(GHSA-x5fp-wj9c-mxmx, GHSA-4mjr-xmp4-gh2g, GHSA-6pq8-jhm2-2vcw). They also
lift Stryker's `minimatch` `~10.2.4` to `^11.0.13` (GHSA-g3hv-75wg-m249,
GHSA-c859-jr93-m5j4; no 10.x is patched). The key is
`"@stryker-mutator/core": { "minimatch@~10.2.4": ... }`, because a scoped
override reaches the whole subtree, and npm 10's `npm ci` rejects a lockfile
where it moved another range. Major 11 removes `makeRe()`, `Minimatch#regexp`
and the `AST` class; Stryker calls only `minimatch()`, `hasMagic()` and
`match()`, which behave the same, and its dry run passes on 11.
`@lhci/cli` 0.17 in `e2e/` runs `chrome-launcher` 1.2.3, which dropped `rimraf`
3 and with it `glob` 7 (GHSA-c6wh-w8c3-cv3g); its `get-uri` 8.0.2 requires the
fixed `basic-ftp` 6 (GHSA-c475-qrg2-pj4r) itself, so `e2e/` needs no override.
`tmp`, `uuid` and `extract-zip` (GHSA-jmr9-qjv8-65gv) left the tree with
earlier `@lhci/cli` releases.

Accepted risk: none, checked December 2026.

Pinned tools outside a lockfile: Azure Functions Core Tools is installed as
`azure-functions-core-tools@4.13.0` in CI and deploy, because 4.14.0 ships an
`npm-shrinkwrap.json` that resolves a dependency from Microsoft's internal
package feed (401 outside their network). Bump it once a fixed release exists.

## SAST rule packs

OpenGrep runs `--config auto`, `--config p/security-audit` and BikeBuddy's own
`scripts/quality/opengrep-rules.yml` together. `auto` selects the community
rules for every language in the tree (JavaScript, TypeScript, HCL, Bash, HTML,
JSON). Its taint rules catch `eval(req.body)` in Express, but they do not know
an Azure Functions request: a probe PR that added `eval(await request.text())`
to a handler passed the job with no error-severity finding (#595). ESLint's
`sonarjs/code-eval` stops that line first, but the SAST gate must hold on its
own, so the repo's rule `bikebuddy.no-runtime-code` fails on any `eval`,
`Function` or `node:vm` call at error severity; nothing here needs one. The
rule leaves out `e2e/`, whose harness reads the developer's own `config.js` in
a `vm` sandbox: an inline `nosemgrep` there passed the job, but code scanning
still opened an error alert on the PR for the suppressed result. `p/security-audit` is the narrower audit pack the pre-commit hook
ran before; keeping it means the switch cannot lose a rule that was already
enforced. Only
error severity fails the job: the warning-level packs (i18n key formats, Azure
hardening advice) are reported for triage, and the IaC ones are owned by the
IaC scanner. Two findings were fixed on adoption (the language menu built
markup with `innerHTML`; it now uses `textContent`). `applyI18n`'s
`data-i18n-html` sink no longer parses HTML at all: `lib/markup.js` splits a
translation into text, `<strong>` and `<code>` runs and the UI builds those
elements, so no finding needs a suppression.

## IaC scan exceptions

TFLint and Trivy lint what defines production: `infrastructure/`. Every
accepted finding is listed in `.trivyignore.yaml` or `.tflint.hcl` with its
reason, so the list of trade-offs stays short; the only inline suppressions
are the two per-resource `prevent_destroy` exceptions below, reason on the same
line:

| Finding                                                           | Why it is accepted                                                                                           | Lifted by |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------- |
| AZU-0012 storage network default allow                            | browsers load photos by SAS URL, and Flex Consumption without paid VNet integration uses the public endpoint | #556      |
| AZU-0057 storage logging                                          | billed per GB, read by nobody today; recovery relies on soft delete and versioning, not logs                 | —         |
| AZU-0058 no geo-redundant replication                             | LRS keeps the cost target; soft delete and versioning cover deletes and overwrites, not region loss          | —         |
| AZU-0060 no customer-managed key                                  | see "Encryption at rest": Key Vault is above the cost target                                                 | —         |
| AZU-0061 no infrastructure encryption                             | fixed at account creation, not retrofitted                                                                   | —         |
| TFLint `…_missing_prevent_destroy` on the `deployments` container | holds only the Functions package, which every deploy re-uploads                                              | —         |

The tools are installed from GitHub releases by version and SHA-256 (in
`scripts/quality/iac.sh`), not through third-party install actions: Trivy's
distribution channels were compromised once, and a hash pin is what a
repointed tag cannot move.

## Mutation scope

Mutation testing runs on an explicit list of modules (`mutation-targets.mjs`),
not on a glob: the pure logic whose behaviour unit tests can pin down, the
Function handlers (called directly with fake requests) and `frontend/src/lib/`.
Off the list: the Cosmos/Blob adapters, which the integration suite exercises
against the emulators (the multipart parser is on it, unit-tested with a real
busboy stream); the system clock and id
source `functions/src/lib/system.js` (nothing to mutate but the platform calls);
the load-test instrumentation `lib/profiling.js` and its switch `LoadProfiling/`
(never enabled in production; the load run's report checks them); the thin
entry files of `functions/scripts/` (wiring only; their logic is in
`scripts/lib/`, which is on the list); and the DOM layer `frontend/src/ui/`,
which Playwright exercises. Mutating those would measure the mocks. The same list sets the 100 % per-file coverage floor, so a module
cannot be mutation-tested without being fully covered, or the reverse.

`ignoreStatic` (functions) skips mutants that only run at module load
(`app.http()` registration, top-level schema constants): handlers are
imported once per test file, so those mutants cannot be killed without
reloading the module per mutant. A test that first requires a module inside
its body (to spy on its load, like `functionsApp.test.js`) makes that
module's imports look covered by that one test instead, so Stryker runs only it
against their load-time mutants; such a test file requires those imports at
its top first. In the frontend such mutants do count, and each runs every test, so
a test calls the code inside its body, not while its file is read. Left out of the
mutation run (`vitest.mutation.config.js`), with the unit job running them: tests that
measure time (`*.performance.test.js`), those that read files the sandbox lacks or
Stryker has rewritten, and `tripProperties.test.js` and
`weatherProperties.test.js`, whose random trips would kill a mutant by chance and take
a third of the time. Other random tests try 40 inputs there, and 200 in the unit job.
The tests of the mutated module go first, as a mutant is done with its first failing one. Break thresholds start one point below the measured score and
only move up; known equivalent mutants are listed here when one blocks a
raise. None survive: both packages measured 100 % (#602), after these
equivalent mutants were designed out rather than tested around:

- `parseGpx.js`'s `toArray` filters the wrapped value instead of returning an
  empty-array literal for a missing element.
- `parseMultipart.js` builds its allowed fields as `new Set(fieldNames)`,
  which is empty for no names, instead of defaulting to `[]`.
- `emulatorGuard.js` decodes the settings file with `toString()` instead of
  an encoding argument that `JSON.parse` made redundant.
- `frontend/src/lib/mapData.js` answers a body that is not a list with an
  empty map, and `tours.js` names its default sort as a literal rather than
  reading it from `SORT_OPTIONS` at import, whose empty mutant only broke the
  import, which Stryker does not count as a failed test.

## Property tests

Property tests are for functions whose input space is too large for examples
and whose invariant is easy to state: the GPX parser and simplifier take
arbitrary user files, and the open bug list is mostly edge cases examples
missed (#575, #548, #552, #554). The first run found three: fast-xml-parser's
internal error escaping `parseGpx` on malformed markup, `Math.min(...)`
overflowing the stack on a 150,000-point track (#575), and a test assumption
(`-0` does not survive being written into XML). The first two are fixed and
kept as example tests. Duration spans the earliest to the latest timestamp, so
out-of-order timestamps are a property too: the duration is never negative.

## GPX parsing: segments, names and empty files

- Distance, moving time and climb add up **within** each `<trkseg>` (and each
  `<trk>`), never across the gap between two: a train ride between two
  segments is not riding (#552). Elapsed duration still spans the earliest to
  the latest timestamp. The track stores its points as one list plus
  `segmentStarts`, the index where each segment after the first begins, and
  the map draws one line per segment, never one across the gap. Downsampling
  keeps each segment's first and last point within the 5,000-point cap; a file
  with more than 500 segments is drawn as one line, so its ends cannot outgrow
  the cap. The map budget simplifies each segment on its own, and a tour stored
  before the breaks gets them when `backfillTracks.js` rebuilds its track from
  the GPX file (falling back to its inline points, as one line, without one).
- A file without a valid track point falls back to its `<rte>` points (a
  planner's export); with none of either, the upload is refused with
  `errors.gpxNoTrack` instead of storing an empty 0 km tour (#554).
- Text stays text (`parseTagValue: false`), and a name taken from the file
  passes the same `nameSchema` as a typed one, falling back to "Untitled Tour"
  (#548). Tours stored before that may hold a numeric name; the responses read
  it as text, so no backfill is needed.
- An unreadable `<time>` no longer rejects the file: the date falls back to the
  earliest valid point time (#575). The magic-byte check skips leading
  whitespace and XML comments.
- Parsing runs on a worker thread (`lib/parseGpxOffThread.js`, #576): a 10 MB
  file takes about a second of CPU (crafted ones up to five), and on the
  request thread that stalled every other request on the instance. At most two
  parse at once, since each holds the whole XML tree, and a worker gets 512 MB
  of heap; a file that needs more is refused as an invalid GPX file. GPX keeps
  the 10 MB limit, because a long ride with heart-rate extensions needs it.
- Stored coordinates keep five decimals, about a metre, which halves the
  track's share of every map and detail payload. Tours stored before keep full
  precision; they read the same, so there is no backfill.

## Why load testing is manual and local only

The k6 flows ([load testing](../how-to/load-testing.md)) run on demand
(`./buddy.sh test load`, or the `Load test (k6)` workflow's Run button), never
on push or pull request, and only against the local stack.

- **A measurement, not a gate.** A shared runner's latency varies by more than
  most regressions a gate would catch, so a p95 threshold on every PR would
  either flap or be set so loose it never fails. What must not regress is
  asserted deterministically instead: RU per request, operations per request,
  single-partition queries and response size in the integration suite
  ("Deterministic guards" in the guide).
- **Local only.** The local stack has the same code, queries and
  document shapes as production, costs nothing, and can be profiled
  (`LOAD_PROFILING=true`); the emulator's request charges are nominal, so RU
  are compared as operation counts, not absolute cost.
- **Never production.** Cosmos DB Serverless bills every request, real users
  share the capacity, and there is no staging environment. `load/run.mjs` and
  the k6 scripts refuse any non-local API URL, and the workflow has no
  production target or credentials (#607).

## Cost

Everything targets the free/serverless tier (< €5/month), enforced by a budget
alert. See the [Cost report](../cost-report.md).
