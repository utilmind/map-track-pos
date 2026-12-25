# map-track-pos

[![npm version](https://img.shields.io/npm/v/map-track-pos)](https://www.npmjs.com/package/map-track-pos)
[![jsDelivr hits per month](https://data.jsdelivr.com/v1/package/npm/map-track-pos/badge)](https://www.jsdelivr.com/package/npm/map-track-pos)
[![Leaflet 1.9.4 and 2.0.0-beta.6](https://img.shields.io/badge/Leaflet-1.9.4%20%7C%202.0.0--beta.6-199900)](#requirements)
[![Gzip 3.06 KiB](https://img.shields.io/badge/gzip-3.06%20KiB-00765f)](#local-tests)
[![MIT license](https://img.shields.io/badge/license-MIT-00765f)](./LICENSE)

Share a Leaflet or Mapbox GL JS view through the URL hash and restore the last view from `localStorage`.

[Live demo](https://map-track-pos.utilmind.com/) · [Installation](#installation) · [Quick start](#quick-start) · [API reference](#api-reference) · [Changelog](./CHANGELOG.md)

Pan or zoom the map, then copy the URL. A visitor opening the link can see the same area, including any search filters saved alongside the map by [FormSaver](#sharing-the-hash-with-formsaver).

```text
https://example.com/map/#50.4501,30.5234,12z&category=cafes
```

The map uses the first part of the hash. Everything from the first `&` onward belongs to the application.

## Interactive demo

Try [Leaflet 2](https://map-track-pos.utilmind.com/?engine=leaflet2), [Leaflet 1](https://map-track-pos.utilmind.com/?engine=leaflet) or [Mapbox GL JS](https://map-track-pos.utilmind.com/?engine=mapbox).

To run the demo locally, run these commands from the repository root, then visit [localhost:8000/demo/](http://localhost:8000/demo/).

```sh
npm ci
npm run build
python -m http.server 8000
```

The demo opens with Leaflet 2.0.0-beta.6. Pan the map, switch to Leaflet 1.9.4 or Mapbox GL JS, then copy the link. The URL selects the active tab with `?engine=leaflet2`, `?engine=leaflet` or `?engine=mapbox`. The demo keeps the same center and ground scale. Leaflet's zoom reads one level higher because the engines use different world sizes at zoom zero.

Uncheck **Show #hash** to save the view in `localStorage` under a separate key for each engine. Reload to restore it, or check the box again to share the current view. A link with a map hash takes precedence over local storage.

Select **Center + zoom** to share a fixed zoom level or **Bounds** to fit the saved area on a different screen. The demo detects the format from the first hash segment when you open a link. Switching formats updates the URL without moving the map.

All three tabs use OpenStreetMap raster tiles. The demo uses Mapbox GL JS 1.13.3 with a custom style, so no Mapbox token is required. For static hosting, copy the **contents of `dist/demo/`** to the document root. Upload the assets first and replace `index.html` last. No path edits are needed.

Edit [the HTML template](./demo/index.template.html) and run `npm run build` to regenerate both pages. The local demo uses the bundle in `dist/`. The hosted demo loads the exact package version from jsDelivr and falls back to the adjacent `map-track-pos.js` if the CDN script fails. Local assets use the package version for cache invalidation. The URLs for `demo.js` and `demo.css` also include content hashes so demo updates can ship between releases.

## Requirements

Use a browser with ES2020 support and one of the map libraries listed above. The core has no other runtime dependencies. React is optional. The demo was tested in desktop Chrome at desktop and mobile viewport widths. The Leaflet 2 module example requires native ES modules. The Mapbox tab also requires WebGL.

## Installation

Install [map-track-pos from npm](https://www.npmjs.com/package/map-track-pos), load the [classic script from a CDN](#cdn) or [build a local archive](#local-tests).

### npm or pnpm

Choose one command in your application directory.

```sh
npm install map-track-pos
```

```sh
pnpm add map-track-pos
```

Use the map library already in your app. Leaflet and React are optional peer dependencies. A Mapbox GL JS project can use the core without installing either one.

### CDN

Load your map library first, then add the versioned classic script from jsDelivr.

```html
<script src="https://cdn.jsdelivr.net/npm/map-track-pos@1.1.0/map-track-pos.js"></script>
```

## Quick start

### ES modules

Use the package import in a bundled application. For a browser module without a bundler, serve the readable ES module from `dist/map-track-pos.src.js`.

```js
import { bindViewport } from 'map-track-pos';

// Pass an existing Leaflet or Mapbox GL JS map with an initial view.
const dispose = bindViewport(map, { storageKey: 'city-map' });

// When the app stops using this map:
dispose();
```

`bindViewport` restores a saved view if available and saves changes on `moveend` and `beforeunload`. It accepts `storageKey`, `isCenterZoom` and `noHashline` as described in [Configuration](#configuration). Pass `restore: false` to keep the current camera on attachment. Call the returned function to stop tracking. Removing the map also detaches the listeners.

Importing the module does not access the DOM or change global objects. Call `bindViewport` on the client. Use only one tracker per map. If you prefer the classic API, import `installLeaflet` and call `installLeaflet(Leaflet)` with the Leaflet namespace, or call `installMapbox(mapboxgl)` with the mutable Mapbox default export. The TypeScript declarations cover the exported functions and hook, without augmenting third-party types.

### Mapbox GL JS with an existing map lifecycle

If your app needs the initial camera before the first frame, read it before constructing the map. Save from the app's existing move handler instead of adding a second tracker.

```js
import { restoreMapViewport, trackMapViewport } from 'map-track-pos';

const options = { storageKey: 'city-map', mode: 'bounds', syncHash: true };
const camera = restoreMapViewport({ center: [30.52, 50.45], zoom: 12 }, options);
const map = new mapboxgl.Map({ container: 'map', style, ...camera });
map.on('moveend', () => trackMapViewport(map, options));
```

These functions use Mapbox coordinate order. Choose `'bounds'` or `'center-zoom'` (default). Set `syncHash: false` for storage only. If the preferred source is malformed, this API tries the other enabled source before using the default camera. It registers no listeners.

### React

The optional `map-track-pos/react` entry requires React 16.8 or later. The core package has no React dependency. Pass the actual map instance as a prop or state value. A null map is fine while it loads.

```jsx
'use client';

import { useMapTrackPos } from 'map-track-pos/react';

export function ViewportTracker({ map }) {
    useMapTrackPos(map, { storageKey: 'city-map' });
    return null;
}
```

In a React Leaflet child, obtain the map with `useMap()`. For Mapbox, supply the native Mapbox GL JS instance. The hook attaches in an effect and cleans up when the map or options change or the component unmounts. To let a controlled map own its initial position, set `restore: false`. The hook does not create or remove the map.

### Classic scripts

Load your map library and its CSS first, then load `map-track-pos.js`. The example uses the local build path. This minified build registers with both `window.L` and `window.mapboxgl` when available. It also exposes `window.MapTrackPos`. Replace any old `map-track-pos.min.js` script URL with `map-track-pos.js`.

```html
<div id="map" style="height: 400px"></div>
<script src="./dist/map-track-pos.js"></script>
```

### Leaflet 2 (ES modules)

With the container and plugin script above, load the matching Leaflet stylesheet and module. Pass the imported namespace to `MapTrackPos.installLeaflet()` once before creating maps. This also works alongside a separate Leaflet 1 global.

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@2.0.0-beta.6/dist/leaflet.css">
<script type="module">
    import * as Leaflet from 'https://cdn.jsdelivr.net/npm/leaflet@2.0.0-beta.6/dist/leaflet.js';

    MapTrackPos.installLeaflet(Leaflet);
    const map = new Leaflet.LeafletMap('map').restoreViewport([50.4501, 30.5234, 12], {
        storageKey: 'city-map'
    });

    new Leaflet.TileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
</script>
```

Both Leaflet versions share the same viewport API. With Leaflet 2's classic `leaflet-global.js` build, load the plugin after Leaflet and use `new L.LeafletMap('map')`.

### Leaflet 1.x

Use `restoreViewport()` in place of the initial `setView()`. The array supplies the default latitude, longitude and zoom.

```js
const map = L.map('map').restoreViewport([50.4501, 30.5234, 12], {
    storageKey: 'city-map'
});

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);
```

Leaflet starts tracking automatically on the first call and removes the tracking handlers when you call `map.remove()`. The plugin saves the view on `moveend` and checks it again on `beforeunload`.

Existing Leaflet apps can keep calling `map.restoreViewport(center, zoom, options)`. The plugin accepts `storageName` as an alias for `storageKey` and keeps `map.isViewportRestored` in sync with `map._viewRestored`. See the [upgrade notes](./CHANGELOG.md).

### Mapbox GL JS

Read the initial camera settings before creating the map. Register your own event handlers to save subsequent changes.

```js
mapboxgl.accessToken = 'YOUR_PUBLIC_MAPBOX_TOKEN';

const storageKey = 'city-map-mapbox';
const initialView = mapboxgl.restoreViewport({
    center: [30.5234, 50.4501],
    zoom: 12
}, true, storageKey);

const map = new mapboxgl.Map({
    container: 'map',
    style: 'mapbox://styles/mapbox/streets-v12',
    ...initialView
});

function saveView() {
    mapboxgl.trackViewport(map, true, storageKey);
}

map.on('moveend', saveView);
window.addEventListener('beforeunload', saveView);
```

Mapbox uses `[longitude, latitude]` for the center. The URL always starts with latitude. Leave Mapbox's built-in `hash` option disabled so only one writer updates the URL.

## Configuration

Leaflet takes an options object. To restore once and handle future changes yourself, pass `track: false` on the first call (Leaflet only). The Mapbox helpers take the three settings in the table as positional arguments, in the order shown.

| Setting | Default | Effect |
| --- | --- | --- |
| `isCenterZoom` | `true` | Save the center and zoom. Use `false` to save the visible bounds. Both formats are recognized on restore. |
| `storageKey` | `'map-pos'` | Use a custom key to keep maps on the same origin independent. Pass `false` to disable storage. |
| `noHashline` | `false` | Set to `true` to skip both reading and writing the URL hash. |

```js
// Leaflet: share the view in the URL only.
map.restoreViewport([50.4501, 30.5234, 12], { storageKey: false });

// Leaflet: remember the view locally and leave the URL alone.
map.restoreViewport([50.4501, 30.5234, 12], {
    storageKey: 'private-map',
    noHashline: true
});
```

These are alternative initializations. Calling `restoreViewport()` again on the same Leaflet map does not replace the original tracking handlers.

## URL format

| View | Example hash |
| --- | --- |
| Center and zoom | `#50.4501,30.5234,12z` |
| Mapbox center, zoom, bearing and pitch | `#50.4501,30.5234,12z,45b,30p` |
| Leaflet bounds, northwest × southeast | `#50.50,30.40x50.40,30.65` |
| Mapbox bounds, northeast × southwest | `#50.50,30.65x50.40,30.40` |

Each coordinate pair is written as `latitude,longitude`. The literal letter `x` separates opposite corners. Mapbox can append bearing (`b`) and pitch (`p`) in degrees to either format. Zero bearing and pitch are omitted.

Use center and zoom to retain the zoom level. Use bounds to fit a geographic area into a differently sized container. The two engines encode different corners, so keep their saved bounds separate.

### Sharing the hash with FormSaver

The format was designed to work with [FormSaver](https://github.com/utilmind/form-saver/). Together they let a single link reopen a map search with both the map position and the form fields restored.

1. **map-track-pos** updates the first segment and preserves the suffix starting with the first `&`.
2. **FormSaver** preserves the first segment when it updates the form fields that follow.

For example, zooming in one level keeps both filters intact.

```text
Before  #50.4501,30.5234,12z&category=cafes&open=now
After   #50.4501,30.5234,13z&category=cafes&open=now
```

FormSaver is optional. Any application can use this convention. Reserve the first segment for the map, even if it starts out empty.

## How restoration works

With both sources enabled, the plugin selects a source when you call `restoreViewport()`.

1. A position saved in the last **five seconds** takes priority, even over a link with coordinates. This covers a quick reload while the address bar still shows the previous view.
2. Otherwise, a nonempty URL hash takes priority.
3. If the hash is empty or disabled, the plugin reads the stored position.
4. If the selected value cannot be parsed, the plugin uses the supplied default. An invalid hash does not trigger a second attempt with older storage.

Storage entries contain the serialized view followed by `|` and a timestamp in milliseconds. If the browser blocks storage, URL tracking can still work. To always give shared links priority over recent local changes, disable storage with `storageKey: false`.

Tracking skips containers with zero width and avoids writing an unchanged view. URL updates preserve `history.state` and use `history.replaceState()`, so panning does not add a browser history entry for every move.

## API reference

### Leaflet

| Method or property | Description |
| --- | --- |
| `map.restoreViewport(defaultView, options)` | Restores the view and returns the map for chaining. Accepts `[lat, lng, zoom]`, `{ lat, lng, zoom }`, `{ center, zoom }`, a pair of corners or `L.LatLngBounds`. Passes options to `setView()` or `fitBounds()`. |
| `map.getViewportInfo(needBounds)` | Returns the current center, latitude, longitude and zoom. Pass `true` to include bounds. |
| `map._viewRestored` | `'hash'`, `'storage'` or `false` after initialization. |
| `map.isVisible()` | Checks whether the container has a positive width. |
| `map.latLngToStr(latLng, numClass)` | Formats coordinates with compass directions and an optional CSS class for the numbers. |

### Mapbox GL JS

All functions below are available on `mapboxgl`.

| Function | Description |
| --- | --- |
| `restoreViewport(defaultView, isCenterZoom, storageKey, noHashline)` | Returns the recovered view or the supplied default. |
| `trackViewport(map, isCenterZoom, storageKey, noHashline)` | Saves the current view once. Call it from your event handlers. |
| `getViewportInfo(map, needBounds)` | Reads the camera. Pass `true` for bounds or `-1` to include bounds without rotation or tilt. |
| `getViewportInfo(hash)` | Parses a viewport string with or without the leading `#`. |
| `applyViewport(map, view, options)` | Applies a view object or string to an existing map. For bounds, wait until the container is visible and sized. |
| `getStraightBounds(map)` | Temporarily resets bearing and pitch to measure the bounds, then restores them. This can trigger map events. |
| `latLngToStr(latLng, numClass)` | Formats a `{ lat, lng }` object or a `[lat, lng]` pair with compass directions. |

For either engine, call `getViewportInfo(map).toString()` on the Mapbox helper or `map.getViewportInfo().toString()` on Leaflet to get the center and zoom string without the leading `#`.

## Local tests

Use Node.js 24.15 or later for development. Run these commands from the repository root.

```sh
npm ci
npm test
npm run size
```

Edit the [TypeScript core](./src/map-track-pos.ts), [browser entry](./src/browser.ts) and [optional React hook](./src/react.ts). All three target ES2020. TypeScript is only needed for development.

- `npm run typecheck` checks the source without writing files.
- `npm run build` generates the package in `dist/`, including the readable ES modules (`map-track-pos.src.js` and `react.js`), their declarations and the minified classic script (`map-track-pos.js`). The [demo](#interactive-demo) uses the classic script. Generated files are excluded from Git.
- `npm test` rebuilds and tests the classic script and ES modules. It also runs Leaflet 1.9.4 and 2.0.0-beta.6 in jsdom without loading tiles, and checks React server rendering, Strict Mode and cleanup. Run `node --test` for just the core tests against the existing builds.
- `npm run size` rebuilds and reports the size of the classic script in bytes and KiB, both uncompressed and compressed with gzip and Brotli. Actual transfer sizes depend on server settings.

Run `npm run pack:release` from the repository root to rebuild, run all tests and pack `dist/` into `map-track-pos-1.1.0.tgz`. Install that archive in another application with `npm install /path/to/map-track-pos-1.1.0.tgz`.

The repository root is private. Use the tested archive for publication. Files in `dist/` appear at the package root, so the CDN URL ends in `/map-track-pos.js` without a `/dist/` segment.

## Known limitations

- The plugin reads the hash on restoration. It does not listen for later `hashchange` events.

## Author

[Oleksii Kuznietsov (utilmind)](https://github.com/utilmind) started developing the module in 2019 and used it that year in pasfotocabine. In November 2020, he published it on GitHub as a reusable plugin for Leaflet and Mapbox GL JS.

[Version 1.0.0](https://github.com/utilmind/map-track-pos/tree/c47e11efedb5d1eecbea9731b963fef3c5f9acbc) preserves the last native ES5 implementation. See the [readable ES5 source](https://github.com/utilmind/map-track-pos/blob/c47e11efedb5d1eecbea9731b963fef3c5f9acbc/map-track-pos.src.js) and [historical release notes](./CHANGELOG.md#100--final-es5-snapshot).

## License

[MIT](./LICENSE) © 2019–2026 Oleksii Kuznietsov
