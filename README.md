# Parcelwise Courier · live delivery tracking (concept app)

![CI](https://github.com/Taje-P-A-Thomas/dashr-delivery/actions/workflows/ci.yml/badge.svg)

The courier and tracking app for Parcelwise, Taje Thomas's concept courier brand. It was called Dashr until December 2026.

Live web version: https://parcelwise-courier.vercel.app

A full-stack, three-sided delivery app for **Android, iPhone and web** from one React Native codebase: customers order and watch the courier move on a live map, couriers claim jobs from a shared job board and navigate pickup to drop-off, and dispatchers see every live job and reassign it. Orders, prices, courier locations and earnings live in Postgres behind Vercel functions; with no connection the app keeps working on the phone.
Concept project. Designed and Developed by Tajé Pierre André Thomas. Merchants, couriers and orders are made up; the map, GPS and routing maths are real. Sample data is set in Kingston, Jamaica.

## Screenshots

From the live web version, December 2026.

| Customer | Live tracking |
|---|---|
| ![Customer home: order food, parcels or groceries and see the live order](docs/screenshots/customer.jpg) | ![Live tracking: the courier on the map with route, ETA and steps](docs/screenshots/tracking.jpg) |
| Customer home: order food, parcels or groceries and see the live order | Live tracking: the courier on the map with route, ETA and steps |

| Sign in | Courier |
|---|---|
| ![Sign in to sync, or try the demo customer, courier or dispatcher](docs/screenshots/sign-in.jpg) | ![Courier screen: earnings today and Go online](docs/screenshots/courier-map.jpg) |
| Sign in to sync, or try the demo customer, courier or dispatcher | Courier screen: earnings today and Go online |

| Dispatcher |
|---|
| ![Dispatcher screen (demo): waiting, moving and delivered today](docs/screenshots/dispatch.jpg) |
| Dispatcher screen (demo): waiting, moving and delivered today |

On a phone:

| Customer tracking | Courier request | Courier navigation |
|---|---|---|
| ![Track](docs/screenshots/04-track-way.png) | ![Offer](docs/screenshots/06-courier-offer.png) | ![Navigate](docs/screenshots/07-courier-nav.png) |

## Features
**Full stack (Dec 2026)**
- **Accounts:** email and password sign-up and sign-in (customer or courier), one-tap demo customer, demo courier and demo dispatcher, sign out. Passwords are hashed with scrypt and a per-user salt; sessions are random tokens of which the server keeps only a SHA-256 hash, for 30 days. Sign-in is limited to 10 tries per network per 10 minutes.
- **Server-priced orders:** the delivery fee is worked out on the server from the route (a start fee by kind plus a rate per kilometre for each leg); the price the app shows comes from the same code, but the server never trusts a price sent to it. Tips are fixed choices, and a customer can have three deliveries on the go.
- **Courier job board:** open orders any signed-in courier can claim. Claiming is atomic (one `UPDATE … WHERE status = 'placed'` plus a unique index that allows one live job per courier), so two couriers can never take the same job. Status updates go picked up → on the way (set by the server when the courier leaves the store) → delivered, which needs a proof-of-delivery note. Couriers can hand back a job they haven't collected.
- **Live tracking from the server:** the courier's phone sends its position every 2 seconds; the customer's tracking screen polls for the latest one and keeps the same live map. An order no courier claims within 20 seconds goes to one of three demo couriers, whose position the server (and the phone, between polls) works out from the time since they took the job.
- **Order history** for customers and couriers, 20 at a time, plus today's earnings and tips for couriers, and ratings that feed each courier's average.
- **Dispatcher view:** every live job with its status, courier and auto-dispatch countdown; reassign to any courier (a demo courier carries on from where the job is), put a job back on the board, or cancel it. The demo dispatcher is sandboxed to demo orders.
- **Works offline:** if the server can't be reached (or you're signed out), everything runs on the phone as before and the screen says "Offline: saved on this phone".
- **Colour with meaning:** one cyan for every next step, green to confirm and for delivered, amber for waiting, red only for cancel and errors, slate for secondary actions; every pair meets WCAG AA, and every tap target is at least 44 points.

**App**
- **Maps and reloads:** free OpenStreetMap tiles (no key, no watermark), dark-styled to match the app; an order survives a reload or app restart and catches up on the time the app was closed.
- **Design:** Squared-off utility style with a new parcel-and-route logo. New app icon, splash screen and web icon to match (Dec 2026).
- **Motion:** screens slide in, lists and cards ease in one after another, and buttons spring under your finger.
- **Accessibility:** every text colour meets WCAG AA contrast, every input, switch and photo has a label a screen reader can read, tap targets are at least 44 points, and no text is smaller than 11 points. Checked with axe-core during development.
**Customer**
- Order food, groceries or a parcel in one tap, priced from the route
- Live map: courier marker glides along the route and turns with the road, remaining route highlighted (amber to the store, cyan to you)
- ETA and distance that count down, a 4-step progress tracker, courier card with vehicle, plate and rating
- Push notifications at each stage (courier assigned, picked up, arrived) plus haptics
- See the courier's proof-of-delivery note and rate them; history is saved to your account (or on the phone when signed out)

**Courier**
- Go online/offline; signed in, a live job board to claim from (with each job's payout and drop-off distance), signed out, simulated requests with a 20-second countdown
- Turn-by-turn style flow: head to pickup → collect (checklist) → deliver → complete, with earnings and tips for the day
- Real GPS: your phone's position is shown as the blue dot (expo-location), recenter button
- Auto-drive demo mode moves the courier for you; switch it off to step through manually

## Tech
| Layer | Choice |
|---|---|
| App | React Native 0.88, Expo SDK 58, TypeScript (strict) |
| Navigation | Expo Router (file-based) |
| Map | Leaflet 1.9 inlined into a WebView (native) / iframe (web) with CARTO dark tiles from OpenStreetMap. No Google Maps API key, works in Expo Go, APKs and the browser |
| Location | expo-location (`watchPositionAsync`) |
| Simulation | `DeliveryProvider`: a 4 Hz engine that moves couriers along polylines (haversine distance, bearing, interpolation in `lib/geo.ts`) |
| Native APIs | expo-notifications, expo-haptics |
| Server | Vercel functions in `api/` (TypeScript, web `Request`/`Response`), shared logic in `server/` |
| Database | Postgres (free Neon on Vercel) through `pg`; schema and seed created on first use |
| Storage on the phone | AsyncStorage (session, offline orders and earnings) |
| Builds | GitHub Actions APK workflow, EAS profiles, static web export (Vercel) |

## Architecture
```
 Phone / browser (Expo app)                     Vercel                         Neon Postgres
 ───────────────────────────                    ──────                         ─────────────
 Screens ─ useCustomerOrders / useRemoteCourier ─ fetch (Bearer token, 9 s) ─►  api/*.ts ─► server/*.ts ─► users, sessions,
    │                     └─ polling: tracking 2 s, board 3 s, dispatch 4 s       (prices, rules,          services, orders,
    │                                                                              ownership checks)        courier_pings,
    │  offline / signed out                                                                                 auth_rate_hits
    ▼
 DeliveryProvider (on-device simulation, AsyncStorage)
    ▼
 LiveMap (state in) ──► WebView/iframe running Leaflet
```
- `src/lib/api.ts` calls the same origin on the web and https://parcelwise-courier.vercel.app on phones. A network error, a timeout or a 503 (no database) puts the app in on-device mode.
- `src/lib/pricing.ts`, `progress.ts`, `places.ts` and `geo.ts` are pure and shared: the server imports them to price orders and move demo couriers, the app to show the same numbers.
- The map is still a pure "state in" component; server positions feed it exactly like the simulator does.

## Data model
| Table | What it holds |
|---|---|
| `users` | email (unique), name, role (`customer`, `courier`, `admin`), scrypt hash and salt, `is_demo`, courier vehicle, plate and starting rating |
| `sessions` | SHA-256 of each session token, user, expiry (30 days; 1 day for demo accounts) |
| `auth_rate_hits` | sign-in, sign-up and demo attempts per hashed network address per 10-minute window |
| `services` | the catalogue (seeded from `src/lib/places.ts`): kind, merchant, items, both route legs, suggested tip |
| `orders` | customer, service, courier, status, mode (`live` courier or `bot` demo courier), fee, tip, total, courier payout, distance, note, proof note, rating, timestamps. Checks: total = fee + tip, a delivered order has a proof note, an assigned order has a courier; partial unique index: one live job per courier |
| `courier_pings` | order, courier, latitude, longitude, heading, metres along the route, time (the newest 200 per order are kept) |

## API
All replies are JSON; errors are `{ error, message, fields? }` with a message the app shows as is.
| Route | What it does |
|---|---|
| `GET /api/health` | 200 when the database answers, 503 when it isn't set up |
| `GET /api/auth` | the signed-in user |
| `POST /api/auth` | `action`: `signup` (email, password, name, role), `signin`, `demo` (role), `signout` |
| `GET /api/catalogue` | what can be ordered, with the server's fee |
| `GET /api/orders?before=` | your orders (customer) or jobs (courier), newest first, 20 a page |
| `POST /api/orders` | place an order: `serviceId`, optional `tip`, `note` |
| `GET /api/order?id=` | one order with the courier and their latest position (tracking polls this) |
| `POST /api/order` | `cancel` (until claimed) or `rate` (1 to 5, once delivered) |
| `GET /api/jobs` | courier: open jobs, your live job, today's earnings |
| `POST /api/jobs` | courier: `claim`, `status` (`picked_up`, `on_the_way`, `delivered` + `proofNote`), `ping`, `release` |
| `GET /api/dispatch` | dispatcher: live jobs, couriers with their load, today's counts |
| `POST /api/dispatch` | dispatcher: `reassign` (`courierId`, or `null` for the board), `cancel` |

## Environment variables
| Name | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | Vercel (set), local | Postgres connection string. Without it the API answers 503 and the app runs on the phone |
| `ADMIN_EMAILS` | Vercel, optional | comma-separated emails that become dispatchers when they sign up |
| `TEST_DATABASE_URL` | local, CI | Postgres for the server tests; they are skipped when it's missing |

See `.env.example`.

## Run it
```bash
npm install
npx expo start          # scan the QR code with Expo Go (phones use the live API)
npx expo start --web    # web dev server; with no API there, the app runs on the device
```
With the API and a local Postgres:
```bash
createdb parcelwise
npm run build:web
DATABASE_URL=postgres://postgres:postgres@localhost:5432/parcelwise npm run dev:server   # http://localhost:3000
```
`scripts/dev-server.mjs` serves `dist/` and runs the `api/` functions the way Vercel does; the tables and demo accounts are created on the first request.
The map tiles load from the internet; with no connection the map shows a grid and the routes still draw.

## Installable builds
- **Android APK**: built automatically by `.github/workflows/android-apk.yml` on every push to `main`, attached to the `latest-apk` release.
- EAS: `npx eas-cli@latest build -p android --profile preview` (APK) or `-p ios` (Apple Developer account needed).

## Layout
```
api/                            Vercel functions: auth, catalogue, orders, order, jobs, dispatch, health
server/                         db pool, schema + seed, auth, orders, courier, dispatch, demo couriers, demo tidying
src/app/index.tsx               choose customer, courier (or dispatcher), account
src/app/account.tsx             sign in, create account, one-tap demo accounts
src/app/customer/               home (order, live, history), track/[id] (phone or server order)
src/app/courier/index.tsx       online, job board or simulated requests, navigation, proof of delivery, earnings
src/app/dispatch.tsx            dispatcher board
src/components/                 buttons, mode banner, state views, map, track/, courier/, dispatch/
src/lib/                        api client, session, polling, pricing, progress, geo, places, simulation store
scripts/build-leaflet.js        inlines Leaflet so no CDN is needed
scripts/dev-server.mjs          local stand-in for Vercel (static files + api/)
tests/                          unit tests; tests/server runs the real api/ handlers against Postgres
```

## Try it on any phone

Anyone can use the web version on an iPhone or Android phone, with nothing to install: open https://parcelwise-courier.vercel.app in Safari or Chrome, then tap **Share > Add to Home Screen** (iPhone) or **Install app** (Android). It then opens full screen from its own icon, like an installed app.

On Android you can also install the real app: download it from https://taje-app-downloads.vercel.app, open the file and tap **Install**.

## Expo Go on your own phones, with no computer running

`.github/workflows/expo-go.yml` publishes the app to your Expo account on every push to `main`, for Android and iPhone. It needs one repository secret, `EXPO_TOKEN`, an access token made at expo.dev under **Account settings > Access tokens**. Until that secret exists, the workflow does nothing.

After a run, open its summary on the **Actions** tab and scan the code for your phone with Expo Go (Android) or the Camera app (iPhone). Expo Go has to be signed in to the same Expo account, because since May 2026 it only opens your own projects.

## On an iPhone

The app is built for iOS as well as Android (bundle id in `app.json`). There is no Mac needed for either route.

**1. Free, for trying it out: Expo Go**

1. Install **Expo Go** from the App Store on the iPhone.
2. On a computer with Node.js, on the same Wi-Fi as the phone:
   ```bash
   npm ci
   npx expo start
   ```
3. On a physical iPhone, Expo Go only opens projects from the Expo account it is signed in to. So sign in to Expo Go with your Expo account, and run `npx expo login` with the same account on the computer before `npx expo start`.
4. Scan the QR code with the iPhone camera. The app opens in Expo Go and runs while the computer is on.

Expo Go is for the developer's own testing: it can't share the app with other people.

**2. A real installable iPhone app: EAS Build**

This needs a free Expo account and an Apple Developer Program membership (US$99 a year). Expo's free plan includes 15 iOS builds a month, built in Expo's cloud.

```bash
npm install -g eas-cli
eas login
eas init
eas device:create        # register the iPhone for test installs
eas build -p ios --profile preview
```

`eas build` asks you to sign in to your Apple developer account and creates the certificates. When the build finishes, open its link on the iPhone to install. For TestFlight or the App Store, use `--profile production` and then `eas submit -p ios`.

## Checks
`npm test` runs the unit tests and, when `TEST_DATABASE_URL` is set, the server tests (accounts, rate limits, pricing, two couriers claiming at once, ownership, the full delivery flow, demo couriers, dispatch and its sandbox), each file in its own schema. `npm run lint` and `npm run format:check` run ESLint and Prettier, and `npm run typecheck` runs TypeScript.
GitHub Actions runs all four on every push to main with a Postgres 16 service, so the server tests run there too (the CI badge above).

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm test
```

## Licence

All rights reserved. Copyright (c) 2026 Tajé Pierre André Thomas. The code is published so people can read it; copying, modifying, distributing or using it needs his written permission. See [LICENSE](LICENSE).
