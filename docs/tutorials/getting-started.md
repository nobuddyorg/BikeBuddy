# Tutorial: Getting started locally

By the end you'll have BikeBuddy running on your machine and your first GPX tour
on the map. No Azure account needed — everything runs against local emulators.

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop) (runs the Cosmos DB emulator) — **must be running**
- macOS with [Homebrew](https://brew.sh) (the setup script uses it)

## 1. Install the toolchain

```bash
./buddy.sh development setup
```

This interactively installs Node 24, Azure Functions Core Tools v4, Azurite,
the SWA CLI, OpenTofu, `prek`, the npm dependencies of `functions/`,
`frontend/` and `e2e/`, and Playwright's Chromium, pulls the Cosmos emulator
image, and copies the config templates. The defaults run in **no-auth mode** (`SKIP_AUTH=true`,
`devMode`), so you can skip filling in any secrets for now.

## 2. Start the stack

```bash
./buddy.sh development start-all
```

It brings everything up and opens the app at <http://localhost:4280>:

- **App** (SWA CLI proxy) — `http://localhost:4280`
- **Functions API** — `http://localhost:7071/api`
- **Cosmos DB** emulator — `http://localhost:8081` (explorer `http://localhost:1234`)
- **Blob storage** — Azurite

## 3. Upload your first tour

1. The app auto-signs-in as a local dev user.
2. Click **+**, then **Upload GPX**, drop a `.gpx` file and give it a name.
3. It appears in the list and as a route on the map. Click it to focus, add
   photos, or edit it.

![Upload modal with a tour name and a .gpx file ready to upload](../assets/screenshots/upload-tour.png)

## Next steps

- Day-to-day usage → [User guide](../how-to/user-guide.md)
- Run your own copy on the internet → [Host your own copy](../how-to/host-your-own.md)
- Work on the code, auth, or deploys → [Developer guide](../how-to/developer-guide.md)
