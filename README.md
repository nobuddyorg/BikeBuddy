# BikeBuddy

BikeBuddy – Your ride, your routes, your memories. Upload GPX tours from any ride (cycling or motorcycling), visualize them as routes on the map, attach photos, and plan motorbike routes and trips of several days, with their weather, to ride and to look back on.

[![JavaScript](https://img.shields.io/badge/frontend-vanilla%20JavaScript-F7DF1E?logo=javascript&logoColor=black)](https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/explanation/design-decisions.md#no-frontend-framework)
[![Leaflet](https://img.shields.io/badge/map-Leaflet-199900?logo=leaflet&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/frontend/src/vendor/.leaflet-source)
[![OpenStreetMap](https://img.shields.io/badge/map%20data-OpenStreetMap-7EBC6F?logo=openstreetmap&logoColor=white)](https://www.openstreetmap.org/copyright)
[![GitHub Pages](https://img.shields.io/badge/hosting-GitHub%20Pages-blue?logo=github)](https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/reference/architecture.md)
[![Node.js](https://img.shields.io/badge/node-%3E%3D24-brightgreen?logo=nodedotjs&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/package.json)
[![Azure Functions](https://img.shields.io/badge/API-Azure%20Functions%20v4-0062AD?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyBmaWxsPSJ3aGl0ZSIgcm9sZT0iaW1nIiB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI%2BPHRpdGxlPk1pY3Jvc29mdCBBenVyZTwvdGl0bGU%2BPHBhdGggZD0iTTIyLjM3OSAyMy4zNDNhMS42MiAxLjYyIDAgMCAwIDEuNTM2LTIuMTR2LjAwMkwxNy4zNSAxLjc2QTEuNjIgMS42MiAwIDAgMCAxNS44MTYuNjU3SDguMTg0QTEuNjIgMS42MiAwIDAgMCA2LjY1IDEuNzZMLjA4NiAyMS4yMDRhMS42MiAxLjYyIDAgMCAwIDEuNTM2IDIuMTM5aDQuNzQxYTEuNjIgMS42MiAwIDAgMCAxLjUzNS0xLjEwM2wuOTc3LTIuODkyIDQuOTQ3IDMuNjc1Yy4yOC4yMDguNjE4LjMyLjk2Ni4zMm0tMy4wODQtMTIuNTMxIDMuNjI0IDEwLjczOWEuNTQuNTQgMCAwIDEtLjUxLjcxM3YtLjAwMWgtLjAzYS41NC41NCAwIDAgMS0uMzIyLS4xMDZsLTkuMjg3LTYuOWg0Ljg1M202LjMxMyA3LjAwNmMuMTE2LS4zMjYuMTMtLjY5NC4wMDctMS4wNThMOS43OSAxLjc2YTEuNzIyIDEuNzIyIDAgMCAwLS4wMDctLjAyaDYuMDM0YS41NC41NCAwIDAgMSAuNTEyLjM2Nmw2LjU2MiAxOS40NDVhLjU0LjU0IDAgMCAxLS4zMzguNjg0Ii8%2BPC9zdmc%2B)](https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/reference/architecture.md)
[![Zod](https://img.shields.io/badge/validation-Zod-408AFF?logo=zod&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/src/lib/validation.js)
[![sharp](https://img.shields.io/badge/images-sharp-99CC00?logo=sharp&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/src/lib/resizeImage.js)
[![Cosmos DB](https://img.shields.io/badge/database-Cosmos%20DB%20Serverless-0078D4)](https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/explanation/design-decisions.md#cosmos-partitioning--payload-hygiene)
[![Blob Storage](https://img.shields.io/badge/storage-Azure%20Blob%20Storage-0078D4)](https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/explanation/design-decisions.md#images)
[![Entra External ID](https://img.shields.io/badge/auth-Entra%20External%20ID-0078D4)](https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/explanation/design-decisions.md#microsoft-entra-external-id-not-b2c)
[![Azure](https://img.shields.io/badge/cloud-Azure-0078D4?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyBmaWxsPSJ3aGl0ZSIgcm9sZT0iaW1nIiB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI%2BPHRpdGxlPk1pY3Jvc29mdCBBenVyZTwvdGl0bGU%2BPHBhdGggZD0iTTIyLjM3OSAyMy4zNDNhMS42MiAxLjYyIDAgMCAwIDEuNTM2LTIuMTR2LjAwMkwxNy4zNSAxLjc2QTEuNjIgMS42MiAwIDAgMCAxNS44MTYuNjU3SDguMTg0QTEuNjIgMS42MiAwIDAgMCA2LjY1IDEuNzZMLjA4NiAyMS4yMDRhMS42MiAxLjYyIDAgMCAwIDEuNTM2IDIuMTM5aDQuNzQxYTEuNjIgMS42MiAwIDAgMCAxLjUzNS0xLjEwM2wuOTc3LTIuODkyIDQuOTQ3IDMuNjc1Yy4yOC4yMDguNjE4LjMyLjk2Ni4zMm0tMy4wODQtMTIuNTMxIDMuNjI0IDEwLjczOWEuNTQuNTQgMCAwIDEtLjUxLjcxM3YtLjAwMWgtLjAzYS41NC41NCAwIDAgMS0uMzIyLS4xMDZsLTkuMjg3LTYuOWg0Ljg1M202LjMxMyA3LjAwNmMuMTE2LS4zMjYuMTMtLjY5NC4wMDctMS4wNThMOS43OSAxLjc2YTEuNzIyIDEuNzIyIDAgMCAwLS4wMDctLjAyaDYuMDM0YS41NC41NCAwIDAgMSAuNTEyLjM2Nmw2LjU2MiAxOS40NDVhLjU0LjU0IDAgMCAxLS4zMzguNjg0Ii8%2BPC9zdmc%2B)](https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/how-to/infrastructure.md)
[![OpenTofu](https://img.shields.io/badge/infrastructure-OpenTofu-844FBA?logo=opentofu&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/tree/main/infrastructure)
[![Docker](https://img.shields.io/badge/local%20stack-Docker-2496ED?logo=docker&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/how-to/developer-guide.md#local-development)
[![GitHub Actions](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/tree/main/.github/workflows)
[![ESLint](https://img.shields.io/badge/lint-ESLint-4B32C3?logo=eslint&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/eslint.config.js)
[![Prettier](https://img.shields.io/badge/format-Prettier-F7B93E?logo=prettier&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/.prettierrc.json)
[![SonarJS](https://img.shields.io/badge/code%20smells-SonarJS-4E9BCD?logo=sonar&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/eslint.config.js)
[![TypeScript check](https://img.shields.io/badge/types-tsc%20checkJs-3178C6?logo=typescript&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/tsconfig.json)
[![markdownlint](https://img.shields.io/badge/docs-markdownlint-000000?logo=markdown&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.markdownlint-cli2.jsonc)
[![typos](https://img.shields.io/badge/spelling-typos-2F6DB5)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.typos.toml)
[![EditorConfig](https://img.shields.io/badge/style-EditorConfig-FEFEFE?logo=editorconfig&logoColor=black)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.editorconfig)
[![actionlint](https://img.shields.io/badge/workflows-actionlint-2088FF?logo=githubactions&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.pre-commit-config.yaml)
[![TFLint](https://img.shields.io/badge/IaC%20lint-TFLint-844FBA?logo=opentofu&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.tflint.hcl)
[![prek](https://img.shields.io/badge/hooks-prek-brightgreen)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.pre-commit-config.yaml)
[![dependency-cruiser](https://img.shields.io/badge/architecture-dependency--cruiser-orange)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.dependency-cruiser.cjs)
[![Knip](https://img.shields.io/badge/dead%20code-Knip-000000?logo=knip&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/knip.jsonc)
[![gitleaks](https://img.shields.io/badge/secrets-gitleaks-C0392B)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.gitleaks.toml)
[![zizmor](https://img.shields.io/badge/GH%20Actions-zizmor-blueviolet)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.github/zizmor.yml)
[![Opengrep](https://img.shields.io/badge/SAST-Opengrep-blue?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB2aWV3Qm94PSI4MCA2MTAgNjIgNTciIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgZmlsbD0ibm9uZSI%2BPHBhdGggZD0iTTExNyA2MTguOUMxMTEuNCA2MjQuOSAxMTAuNiA2MzQuNSAxMTAuOSA2MzguNkg5OC4zQzk4LjggNjI2LjEgMTAzLjIgNjE5LjkgMTA1LjMgNjE4LjNDMTA2LjIgNjE3LjUgMTA4LjYgNjE2IDExMS4zIDYxNkMxMTQgNjE2IDExNi4yIDYxOCAxMTcgNjE4LjlaTTExNyA2MTguOUMxMjIuNSA2MjQuOSAxMjMuMyA2MzQuNSAxMjMuMSA2MzguNkgxMzUuNkMxMzUuMSA2MjYuMSAxMzAuOCA2MTkuOSAxMjguNyA2MTguM0MxMjcuOCA2MTcuNSAxMjUuNCA2MTYgMTIyLjYgNjE2QzExOS45IDYxNiAxMTcuNyA2MTggMTE3IDYxOC45Wk0xMDQuNyA2NTguM0M5OS4xIDY1Mi4zIDk4LjMgNjQyLjcgOTguNiA2MzguN0g4NkM4Ni41IDY1MS4xIDkwLjkgNjU3LjQgOTMgNjU4LjlDOTMuOSA2NTkuNyA5Ni4zIDY2MS4yIDk5IDY2MS4yQzEwMS43IDY2MS4yIDEwMy45IDY1OS4zIDEwNC43IDY1OC4zWk0xMDQuNyA2NTguM0MxMTAuMiA2NTIuMyAxMTEgNjQyLjcgMTEwLjggNjM4LjdIMTIzLjNDMTIyLjggNjUxLjEgMTE4LjUgNjU3LjQgMTE2LjQgNjU4LjlDMTE1LjUgNjU5LjcgMTEzIDY2MS4yIDExMC4zIDY2MS4yQzEwNy42IDY2MS4yIDEwNS40IDY1OS4zIDEwNC43IDY1OC4zWiIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLXdpZHRoPSIzLjUiLz48L3N2Zz4%3D)](https://github.com/nobuddyorg/BikeBuddy/security/code-scanning?query=tool%3A%22Opengrep+OSS%22)
[![CodeQL](https://img.shields.io/badge/security-CodeQL-blue?logo=github)](https://github.com/nobuddyorg/BikeBuddy/security/code-scanning?query=tool%3ACodeQL)
[![Trivy](https://img.shields.io/badge/IaC%20misconfig-Trivy-1904DA?logo=trivy&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/security/code-scanning?query=tool%3ATrivy)
[![OWASP ZAP](https://img.shields.io/badge/DAST-OWASP%20ZAP-FFC933?logo=owasp&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/tree/main/.zap)
[![lockfile-lint](https://img.shields.io/badge/supply%20chain-lockfile--lint-CB3837?logo=npm&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/.pre-commit-config.yaml)
[![Vitest](https://img.shields.io/badge/unit-Vitest-6E9F18?logo=vitest&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/vitest.config.js)
[![Playwright](https://custom-icon-badges.demolab.com/badge/e2e-Playwright-2EAD33?logo=playwright&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/blob/main/e2e/playwright.config.ts)
[![Accessibility](https://img.shields.io/badge/a11y-axe--core-663399?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA1MTIgNTEyIj48IS0tISBGb250IEF3ZXNvbWUgRnJlZSA2LjcuMiBieSBAZm9udGF3ZXNvbWUgLSBodHRwczovL2ZvbnRhd2Vzb21lLmNvbSBMaWNlbnNlIC0gaHR0cHM6Ly9mb250YXdlc29tZS5jb20vbGljZW5zZS9mcmVlIChJY29uczogQ0MgQlkgNC4wLCBGb250czogU0lMIE9GTCAxLjEsIENvZGU6IE1JVCBMaWNlbnNlKSBDb3B5cmlnaHQgMjAyNCBGb250aWNvbnMsIEluYy4gLS0%2BPHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTAgMjU2YTI1NiAyNTYgMCAxIDEgNTEyIDBBMjU2IDI1NiAwIDEgMSAwIDI1NnptMTYxLjUtODYuMWMtMTIuMi01LjItMjYuMyAuNC0zMS41IDEyLjZzLjQgMjYuMyAxMi42IDMxLjVsMTEuOSA1LjFjMTcuMyA3LjQgMzUuMiAxMi45IDUzLjYgMTYuM2wwIDUwLjFjMCA0LjMtLjcgOC42LTIuMSAxMi42bC0yOC43IDg2LjFjLTQuMiAxMi42IDIuNiAyNi4yIDE1LjIgMzAuNHMyNi4yLTIuNiAzMC40LTE1LjJsMjQuNC03My4yYzEuMy0zLjggNC44LTYuNCA4LjgtNi40czcuNiAyLjYgOC44IDYuNGwyNC40IDczLjJjNC4yIDEyLjYgMTcuOCAxOS40IDMwLjQgMTUuMnMxOS40LTE3LjggMTUuMi0zMC40bC0yOC43LTg2LjFjLTEuNC00LjEtMi4xLTguMy0yLjEtMTIuNmwwLTUwLjFjMTguNC0zLjUgMzYuMy04LjkgNTMuNi0xNi4zbDExLjktNS4xYzEyLjItNS4yIDE3LjgtMTkuMyAxMi42LTMxLjVzLTE5LjMtMTcuOC0zMS41LTEyLjZMMzM4LjcgMTc1Yy0yNi4xIDExLjItNTQuMiAxNy04Mi43IDE3cy01Ni41LTUuOC04Mi43LTE3bC0xMS45LTUuMXpNMjU2IDE2MGE0MCA0MCAwIDEgMCAwLTgwIDQwIDQwIDAgMSAwIDAgODB6Ii8%2BPC9zdmc%2B)](https://github.com/nobuddyorg/BikeBuddy/blob/main/e2e/axe.ts)
[![fast-check](https://img.shields.io/badge/property%20tests-fast--check-B5372E)](https://github.com/nobuddyorg/BikeBuddy/blob/main/functions/test/fast-check.setup.js)
[![codecov](https://codecov.io/gh/nobuddyorg/BikeBuddy/graph/badge.svg?token=Kk7defQRUB)](https://codecov.io/gh/nobuddyorg/BikeBuddy)
[![Mutation testing badge](https://img.shields.io/endpoint?style=plastic&url=https%3A%2F%2Fbadge-api.stryker-mutator.io%2Fgithub.com%2Fnobuddyorg%2FBikeBuddy%2Fmain)](https://dashboard.stryker-mutator.io/reports/github.com/nobuddyorg/BikeBuddy/main)
[![Lighthouse CI](https://img.shields.io/badge/performance-Lighthouse%20CI-F44B21?logo=lighthouse&logoColor=white)](https://github.com/nobuddyorg/BikeBuddy/tree/main/e2e/lighthouse)
[![Load test (k6)](https://github.com/nobuddyorg/BikeBuddy/actions/workflows/k6-load-test.yml/badge.svg)](https://github.com/nobuddyorg/BikeBuddy/actions/workflows/k6-load-test.yml)
[![Gate](https://github.com/nobuddyorg/BikeBuddy/actions/workflows/gate.yml/badge.svg)](https://github.com/nobuddyorg/BikeBuddy/actions/workflows/gate.yml)
[![Deploy](https://github.com/nobuddyorg/BikeBuddy/actions/workflows/deploy.yml/badge.svg)](https://github.com/nobuddyorg/BikeBuddy/actions/workflows/deploy.yml)
[![Last commit](https://img.shields.io/github/last-commit/nobuddyorg/BikeBuddy)](https://github.com/nobuddyorg/BikeBuddy/commits/main)
[![License: MIT](https://img.shields.io/github/license/nobuddyorg/BikeBuddy)](LICENSE)

## Features

Live at [nobuddy.org/BikeBuddy](https://nobuddy.org/BikeBuddy/). How to use it: [user guide](docs/how-to/user-guide.md).

- **Your rides on one map:** upload one or many GPX files, search and sort them, and see distance, moving time, climb and yearly statistics.
- **Photos:** attach pictures to a tour; geotagged ones appear on the map where they were taken.
- **Collections:** group the tours of a holiday with the plans you still want to ride, see how much is done, look at them together on the map with their sums, pick the best photos and write something about each day. A rule can fill one by year, month, region, length or name.
- **Multi-day trips:** plan the days with their stops, hotels and rest days from two places, GPX files, saved plans or an AI's answer; move everything by hand, take any change back, and take the trip along as calendar, GPX, road book or file.
- **Help with planning:** let the app draft a route from where you want to go, see how far the tank lasts, find petrol, cafés and passes on the way, have a loop suggested for a rest day, see the roads you know already and public holidays, and keep a packing list, costs and links with the trip.
- **Weather of a trip:** see the forecast for each day at the hour you are there, play the rain of a day on the map, leave when it looks dry, start on the driest date, and hear of roads that are closed at that time.
- **On the road:** open the day you are on, without a network too: your next stop, one tap to your navigation app, straight to the hotel, and a note or photo on the way. Back home, each uploaded ride is offered to its day.
- **Look back:** play a trip, a collection or a whole year on the map, with its records, heights and a slide show, and take it along as a video, photo book, web page or ZIP file, made on your own device.
- **Picture to share:** turn a tour, a collection or a trip into a picture for a story or a post, with your home left out.
- **Motorbike route planner:** pick stops by place search or on the map, drag them into order, limit the motorway kilometres, prefer curvy roads, and close the loop with a round trip.
- **Planned and ridden:** save plans to your account, change them later, download them as GPX, and turn them into tours after the ride.
- **Your data:** export everything or delete your account at any time.
- **Seven languages, light and dark**, on desktop and phone.

## Host your own copy

Accounts and space on nobuddy.org are limited, but the code is free: with a GitHub
and an Azure account you can run BikeBuddy for yourself and your friends, for
about €2 a month. [Host your own copy](docs/how-to/host-your-own.md) goes through
it from the first click to the running site. An admin page then shows you your
riders and lets you limit their number and their space.

## Quickstart

All helper scripts run through a single entry point, `./buddy.sh <group> <command>`
(`./buddy.sh --help` lists everything):

```bash
./buddy.sh development setup       # one-time: install tools + config templates (Docker must be running)
./buddy.sh development start-all   # start the full local stack → http://localhost:4280
```

## Documentation

Full docs live in [`docs/`](docs/README.md), organised by [Diátaxis](https://diataxis.fr):

- **Tutorial** — [Getting started](docs/tutorials/getting-started.md)
- **How-to** — [User guide](docs/how-to/user-guide.md) · [Host your own copy](docs/how-to/host-your-own.md) · [Developer guide](docs/how-to/developer-guide.md) · [Infrastructure](docs/how-to/infrastructure.md) · [Add a language](docs/how-to/adding-a-language.md) · [Load testing](docs/how-to/load-testing.md)
- **Reference** — [Architecture](docs/reference/architecture.md) · [Configuration](docs/reference/configuration.md) · [Testing](docs/reference/testing.md)
- **Explanation** — [Design decisions](docs/explanation/design-decisions.md) · [Security](docs/explanation/security.md) · [Cost report](docs/cost-report.md)

Development conventions: [Contributing guide](CONTRIBUTING.md); for AI assistants, [CLAUDE.md](CLAUDE.md).

## Contributing

BikeBuddy is a personal hobby project and doesn't accept outside pull requests,
issues or feature requests; they are closed without review. Want to change
something? Fork it: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE): use it, change it, host it, and keep the license text. The parts
other people made (Leaflet, MSAL, the Archivo font, some icons) allow the same;
their notices are in [third-party-notices.txt](frontend/src/third-party-notices.txt).
Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
[Weather data by Open-Meteo.com](https://open-meteo.com/), rain pictures by the
[Deutscher Wetterdienst](https://www.dwd.de/).

## Screenshots

The rides, trips, hotels, photos and the weather in these pictures are made up.

![A trip of five days with its hotels, the weather of each day, and a storm warning that offers an earlier start](docs/assets/screenshots/trip.png)

![On a phone: Today with the next stop and the way to the hotel, and the look back on a trip](docs/assets/screenshots/today.png)

![The look back on a trip: its photos, figures and days, each ride in its own colour on the map](docs/assets/screenshots/look-back.png)

![BikeBuddy map view with ride routes and the Planned and Ridden tabs](docs/assets/screenshots/map-overview.png)

![A collection with three ridden tours and a planned one, each in its own colour on the map](docs/assets/screenshots/collection.png)

![Route planner with four stops, the motorway limit, and the planned route on the map](docs/assets/screenshots/plan-route.png)

![On a phone: the tours, the collections and an open collection](docs/assets/screenshots/phone.png)
