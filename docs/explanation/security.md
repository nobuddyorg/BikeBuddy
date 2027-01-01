# Security

## Reporting a vulnerability

Do **not** open a public issue for security problems. Report privately via
GitHub [security advisories](https://github.com/nobuddyorg/BikeBuddy/security/advisories/new)
(Security → Report a vulnerability). Include what you found, how to reproduce it,
and the impact you expect. We acknowledge within a few days and keep you posted
on the fix.

## Scope

BikeBuddy stores user-uploaded GPX tracks (location data) and photos behind
Microsoft Entra External ID auth. Of particular interest: auth/token handling,
cross-user data access, file-upload handling, and SAS URL exposure.

## Posture

- Secrets live in GitHub Actions secrets, never in the repo.
- The API validates JWTs (issuer, audience, RS256, and the `access_as_user`
  scope, so an ID token for the same client is refused) and scopes Cosmos queries to
  the caller's partition. Two local-only settings change that, and both fail
  closed: `SKIP_AUTH` is refused once Entra is configured, and
  `ENTRA_OIDC_METADATA_URL` (the integration suite's local test issuer) is
  honoured only for a loopback URL outside Azure; any other value makes every
  authenticated request fail rather than fall back to Entra.
- Being signed in is not enough to use the service: `loadRider` lets in whoever
  has a user document already, and a new caller only while there is a place
  (design-decisions.md, "Limits for riders"). Whoever is refused gets 403, has
  nothing stored about them, and can still ask for the deletion of their sign-in
  account.
- One role exists, `admin`. It is a field the operator sets by hand on their own
  user document in the database ([configuration.md](../reference/configuration.md#the-admin)):
  no request sets, changes or reads it out, and no claim of a token counts.
  `loadAdmin` reads that document again for every request to an admin route, so
  the role ends with the next request after it is removed. The app is told
  `isAdmin` only to show the admin's page; that is never the check. The admin
  sees each rider's name, joining date and used space, and nothing else: no
  e-mail address, no ride, no photo. The query behind the used space selects
  sizes alone, and no route opens another rider's data to the admin.
- Every authenticated request counts towards a limit per rider, in
  `authMiddleware`, so no route can be left out; only a verified token counts, so
  nobody can use up another rider's requests. **What is left:** this limit and
  the upload limits are kept in each instance's memory and start afresh with a
  new instance, so they slow a rider down and are not exact. The ceiling on the
  bill is the budget stop.
- Every endpoint is tested with real signed tokens for two users: the owner
  succeeds, another user gets the same 404 as a nonexistent id, and every
  rejected credential (none, malformed, a payload that is not JSON, expired, not
  yet valid, wrong audience or issuer, foreign key, `alg: none`, HS256, no or
  another scope, an ID token) gets 401 with nothing written (`functions/test/integration/`).
- Uploads are validated by magic bytes and resized server-side; images are served
  via short-lived SAS URLs, not public containers.
- The page may choose the id of a photo it uploads (`?imageId=`). It has to be a
  UUID, and names a blob only below the caller's own user id and a tour they own;
  a photo that is recorded already is answered as it is. The id of a cover of the rider's own is made by the
  API; its blob is named below the caller's own user id too, and only for a collection or trip they own.
- Request bodies are limited twice. The API keeps at most 512 KiB of a JSON body
  (`lib/jsonBody.js`), twice the longest plan, and answers a longer one like any
  other invalid body, with or without a `Content-Length`. The Functions host
  refuses every body over 12 MiB (`FUNCTIONS_REQUEST_BODY_SIZE_LIMIT`), which the
  API cannot do itself: the host reads a body that declares its length into
  memory, and parses it if it is JSON, before any handler and its authentication
  run. **What is left:** a body under that limit still costs the host many times
  its size in memory while it is parsed. The limit cannot go lower while uploads
  go through the API.
- The route planner sends a rider's stops to FOSSGIS's public Valhalla server,
  from the API and without the rider's name, account or IP address. Of a trip's
  day it gets the positions of its places, rounded to about a metre, and what the
  rider wants to avoid; no name or id. To find closed roads it also gets the day's
  date and hour of departure, from the stored trip and never from the request.
  `ROUTING_URL` can redirect them only to a loopback host, and an HTTP redirect
  is refused.
- The place search sends the search text, the rough map area and the positions
  of stops to the OpenStreetMap Foundation's Nominatim server, in the same way:
  from the API, without whose they are, and with HTTP redirects refused. The
  server is the operator's setting (`GEOCODING_URL`, `https:` or loopback only),
  never the request's. No search text or position reaches a URL we log or an
  error message.
- Places on the way of a trip (petrol, food, passes and the like) come from an
  Overpass server that a private person runs, in the same way: from the API, without
  whose they are, and with HTTP redirects refused. It gets one of seven fixed queries
  and a position rounded to two decimals (about a kilometre), never a text of the
  rider's. The server is the operator's setting (`OVERPASS_URL`, `https:` or loopback
  only), never the request's. Its answer is cut off at 500 KB, and what it says of a
  place passes the rules for a hotel's phone number and website.
- How far a rider gets from a hotel (`POST /routes/reach`) is asked of the routing
  server with a rounded position and a number of minutes, as a route is. Neither this
  nor a place lookup stores anything, and both need a rider with a place, and count
  against the limits that were there already.
- The weather of a trip is asked for by the rider's own browser: Open-Meteo for the
  forecast, the Deutscher Wetterdienst for the pictures of the rain map. Open-Meteo gets
  the places of the trip, rounded to two decimals (about a kilometre), the weather
  service the visible section of the map and the hours of the opened day, with its date.
  Open-Meteo gets no date, and neither gets a name, an id, a cookie or a token. **What is left:** both
  see the IP address, as any site the browser opens does, and the places together tell
  roughly where somebody means to ride. The privacy notice says so.
- A saved plan is a rider's own data like a tour: every plan route loads it
  through `loadOwnedPlan`, with the partition key from the token, so another
  user's plan answers the same 404 as a nonexistent id. The app picks the id of a new
  plan; it counts within that partition only, so it cannot name another user's plan. Creating one is refused
  (410) while the account is queued for deletion, and the export and the account
  deletion include plans.
- A collection is a rider's own data too: every collection route loads it through
  `loadOwnedCollection`, with the partition key from the token. The tour and image
  ids in it are the rider's claims, never trusted: tours are only looked up in the
  caller's partition, and blob names are built from the caller's own id. So another
  rider's tour id finds nothing, is left out of the answer, and nothing says whether
  it exists. The new id, the refusal while the account is queued for
  deletion, the export and the account deletion are as for plans. A document of a
  kind this version does not know answers 404, so that no save or delete here can
  destroy what a later release stored.
- A trip says where a rider will be, when, and mostly where they live. It is stored,
  loaded, exported and deleted as a collection. Its text is data: every field has a
  limit, an unknown one is refused, a phone number holds nothing but what a `tel:`
  link may, and a website is an `https:` link without a user name or password in it.
  The links under "Papers" of a trip pass the same rule, and BikeBuddy never opens
  them itself. A copy for others holds neither them nor what was paid.
  What a place search finds for a hotel passes the same two rules before the app
  sees it.
- The rides that a trip's day names are claims as well: `GetCollection` looks their ids up in the
  caller's partition and leaves out any it does not find there, a deleted one like another
  rider's, without a word. The list names the ids as this rider once sent them, unchecked, and
  nothing else of them.
- The route of a trip's day (`collectionRoutes`) is calculated from the stored trip,
  never from the request, so nobody can store an invented one for a calculated day;
  a rider's own line is marked as one. Items are named and found by the caller's
  partition, so the same route of another rider is never taken over, nor told of. A
  route answers without its owner and trip id. Deleting a trip deletes its routes, and
  a route that is finished after its trip was deleted is removed again. The account
  deletion and its job purge what is left. **What is left:** if the deletion of a
  route fails, it stays, readable for nobody but in the rider's own export, until the
  next clean-up at 300 routes, or the account's deletion.
- What a rider pastes or opens for a trip (an itinerary, a booking confirmation, a
  GPX, another rider's trip file) is read in the browser and sent nowhere; only the
  place names go to the place search. Each reader takes a limited length and time
  that grows with it, not faster. The GPX reader knows no document type and no
  entity but XML's own five. A trip file must have exactly the shape the API takes
  (`lib/tripShape.js`), every id in it is replaced, and the API checks the trip
  again when it is saved. Links count only as `https:` without a user name or password.
- A trip file for somebody else never holds a booking, and notes, prices, phone
  numbers and links only if the rider wants them in. With the home hidden it holds
  no start, no place and no line near it. **What is left:** a text that names the
  home, such as the title of a day, is not looked through; without that choice the
  home is in the file, as it is in the GPX of a day that starts there.
- The picture of a planned trip hides the start of the trip and the homes of all tours,
  and has no dates before the trip is over. **What is left:** it shows where the rider
  will sleep, as the lines meet there.
- A picture to share leaves the app by the rider's own hand and may show where they
  live, so **Hide home** is on until they turn it off. It covers the start and end of
  _every_ tour of the rider, and without the points of all of them no picture is made.
  None of the rider's other tours is drawn on it. It is drawn in the browser, and no
  part of it is sent to the API. **What is left:** the map behind the lines shows where
  their cut ends lie, and so roughly where the hidden circle is; the home is somewhere
  inside it. A larger circle tells less, and **Hide map** takes the map away. The title
  and the photo are shown as they are; the dialog cannot know what they tell
  (design-decisions.md, "Picture to share").
- The video, the photo book and the page made of a look back follow the same rule, and
  call the place a trip starts at "Start", without its town, and so each place of the trip
  within the chosen distance of it. They leave out the name of a planned route that is made
  of its two ends. The page has no script and its own Content-Security-Policy, which lets it
  load nothing; every name and text in it is escaped. **What is left:** the texts of the
  rider and the names they gave rides and routes stay as they are, and **All files** holds
  the GPX files as they were recorded, which the dialog says.
- Changes to a collection that are not saved yet wait in `sessionStorage`, for this
  tab and this rider only, like an unsaved plan. Signing out asks first, and removes
  them. Those of a trip also wait in IndexedDB, for this rider in this browser.
- A trip that runs or starts within a week is kept on the device (IndexedDB), to be opened
  without a network. **The copy proves nobody**: it holds the rider's id and name but no token,
  no request is made because of it, and it shows only what this browser has shown to that rider
  before. Who is signed in is decided as ever, by the tenant and the API: the page falls back
  on the copy only if neither answers, never if one refuses, and the first answer of another
  rider deletes it. A sign-out, the deletion of the account and another rider's sign-in delete
  it with everything else the road left here and the dates of trips exported to a calendar,
  before anything else is shown or the page is left (`forgetDevice()`).
  **What is left:** whoever holds the unlocked device and starts the
  app without a network sees the copy without signing in, also after the browser itself has
  forgotten the account or the session has ended; only a sign-out takes it away. Whoever can read
  the browser's profile on the disk can read it there.
- Before a sign-out leaves for the provider the page forgets the rider, too. Browsers keep a page they leave
  for Back, and would show the next person at the device its rides; brought back that way it loads anew.
- A GPX that another app shares waits in a cache of its own until the page has read it, at the
  latest until the next start. Any website can send the same form, so a file is never uploaded
  without the rider's tap.
- User text (tour, plan, collection and stop names, descriptions, texts, profile names) is stored as typed,
  only trimmed (#574), and with a mark in the place of half an emoji, which the database refuses. XSS is prevented where it is shown: the page writes it
  through `textContent` or `value`, and the frontend ESLint config fails on every
  HTML-parsing sink (`innerHTML` other than clearing, `insertAdjacentHTML`,
  Leaflet's string tooltips and popups, ...). `e2e/tests/tour-name-markup.spec.ts`
  shows a name with markup literally.

## Browser hardening

The frontend is deployed to GitHub Pages, which serves static files and offers no
way to set response headers. The Content-Security-Policy therefore ships as a
`<meta http-equiv>` tag in `frontend/src/index.html`, which browsers enforce for
everything the document loads.

The committed policy is the development one: it allows any
`*.azurewebsites.net`, `*.blob.core.windows.net` and `*.ciamlogin.com` host,
and Azurite at `http://127.0.0.1:10000`. The deploy narrows it in the published
page (#560): `infrastructure tighten-csp` (`functions/scripts/lib/productionCsp.js`)
replaces each wildcard with this deployment's exact API, storage and Entra
hosts, and drops Azurite. It fails the deploy if a host is not a bare `https`
origin, or if the development policy no longer contains what it replaces. The same
step stamps the page with its release (design-decisions.md, "Frontend behaviour"). The
post-deploy smoke test checks the served page names the API and no development
host. `style-src 'unsafe-inline'` stays: Leaflet positions its map elements
with inline styles. `frame-src` allows `'self'` besides Entra: MSAL's hidden
renewal iframe ends on this page, its redirect bridge, so without it every
silent renewal past the 24-hour refresh token was blocked and timed out
(`e2e/tests/entra-sign-in.spec.ts`).

For the weather `connect-src` names `https://api.open-meteo.com` and `img-src`
`https://maps.dwd.de`, in both policies alike; `productionCspPage.test.js` holds each to
its one directive.

Three protections cannot be delivered that way and are currently **not** in effect:

- `frame-ancestors` / `X-Frame-Options` — browsers ignore `frame-ancestors` in a
  meta CSP, so there is no clickjacking defence.
- `Strict-Transport-Security` — no HSTS pin, though the site is HTTPS-only in
  practice.
- `Permissions-Policy` — geolocation, camera and microphone are not denied up
  front.

Closing those requires a proxy in front of the origin (a CDN with header rules)
or a move off GitHub Pages. Until then the repo deliberately holds no header
config file, so what is committed matches what is served.
