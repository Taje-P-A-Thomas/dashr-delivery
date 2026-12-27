# Parcelwise Courier · live delivery tracking (concept app)

![CI](https://github.com/Taje-P-A-Thomas/dashr-delivery/actions/workflows/ci.yml/badge.svg)

The courier and tracking app for Parcelwise, Taje Thomas's concept courier brand. It was called Dashr until December 2026.

Live web version: https://parcelwise-courier.vercel.app

A two-sided delivery app for **Android, iPhone and web** from one React Native codebase: customers watch their order move on a live map, couriers accept jobs and navigate pickup to drop-off.
Concept project by **Taje Thomas**. Merchants, couriers and orders are made up; the map, GPS and routing maths are real. Sample data is set in Kingston, Jamaica.

| Customer tracking | Courier request | Courier navigation |
|---|---|---|
| ![Track](docs/screenshots/04-track-way.png) | ![Offer](docs/screenshots/06-courier-offer.png) | ![Navigate](docs/screenshots/07-courier-nav.png) |

## Features
- **Maps and reloads:** free OpenStreetMap tiles (no key, no watermark), dark-styled to match the app; an order survives a reload or app restart and catches up on the time the app was closed.
- **Design:** Squared-off utility style with a new parcel-and-route logo. New app icon, splash screen and web icon to match (Dec 2026).
- **Motion:** screens slide in, lists and cards ease in one after another, and buttons spring under your finger.
- **Accessibility:** every text colour meets WCAG AA contrast, every input, switch and photo has a label a screen reader can read, tap targets are at least 32 points, and no text is smaller than 11 points. Checked with axe-core during development.
**Customer**
- Order food, groceries or a parcel in one tap
- Live map: courier marker glides along the route and turns with the road, remaining route highlighted (amber to the store, cyan to you)
- ETA and distance that count down, a 4-step progress tracker, courier card with vehicle, plate and rating
- Push notifications at each stage (courier assigned, picked up, arrived) plus haptics
- Confirm delivery and rate the courier; history is saved on the device

**Courier**
- Go online/offline, incoming job requests with a 20-second countdown, payout, distance and both stops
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
| Storage | AsyncStorage (order history, earnings) |
| Builds | GitHub Actions APK workflow, EAS profiles, static web export (Vercel) |

## Architecture
```
Screens (customer/*, courier/*)
   │ useDelivery()
   ▼
DeliveryProvider ── tick every 250 ms ──► order & courier state machines
   │                                      placed → to_pickup → at_pickup → on_the_way → arrived → delivered
   ▼
LiveMap (state in, JSON out)  ──►  WebView/iframe running Leaflet
   routes · markers · fit · recenter     window.__apply(state)
```
The map is a pure "state in" component, so swapping the simulator for a real backend (WebSocket courier positions, a routing API) changes only the provider.

## Run it
```bash
npm install
npx expo start          # scan the QR code with Expo Go
npx expo start --web
```
The map tiles load from the internet; with no connection the map shows a grid and the routes still draw.

## Installable builds
- **Android APK**: built automatically by `.github/workflows/android-apk.yml` on every push to `main`, attached to the `latest-apk` release.
- EAS: `npx eas-cli@latest build -p android --profile preview` (APK) or `-p ios` (Apple Developer account needed).

## Layout
```
src/app/index.tsx               choose customer or courier
src/app/customer/               home, track/[id]
src/app/courier/index.tsx       online, requests, navigation, earnings
src/components/LiveMap*.tsx     Leaflet bridge (native + web)
src/lib/                        geo maths, simulation store, places, notifications
scripts/build-leaflet.js        inlines Leaflet so no CDN is needed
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
`npm test` runs the unit tests, `npm run lint` and `npm run format:check` run ESLint and Prettier, and `npm run typecheck` runs TypeScript.
GitHub Actions runs all four on every push to main (the CI badge above).

## Licence

All rights reserved. Copyright (c) 2026 Tajé Pierre André Thomas. The code is published so people can read it; copying, modifying, distributing or using it needs his written permission. See [LICENSE](LICENSE).
