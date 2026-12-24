# How-to: Use BikeBuddy

Short, task-focused recipes. There's also an in-app **?** button (top right) with
a quick version of this.

## Sign in

Click **Sign In**. Signing in saves your tours to your account; sign-in runs
through Microsoft, and the account is created on your first sign-in. Before
signing in you can pick the language under the sign-in button. (Locally the app
auto-signs-in as a dev user.)

## Your account

Click your avatar (top right) to open your account. From there you can set a
display name, switch the UI language, export your data, or delete your account
and all its data.

## Upload a tour

1. Click **Upload GPX**.
2. Enter a name (defaults to the file name) and an optional description.
3. Drop or choose a `.gpx` file (max 10 MB) and click **Upload**.

The tour appears in the sidebar and on the map; the view jumps to its route.

To bring in a ride history, drop or choose several `.gpx` files at once. Each
becomes its own tour, named from its file (rename it afterwards), and the
dialog lists every file with its own progress or error. Files that are not GPX
are refused up front; one failure does not stop the rest. If you hit the upload
rate, tour or storage limit, the batch stops and says how many files were not
uploaded; press **Upload** again later to send only those.

## Find a tour

- **Search**: type in the sidebar search box — fuzzy matching on the tour name, and exact
  substrings of the description (the matching part is shown under the row).
- **Sort**: use the dropdown — by date, name, or length, ascending or descending.

## Read the map

- Each tour draws as a line showing where you rode.
- Click a tour to focus it; **Back to all tours** restores every route on the map,
  and **Fit all tours** zooms the map out to all of them. Deleting a tour leaves
  the map where it is.
- **Line style** (top right of the map) sets the colour, width and opacity of
  every route; **Reset to default** brings back the original look.
- Toggle **In view** (top right of the map) to show only the tours visible in
  the current map view — useful once you have tours from many different places
  and want the sidebar list to match what you're looking at.

## Plan a motorbike route

1. Click **Plan a route** in the sidebar.
2. Tap the map to set your start, stops and destination (2 to 10 in all), or
   use **Add map centre**. Drag a stop to move it; ↑ and ✕ in the list reorder
   and remove stops.
3. Turn on **Round trip, back to the start** to add the way home from your last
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
6. Click **Download GPX** and load the file into your satnav.

The route follows every change; a round trip takes a few seconds longer to
find. Riding times do not include traffic. Plans are
not saved: download the ones you want to keep.

## Read a tour's stats

Open a tour (click it) to see its stats in the detail panel: distance,
elevation gain, duration (start to finish) and average speed, plus moving time
(pauses and gaps between GPX segments left out; the average speed uses it),
elevation loss, and the lowest and highest point. A stat the GPX can't give,
such as elevation from a file without heights, shows as **—**; the extra stats
appear only when the tour has them.

## Photos

1. Open a tour (click it) to reveal the detail panel.
2. Drop or choose JPEG/PNG photos to attach them.
3. Click a thumbnail to view it full-size; the ✕ deletes it.

![Tour detail panel showing distance, date, and attached photos](../assets/screenshots/tour-detail.png)

## Photo pins

Toggle **Photo pins** (top right of the map, next to **In view**) to show
geotagged photos where they were taken. Photos taken at the same spot fan out
so each is clickable. Default off.

## Edit or delete a tour

Open a tour, then use **Edit** (name/description) or **Delete Tour** in the
detail panel.

## Select and delete multiple tours

Click **Select** in the sidebar to enter selection mode, check off the tours you
want to remove, then click **Delete** in the selection bar to remove them all at
once. **Cancel** exits selection mode without deleting anything.
