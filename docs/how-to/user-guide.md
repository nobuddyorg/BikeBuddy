# How-to: Use BikeBuddy

Short, task-focused recipes. **Help** in the app has a quick version of this: at the
lower left on a computer, under **You** on a phone.

## Find your way around

On a computer a rail at the left leads to **Tours** and **Collections**, with the map
always beside them; on a phone a bar at the bottom leads to **Tours**, **Collections**
and **Map**. In both:

- **+** makes something new: upload a GPX, plan a route, start a trip or a collection.
- **You** has your account, the language, your data and signing out.

What you open lies on top, such as a tour, a collection or the search. On a phone the bar
is gone meanwhile; **You** is a place of the bar there, which stays in use below it. The
arrow, the browser's **Back** and **Escape** lead back to where you were. What else can be done with
what is open is in the menu at its top (**⋯**), with deleting as the last entry.

![On a phone: the tours, the collections and an open collection](../assets/screenshots/phone.png)

## Sign in

Click **Sign In**. Signing in saves your tours to your account; sign-in runs
through Microsoft, and the account is created on your first sign-in. Before
signing in you can pick the language at the end of the page. (Locally the app
auto-signs-in as a dev user.)

Accounts are limited. If every account is taken, or new riders are paused,
BikeBuddy says so after you sign in and signs you out again. Microsoft then still has the
sign-in account you just made: keep it to try again later, or press **Delete my
sign-in account** in that message. You can also
[host your own copy](host-your-own.md) and set the limits yourself.

## Your account

Click **You** to open your account. From there you can set a
display name (**Save name** appears once you have changed it), pick one of the seven
languages, choose the **Theme** (**Light**, **Dark**, or **System** to follow your device; kept on this device only), export your data, or delete your account with all its tours, plans, collections and photos.
The privacy notice opens as a page of its own, whose arrow leads back here. **Space** shows how much of
your storage space your tours and photos take up. Once it is used up, nothing is lost, but new uploads are refused.
Delete tours or photos to free space, or [host your own copy](host-your-own.md).

## Upload a tour

1. Click **+**, then **Upload GPX**.
2. Enter a name (defaults to the file name) and an optional description.
3. Drop or choose a `.gpx` file (max 10 MB) and click **Upload**. On a computer you can drop
   files anywhere on the page, without opening this first. Until you press **Upload**, the cross beside the
   file takes it out again.

The tour appears under **Tours** and on the map; the view jumps to its route. You can close the window
while the upload runs: the tour is then added to the list, and what you are looking at stays open.

If the connection drops during the upload, the tour may have been saved all the
same. BikeBuddy reads your list again; look there before you upload it a second time.

To bring in a ride history, drop or choose several `.gpx` files at once. Each
becomes its own tour, named from its file (rename it afterwards), and the
dialog lists every file with its own progress or error, and a cross to leave it out. Files that are not GPX
are refused up front; one failure does not stop the rest. If you hit the upload
rate, tour or storage limit, the batch stops and says how many files were not
uploaded; press **Upload** again later to send only those.

On an Android phone you can add BikeBuddy to the home screen (in Chrome: menu, **Add to home
screen**). Then your recording app can **share** a GPX file with BikeBuddy, which opens this dialog
with the file in it.

## Find a tour

**Tours** has two tabs: **Planned** holds your [saved plans](#open-change-or-finish-a-saved-plan),
**Ridden** your tours, which is shown first. Search, sort and **Select** beside
them work on both lists, and each tab shows how many entries it has. A list shows all of them, one below the other.

- **Search**: type in the box above the list; on a phone, tap the magnifier first. It finds
  tours, plans, collections and trips by name, place, month or date; `Jaufenpass` also finds the
  plan that stops there, and `July`, or that month in your own language, what you rode in it. A
  tour is also found by its description, and what matches is marked. Accents, `_`, `-` and the
  order of the words do not matter: `rhon` and `rhoen` find _Rhön_, `track 0931` finds
  _2026-05-03_track_0931_. **This year**, **Over 200 km**, **Photos** and **Hilly** narrow it down, with
  a word or without; only tours and plans are found then. Your last five searches wait below the empty
  field, and on a phone your five newest rides until there are any; signing out forgets them. Where
  nothing is found, **Clear search** starts anew.
- **From the results**: open one, and closing it or **Back** leads to them again. On a larger
  screen, **Select** turns them into a list to tick, and a tab shows the whole list again.
- **Sort**: use the sort button — by date, name, or length, ascending or descending. A
  plan's date is the day you last changed it.
- **Delete several**: click **Select**, tick what should go and click the bin; a question names them first. On a
  phone, you can also hold an entry to start selecting. Swipe a single one to the right and it is
  gone at once.
- **Rides of a trip** are not in the list, but in their [trip](#put-your-rides-into-a-trip). A line below the list says
  how many there are, and a tap on it shows your trips. They still count in your statistics, and the search finds them.
- **Undo a delete**: for six seconds after deleting a tour, plan or photo, click the arrow back (**Undo**)
  or press **Ctrl+Z** (**Cmd+Z** on a Mac). In a text field the keys undo your typing instead.

## Read the map

- On a phone, pull the button with the two arrows below the map, or tap it, to give the map or the list more of the screen, in a tour, the
  planner, a collection and a trip. A tap on it goes on to the next of three heights, and so do the arrow keys.
  Your device keeps the height, one for all of them.
- Each tour draws as a line showing where you rode.
- Click a tour in the list, or its line on the map, to focus it; on a large screen the other lines turn pale; **Back to all tours** restores every route on the map,
  and **Fit all tours** zooms the map out to all of them. Deleting a tour leaves
  the map where it is.
- Where several lines lie together, a small list asks which tour you mean. By
  keyboard, move the map with the arrow keys until the cross in its middle is on
  the line, then press **Shift+Tab** and **Enter** (**Lines at the map centre**).
- **Line style** (top right of the map) sets the colour, width and opacity of
  every route; **Reset to default** brings back the original look. On a phone the settings lie
  at the lower edge, so that you see the line change. The cross or **Back** closes them.
- Toggle **In view** (top right of the map) to show only the tours visible in
  the current map view — useful once you have tours from many different places
  and want the list to match what you're looking at. While it is on,
  selecting several tours leaves the map where it is, so the list stays the same.

An open trip has a line in its own colour, with a number, for each day. Tap a line to open
its day, and once more for what you can do at that place: stop or sleep there, split the day,
take another road or lead around a closed one. While a day is open, a tap beside the lines
adds a stop to it and says so, with **Undo**, and you can drag its stops and hotels. With a
mouse, point at a day in the list to see its line, or at a line to see its day.

If a day leads over a road that is not always open, such as a mountain pass, open the day:
BikeBuddy checks whether OpenStreetMap has it as closed at that time. If so, it tells you
how much longer the way round is, and **Go round it** takes that way. If it says nothing,
the road can still be closed, so ask locally before you leave.

## Plan a motorbike route

1. Click **+**, then **Plan a route**.
2. Set your start, stops and destination (2 to 10 in all): type a place or
   address and press the magnifier (**Search**), then pick a result (**Enter** searches, a second
   **Enter** takes the first one, and ↓ leads into the list); tap the map; or use **Map
   centre**. A tap on the route puts the stop in between; anywhere else it
   becomes the new destination. With a mouse, drag the route itself to where it should lead: it gets
   a stop there. A double tap zooms in and adds nothing. By
   keyboard, tab to the map and move it with the arrow keys: a cross marks its
   centre.
   - **Change the order**: drag a stop in the list by the dots at its left; with a
     mouse, anywhere on it. By keyboard, press ↑ or ↓ on the stop. **Reverse**
     turns all of them round; a round trip keeps its start.
   - **Replace a stop**: tap it in the list, or its number on the map, then find another place or tap the
     map. The arrows that appear then move it instead, without dragging, and the
     tick beside them leaves it as it is. A number on the map can also be dragged to
     another place.
   - **Remove a stop**: ✕ in its row.
   - **Take a change back**: Ctrl+Z (Cmd+Z on a Mac) undoes the last change of the stops, then the one
     before it. After a stop was removed or replaced, a notice offers **Undo** too.
3. **Options** below the name says what is set; open it to change it.
   Turn on **Round trip, back to the start** to add the way home from your last
   stop. It takes other roads than the way out where it can; for some
   destinations it still repeats most of them.
4. Set **Motorway, at most** (20 km to begin with). It is used at the beginning
   of the ride, to get out of the city; the rest avoids motorways. On a round
   trip each direction has this limit, and the way home uses it at the end. At 0
   the route avoids motorways all the way. If no such route is found, the panel
   says so.
5. Leave **Prefer curvy roads** on for the more winding of the possible routes.
   It applies to the way out, and only without stops in between; with them, you
   choose the curves by where you place them.
6. Turn on **Avoid toll roads** or **Avoid ferries** to leave these out. Where no route does without
   one, as to an island, you get it all the same and the panel says so. On the map, a ferry has a
   blue band with a ship beneath the route, and a toll road a yellow one with a banknote; in a
   trip too.
7. Click **Save** at the lower edge to keep it in your account; it is there as long as
   something is not saved. Without a name of your own, in the field below the stops, the plan
   gets the suggested one, which follows the stops when you change them.
   **Download GPX** in the menu at the top (**⋯**) gives you the file for your satnav,
   named after the plan. Its stops with a name are in it as waypoints, but not the start, which
   can be your home, nor a stop at the same place. A destination is in it, also after **Reverse**.

![Route planner with four stops, the motorway limit, and the planned route on the map](../assets/screenshots/plan-route.png)

The route follows every change; a round trip takes a few seconds longer to
find. Until the new route is there, the old one stays on the map, pale; a stop
tapped on it meanwhile goes last. Distance, riding time and motorway kilometres
stay in view at the lower edge; the motorway part turns red if it is more than
you allowed. Riding times do not include traffic.

Search results are in your language; the line below the name says if it is a
castle, mountain, mountain pass or viewpoint, and what the place is called
locally. If a place is not found, add its town or county, or tap the map instead.

## Open, change or finish a saved plan

Your plans are listed under **Tours** in the **Planned** tab, the last changed first; it
opens when you close the planner after saving. A red **!** on the tab means they
could not be loaded: open it and click **Try again**. Plans do not count as tours, neither on the map nor in your stats. You can keep
up to 100.

On a large screen a plan opens as a card on the map; its **Edit** button opens the planner,
and closing that leads back to the card.
Both have the menu **⋯** at the top, with **Download GPX**, **Upload recording**, **Mark as ridden**,
**Add to collection**, **Use as a day of a trip** and **Delete plan**:

- **Change**: open the plan, change it and click **Save** again. Until then the
  list says **not saved** beside it. If you
  changed or deleted it on another device in the meantime, BikeBuddy tells you;
  saving once more keeps your version as a new plan.
- **Keep a variant**: open the plan, change it and its name, and choose **Save as
  a new plan** in the menu. The plan you started from stays as it was.
- **After the ride**: open the plan and choose **Upload recording** to add the
  recording from your satnav as a tour. Without a recording, **Mark as ridden**
  adds the planned route itself, with today's date and no riding time; it asks
  first, as this cannot be undone. Either way the plan leaves **Planned** and
  the tour is under **Ridden**; in your collections the tour takes the plan's place.
  If you change the plan while the ride is still
  being added, your changes stay open as a new plan; if you save them, the plan
  stays in **Planned**.
- **Delete**: open the plan and choose **Delete plan**. You can undo it for a few seconds; it
  asks only if changes are not saved.

**New plan** in the menu starts an empty one. If you close the planner without saving, your
draft stays, and a notice says so: **Continue planning** there or behind **+** brings it back, and
so does a tap on its plan in the list. It also survives a reload and
the change to another app on your phone, in the same browser tab; it is gone once
you sign out, which asks first, or close the tab. If your session ends while you plan, the route
stays on screen, and it is back after you sign in again in that tab.

## Plan a trip

A trip is several days in a row, with a night after each. You find your trips under
[**Collections**](#collections).

**+**, then **New trip**, asks where you start and where the first day
ends: search for the place, tap it on the map, or press **Use my location** for
the start. Your browser asks you first; the place then becomes the start of the
trip. Nothing is saved until the trip is created.

If you know where to but not the days yet, [**Suggest a route**](#suggest-a-route) draws a
first draft. You can also start from something you have:

- **From saved plans**: tap the plans in the order you will ride them; each
  becomes a day. With **Select** in the list of plans, **Make a trip of these**
  does the same.
- **From GPX files**: each line becomes a day, in the order of the recordings or
  of the numbers in the file names. **Make stops I can move** puts stops on the
  line and has the way between them calculated anew. **Keep the line exactly**
  leaves it as it is in the file. A long line can be split into days by
  kilometres or hours. If a day starts more than 5 km from where the day before
  ended, a note says so.
- **From AI or text**: fill in start, days and wishes, copy the question and
  ask any AI you like. Then paste the answer; a text of your own works as well,
  with a line per day such as `Day 1: Trier > Metz > Nancy`. BikeBuddy looks the
  places up one after the other and shows them for you to check: where several
  places have the name, choose yours; what is not found, search for again or leave
  out. The text stays on your device, only the place names go to the place search.
- **From a trip file** that another rider gave you, or that you saved yourself.

**Export** in the menu of the open trip offers:

- **Calendar**: the days and nights for your calendar app. It needs a date.
  Download it again after changes: in the same browser the new file changes the
  entries of the last one and cancels those that are gone.
- **GPX**: all days in one file, or a file per day.
- **Road book**: an overview, then a page per day with places (on a suggested loop also those you
  only ride through), kilometres, times, the way as a line, the hotel, your notes and room for more. Print it, or save it as a
  PDF in the print dialog. **Ctrl+P** (**Cmd+P**) with a trip or a collection open prints what stands in its panel,
  with all its days or tours, but no map.
- **Trip file**: for another rider, or as a copy. Bookings are never in it, notes,
  phone numbers, links and prices only if you tick them. **Hide home** leaves out
  what is within about 2 km of the start of the trip and of where your rides start
  and end.

**Picture to share** makes a [picture](#picture-to-share) of all its days.
**Copy trip** makes a second one without a date. In the menu of a day,
**Copy to my plans** saves it as a plan and **Download GPX** gives you its file.
The other way round, **Use as a day of a trip** in the menu of a saved plan adds it to the
end of a trip, or starts a new one.

### Suggest a route

You know where to and for how long, but not the days yet? Press **Suggest a route**
in **New trip**.

1. Choose the **Start** and the **Destination**, or tick **Round trip, back to the
   start**. With **Add a place** you name up to 8 places you want to pass, in the
   order you ride them. A round trip needs at least one.
2. Under **Divide by**, choose **Hours of riding a day** or **Number of days**.
3. **Show the draft** draws one route on the map and lists its days, each with a town
   near its end. Tap a day to see it on the map. **Change the details** leads back,
   with everything you filled in.
4. **Create** makes an ordinary trip of it, which you can change in every way.
   Where you sleep stays open. Until then nothing is saved.

A draft holds up to 14 days and 1,500 km as the crow flies. If a town has no name, its
coordinates stand there, and you can create the trip all the same.

## Change the days of a trip

![A trip of five days with its hotels, the weather of each day, and a storm warning that offers an earlier start](../assets/screenshots/trip.png)

An open trip lists its days with the nights between them. **Tap a day** to open it:
when you leave and when you are where, its stops, and under **Roads** the breaks and
how much motorway it may take, and whether it avoids toll roads or ferries. **For all days** in the menu of the trip sets the same
for every day that has nothing of its own.

- **Menu of a day (⋯):** move it, split it, join it with the next, turn it round,
  duplicate it, or add a loop that comes back to the hotel. An **optional** day is
  marked as one you may leave out; a **transfer** day gets there fast. **Skip this
  day** takes it out without losing it. **Plan B** is a second route, for rain for
  example.
- **Order:** drag a day or a stop by its grip, or use **Move up** and **Move
  down**. A stop goes to another day from its own menu.
- **Rest days:** tap the hotel, then **+** and **−**. The days after it move along.
- **Date:** tap it to set the first day; the arrows beside it move the whole trip by
  a day. A trip works without a date too.
- **Worth a look** says what does not fit, such as a day that is too long or an
  arrival after check-in ends, with a button that settles it. Nothing changes by
  itself.
- **Ideas** are places that belong to no day yet. **Put into a day** makes one a stop.

Every change can be taken back with the arrow at the top, or **Ctrl+Z**, one after
the other. Once a change from another device has come in, only what you do after it
can be. Trips save by themselves, as [collections](#collections) do.

## Get ideas for a day of a trip

- **Suggest a loop** is in the **⋯** menu of a rest day at a hotel. Choose 2, 3 or 5 hours and
  tap **Find loops**: you get up to three, each to another side, with its shape, length and
  riding time. A line below says how much of it goes there and back on the same road, and how
  much you have ridden before.
- **Take this loop** makes it the route of that day, without motorways and by the fastest way
  between its places. Its stops are only ridden through; move or remove them as you like.
  **Undo** gives you the old day back.
- Where no loop fits, BikeBuddy names a length to try next. In the mountains there is often no
  other way back.
- **Roads already ridden** in the **⋯** menu of the trip puts all your tours under it as pale
  lines, until you switch it off or close the trip.
- **Public holidays:** a trip with a date says on the opened day where many shops may be closed.
  It knows 14 European countries, says **in parts of the region** where only some
  places have the day off, and says nothing where it is not sure.

## See the weather of a trip

A trip with a date shows the weather of its days from 15 days before: on each day, one
symbol and the temperature. **Tap the day** to see the weather at each place at the
time you are there, whether rain falls on your way, and what to look out for: storm,
thunderstorms, ice, frost, fog or heat.

- **Leave at 13:00: looks dry** appears where another start spares you at least half an
  hour of rain, and you still arrive by daylight and before the check-in ends. It is not
  offered where it comes with more warnings of storm, thunderstorms, ice or frost than the planned one.
- **On the day itself** only the weather still ahead of you counts.
- **Start on …** under **Worth a look** moves the whole trip to drier days, as long as no
  hotel is booked.
- **Change the order** puts loops and rest days at one hotel in a drier order.
- All of them are changes like any other: **Undo** takes them back.
- **Trend** marks days more than a week ahead. For days further away, the opened day says
  from when on there will be a forecast.

The forecast is a forecast: it looks dry, but it may still rain. **As of** says when your
browser asked for it; it asks again after two hours.

## See the rain on your way

Tap a day of a trip, then **Rain map**, the cloud on the map: it shows the rain of that day and where
you are at each hour. **Play** goes through the day, the slider goes to one time, and below
it stands whether you ride in the rain. The picture is a forecast, so look again
the evening before.

- There is a rain map up to about a week ahead. The nearer the day, the finer it is: first
  one picture for three hours, then one for each hour, and the radar for the next hour and three quarters.
- **Grey** means that nothing is known there. The radar covers Germany and what is
  around it.
- What the pictures show counts for the opened day too: if only they have rain, the day
  says so. **The two forecasts do not agree** means that rain is forecast where the
  pictures have none.
- Another day, the cross, **Back** or **Esc** ends it. On a phone the map is never the small one
  meanwhile, and gets its old height back.

## Find petrol and places on the way

- **How far does the tank last?** In a trip's **⋯** menu, **For all days** has the
  **Range of a full tank (km)**. Left empty, nothing is said about fuel.
- BikeBuddy plans with 15% less, as a reserve, and counts on over nights and rest
  days. The opened day says where the **range ends**, on its heights and as a pump on
  the map, or that the tank lasts. Kilometres on a ferry are counted too, and the day
  then says so.
- **Find a station** searches shortly before that spot. A petrol station you add there
  counts as filled up. For any other stop, choose **Filled up here** in its **⋯** menu.
- **Places on the way** is in the **⋯** menu of a day, and in the menu of its line on the
  map. Choose what you are looking for (petrol station, café or restaurant, viewpoint, sight,
  mountain pass, motorcycle shop, camp site or hotel) and where on the day, then **Search here**.
- You see up to twelve places, the nearest first, with their distance from the route.
  **Add as a stop** puts one between the right stops; **Undo** takes it back.
- **Sleep here** at a hotel or a camp site makes it the end of the day. If stops of that day
  come after it, they move to a new day behind it, and the trip gets a day longer.
- The places come from OpenStreetMap, where anybody can write. BikeBuddy does not know
  whether one is still there or open, so call before you rely on it.

## Ride a trip

![On a phone: Today with the next stop and the way to the hotel, and the look back on a trip](../assets/screenshots/today.png)

On its days, an open trip shows **Today**; **Plan** beside it leads back to all days.
Today has your next stop with its distance, the time and the weather there, then your
hotel, the stops of the day, and what you may need on the way.

- **Tick a stop** when you have been there, or **Skip** it. The next one moves up.
- **Straight to the hotel** skips all that is left. **Put the skipped stops back** undoes it
  at any time.
- **Navigate** hands the way over to Google Maps, Apple Maps or, as a GPX file, to any other
  app. Your device remembers which. Both map apps choose their own roads; the GPX file has yours.
- **Where am I** shows your position on the map. BikeBuddy does not send or save it; only the
  map around it is loaded from OpenStreetMap.
- **Tell someone** makes a message with your arrival or your position. You choose who gets it.
- **Emergency**, the red telephone at the top, calls 112 and has room for your breakdown service and
  your insurance. Both numbers stay on this device, and signing out deletes them.
- **Note** adds a line to the day. **Photo** keeps photos for the [ride of the day](#put-your-rides-into-a-trip).
- **End the trip here** makes this the last day.

### Without a network

Open a trip once with a network in the week before it starts, on the device you take along. When it
says **Ready offline**, it is there with its days, hotels, routes and the last forecast.

- What you change on the way is kept on the device and saved once you are back online. At the
  bottom of the trip you see how much is waiting.
- The map shows your route, and of the streets only what your browser still has: OpenStreetMap does not allow
  loading maps in advance. Take the GPX file along in your navigation app.
- What needs a network is grey and says so: new routes, the place search, uploads.
- Seven days after the trip, the copy is gone. Signing out deletes it at once, with everything
  that has not been saved yet.

## Put your rides into a trip

[Upload](#upload-a-tour) the rides you recorded. If one fits a day of a trip, the trip offers it under
**Rides that fit**: **Add to day 2** puts it there, **Not now** leaves it out. Nothing is added by
itself. After an upload of several rides, one button adds all that fit.

- **Choose a ride** in the menu of a day takes any other one, up to five for a day; a word finds it.
- **Mark as ridden** makes a ride of the planned line, for a day without a recording. It counts in your
  statistics, and its description says that it is no recording.
- A ridden day shows what was planned and what you rode. The cross beside a ride takes it off the day; the
  ride itself stays.
- **Photos** you took under Today wait on your device until the day has a ride. Then **Add 2 photos to the ride
  of day 2** uploads them. Until then the browser may delete them, so keep them in your gallery, too.
  At most 30 can wait.

## Look back on a trip

![The look back on a trip: its photos, figures and days, each ride in its own colour on the map](../assets/screenshots/look-back.png)

Once a day of a trip is ridden, **Look back** beside **Plan** shows what became of it; a trip that is
over opens there.

- On top is the first of your photos, or the picture you take with **Choose cover picture** in the menu of the
  trip, which is also on its card; a tap on it starts the **slide show**. Go on with a tap, a swipe or
  an arrow key.
- The sums count what you rode, and **6 days ridden** only the days with a ride. A day without a ride is there
  with its plan, dotted on the map and marked as planned, and counts in no sum. Where a ride has no times or
  heights, a line below the sums says which day they leave out.
- **Day by day** has each day with its figures and up to four photos. A day round from one hotel is named by up
  to two of its stops as well. A tap on a day selects it on the
  map, a tap on a photo opens it, and from there the others. The pencil lets you write or change the note
  of the day right there; it is the same one as in the plan.
- **Records** has the longest day, the highest point and more, as soon as two days or rides can be
  compared. **Height profile** has all your rides one after the other, each in its colour on the map. A
  tap on a record or on a part of the profile selects its day.
- **Play** rides it all again on the map in about 45 seconds, from the day you selected on, and stops for up to 18 of your photos where
  they were taken. Pause it, or move the slider: arrow keys go by a second, Page Up and Page Down by a
  ride. If your device is set to reduce motion, nothing moves by itself: the slider goes from ride to
  ride and shows the photos of each.
- **Share** has all there is to keep or to pass on, made on your device; nothing is sent anywhere:
  - **Picture**: one [picture](#picture-to-share) of all rides of the trip.
  - **Video**: the ride **Play** shows, upright or square, with your lines and photos but no map. Making it
    takes as long as it plays, just under a minute: leave the page open and in front. The file is an MP4,
    or a WebM where the browser cannot make one (Firefox); a browser that can make neither has no such
    button.
  - **Photo book**: your browser's print dialog opens with a cover and a page or two for each ridden day
    and each day of rest you wrote about. Print it, or save it as a PDF. A day has the photos the look back
    shows of it, at most four. The book of a year has no photos, as the dialog says.
  - **Page to pass on**: one file with map, texts and photos that opens in any browser, also without a
    network.
  - **All files**: the GPX file and all photos of each ride in a ZIP file, sorted by day. A very large one
    comes in several parts, each with a button of its own.

  Before it is made, a dialog says what is in it. **Hide home** is on for the video, the book and the page:
  lines begin and end some kilometres away from both ends of your rides, you choose how many, only the
  length of what is visible is told, and the place a trip starts at is called "Start", like any place as near
  to it. A planned route you gave no name has none. Your texts and the names of your rides stay as you
  wrote them. The GPX files are complete, and the dialog says so. If something cannot be loaded, its name
  is there; the button then tries only what is missing. Closed, it leads back to **Share**.

A collection of up to 40 rides has the same as soon as something in it is ridden: cover, buttons, records and
height profile. A larger one has no height profile.

After five days that you rode as planned, BikeBuddy knows how much longer you usually need, pauses
included. It says so under **Roads** of a day you still plan, with a button that plans longer or shorter
breaks for that day. Nothing changes until you tap it.

## Read a tour's stats

Open a tour (click it) to see its stats in the detail panel: distance,
elevation gain, duration (start to finish) and average speed, plus moving time
(pauses and gaps between GPX segments left out; the average speed uses it),
elevation loss, and the lowest and highest point. A stat the GPX can't give,
such as elevation from a file without heights, is not there.

## See your statistics

Click the statistics button beside the sort button to see your total distance, your
number of tours and your average tour in one line. **Longest tour** opens that tour, and below it each
year has its distance and tours; a click on a year opens its page.

## Photos

1. Open a tour (click it) to reveal the detail panel.
2. Drop or choose JPEG/PNG photos to attach them; on a phone, tap **+ Add** beside **Photos**.
3. Click a thumbnail to view it full-size. The bin at the top deletes it, and **Undo** brings it back
   for a few seconds. On a phone, swipe to the next one.

What else you can do with a tour is in its menu at the top (**⋯**): **Edit**, **Picture to share**, **Add to
collection**, **Download GPX** and **Delete tour**.

![An open tour with its date, figures and photos](../assets/screenshots/tour-detail.png)

## Photo pins

Toggle **Photo pins** (top right of the map, next to **In view**) to show
geotagged photos where they were taken: the pointer of each pin marks the place.
Photos taken at the same spot fan out so each is clickable. Default off. On a
map zoomed far out there are no pins: zoom in to see them.

## Picture to share

Open a tour, a [collection](#collections) or a [trip](#plan-a-trip), and choose
**Picture to share** (in the menu of a tour or a trip, or **Picture** below **Share** in a collection) for a picture of its lines on a map, with the name and figures, as a **Story**, **Post** or
**Square**. Choose one of the photos or
**No photo**, and which figures it shows. **Share** hands the picture to another
app; where the browser can't do that, **Save** downloads it.

**Hide home** is on to begin with. It hides every line in a circle around the start
and end of each tour you have, with a radius of 2 km unless you choose 1, 5 or
10 km. Your home is not in the middle of the circle, so the line may show again a
little nearer to it than that on one side. The map stays visible there, so others
can see roughly which area is hidden: choose a larger radius or **Hide map** to
tell them less. The picture then shows the length of the visible line, without riding time or climb. The name and the photo are shown as
they are: check that they don't tell where you live.

**Hide map** is off to begin with. It leaves the map out of the picture, so only
pale grid lines are drawn behind the lines. If the map cannot be read, the picture
is made without it and the dialog says so. Your other tours are never on the picture.

## Edit or delete a tour

Open a tour, then choose **Edit** (name, date and description) or **Delete tour** in
its menu (**⋯**). A deleted one comes back with **Undo** for a few seconds. An edit changes only what you changed in the form, so a name or
description you wrote on another device in the meantime stays.

## Collections

A collection groups tours that belong together, such as a holiday, and plans you still
want to ride. They stay in your lists as they are, and one can be in several collections.

**Collections** shows all of them and your trips as cards, with how much is ridden: a trip
you are on comes first, then those ahead, then what is partly ridden, then the rest by its last
change. The sort button also offers the name and the last change alone. With both trips and collections,
**All**, **Trips** and **Collections** on top choose which are shown.

![A collection with three ridden tours and a planned one, each in its own colour on the map](../assets/screenshots/collection.png)

- **Make one:** click **Select**, tick tours or plans, then **Add to collection** and
  type a name. Or open a tour or a plan and click **Add to collection** there. **+**, then
  **New collection**, starts an empty one. **Add tours** in an open collection lists your
  plans and your tours with a tick for each that is in it; **Shift** and a click takes a whole run of them.
- **Open it** with its card, or from **In: …** in the panel of
  one of its tours. You see all its tours on the map, each in its own colour and
  with its number, and their sums.
- **Pick a tour** in the list or on the map: its line stands out. Click it again for
  its menu: open the tour, write something about it, make a
  [picture to share](#picture-to-share) of it, move it, or remove it from the
  collection. A click beside every line, or **Escape**, lets go.
- **Order:** by date, with the plans after the tours, until you drag one by its grip or
  use **Move up** and **Move down**. **Sort by date** in the collection's menu goes
  back.
- **Plans** are drawn as dotted lines on a lighter band of their colour and count in no sum of what you rode. After an upload that
  fits one of them, BikeBuddy asks once whether this was it; for several rides there is one question,
  where you untick what is wrong. **Yes, replace** puts the ride in the plan's place in every collection, which
  **Undo** takes back; the plan stays under **Planned**. If BikeBuddy did not ask, or you said **No**,
  choose the ride yourself in the menu beside the plan.
- **Highlights** are suggested from the photos of the tours. The star keeps a photo;
  opened large, it can also become the cover, or go with **Not this one**.
- **Cover:** the best of the photos with a star, else the best of all. **Choose cover picture** in the
  menu of a collection or a trip takes another one, or a picture of your own with **Upload a picture**,
  also while nothing of it is ridden yet. A photo you choose afterwards takes the place of your own
  picture, which is then deleted.
- **Share** makes one picture of all its tours, and more once something in it is ridden.
- **Fill automatically** in the collection's menu: choose a year, months, what the map shows at the moment,
  a length or a word of the name. Every ride that fits comes in by itself, later ones as well; what you
  add by hand stays too. A ride you take out stays out: it is listed below the rule, with **Put back
  in**. **Change the rule** also ends it, and then the rides stay.
- **Archive** in the menu of a collection or a trip puts it away without deleting anything. A line below the
  cards says how many are in the archive, and a tap on it shows them. **Take out of the archive** in the
  same menu brings one back. The search still finds them, and their rides still count.
- **Rename, describe or delete** the collection in its menu, with **Name and description** and
  **Delete collection**. Deleting it never deletes a tour or a photo, and **Undo** brings it back
  for a few seconds.

Everything saves by itself. Without a connection the app says so and keeps trying;
if your session ends, the changes are saved after you sign in again in the same tab.
Changes from another device are put together with yours.

**Was that a trip?** After rides on days in a row, away from home, that are in no collection, the page
offers to make a collection of them. **Not a trip** ends the question for these rides, on all your devices.

**Your years** below the collections has a card for each year with rides. It opens like a collection,
with all its rides on the map, the kilometres of each month and the year before beside it. A tap on a line
names the ride, and a tap on its name opens it. Nothing has to be made or saved for a year. With more than
40 rides it has no height profile.

On a day on which you rode in an earlier year, the list of tours says so on top: **A year ago today**. A
tap opens the ride, and ✕ hides the line for today.

## Choose and change where you sleep on a trip

In an open trip, each night lies between two days, with its hotel. **Tap the hotel**
for its rest days, **Details** and **Move**; on the map, tap its bed. At first it is
only the place where the day ends. Where the trip ends there is no night; add a day
and there is one.

To sleep elsewhere, choose **Move** (**Choose** while a night is open). An opened day has
**Move** too, beside the places where it starts and ends: a day starts where the one before
ends, so both days change. On the first day it changes where the trip starts. Take one of
these ways:

- Type a hotel, a place or an address. Each result says about how many
  kilometres the days before and after get longer or shorter.
- **Hotels nearby** lists hotels around the night.
- **Push along the route** moves the night along the road of both days. It is
  there once both days have a route.

On a wide screen the map stays in sight beside this, with a pin for each place found; point
at one in the list to see which it is.

The night moves at once. If you sleep several nights in a row there, BikeBuddy
asks whether all of them move or only this one; pushing asks too. A hotel you had
booked is listed under **Still to cancel**: BikeBuddy never cancels a booking for
you. **Undo** takes the move back.

**Details** holds what you know of a hotel: whether it is booked and for which
nights, check-in times, phone, link, price and a note. It says right away
whether the booking suits the nights of the trip and whether you arrive in time.
**Paste booking text** reads these details from a confirmation, in any of the
seven languages. The text is read on your device and not kept. Look at what was
found, untick what is wrong, choose **Use these details**, then **Save**. If you close the details
without saving, what you typed is still there next time, and **Not saved yet** stands above **Save**.

Not sure yet? **Add an alternative**, then **Compare** shows the hotels beside
each other, and **Take this one** swaps them. Closing any of these leads back to the details.

## Pack, pay and keep links for a trip

All three are in the menu of the trip (three dots at the top).

**Packing list**: tick what is packed. **+** beside a group adds to it, one item after the other;
**New group** at the end starts another one. Tap an item to change, move or remove it; the
pencil beside a group renames it. While the list is empty, **Start with a short list** gives it
twelve items, and **Take over from another trip** copies the list of a trip you choose, with
every tick off. You can tick without a network, too.

**Costs** has a line for each hotel, one for fuel, and those you add yourself, such as a
ferry or a toll. Each can have what is planned and what is paid; tap a line to change it.

- A hotel's planned cost is the **Price for all nights** in its **Details**.
- Fuel is worked out once you have entered use and price under **Fuel use, price and
  people** and the trip has a route.
- With more than one person, the sums also say what each pays.
- Each currency has a sum of its own; nothing is converted.

**Papers and links** holds a name and a web address for each booking, ticket or document.
Only `https://` addresses are taken. BikeBuddy stores no files.

## Select and delete several at once

Click **Select** (the checklist icon) above the list, or hold an entry on a phone. A bar takes the place of
the tabs: it says how many are selected, and has a button to add them to a collection, one to make a
trip of plans, and the bin. With a mouse, **Shift** ticks everything from the last click to this one, and **Ctrl+A**
(**Cmd+A**) all that the list shows. Beside a map, ticked plans lie on it together in place of your tours, each in its
own colour and with the number in its row, so that you can compare them. For several, a question names them before they go; a single one goes at
once. Either way you can undo it. The cross, **Back** or **Escape** ends the selection without deleting anything, and the tabs
are back, with the word you had searched for.

## Run BikeBuddy as its admin

If you run BikeBuddy, [make yourself the admin](../reference/configuration.md#the-admin).
Your account then has the button **Riders and limits**, which opens a page with
its own address (`#/admin`). Everybody else only finds a notice there. The page shows
nothing of anybody's rides, photos or email address.

- **Limits**: set how many riders there may be and how much space each has, then
  press **Save limits**. Lowering a limit removes nobody and deletes nothing;
  whoever is above it only cannot upload more.
- **Pause new riders**: nobody new can join until you switch it off. Riders who
  have an account keep it.
- **Riders**: name, joining date and used space of each rider, whoever uses the most
  first. **More space** gives one rider 5 GB. You always have that much yourself.

If you changed the limits on another device meanwhile, BikeBuddy says so and shows
the current ones, so that you can check and save again.
