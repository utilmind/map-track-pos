# map-track-pos

[![npm version](https://img.shields.io/npm/v/map-track-pos)](https://www.npmjs.com/package/map-track-pos)
[![jsDelivr hits per month](https://data.jsdelivr.com/v1/package/npm/map-track-pos/badge)](https://www.jsdelivr.com/package/npm/map-track-pos)
[![Leaflet 1.9.4 and 2.0.0-beta.6](https://img.shields.io/badge/Leaflet-1.9.4%20%7C%202.0.0--beta.6-199900)](#requirements)
[![MapLibre GL JS 6.23.1](https://img.shields.io/badge/MapLibre%20GL%20JS-6.23.1-285daa)](#maplibre-gl-js)
[![Gzip 3.25 KiB](https://img.shields.io/badge/gzip-3.25%20KiB-00765f)](#development)
[![MIT license](https://img.shields.io/badge/license-MIT-00765f)](./LICENSE)

**Save and restore the last map view using `localStorage`, the URL hash, or both.** Works with Leaflet, MapLibre GL JS and Mapbox GL JS.

[Live demo](https://map-track-pos.utilmind.com/) · [Installation](#installation) · [Quick start](#quick-start) · [API reference](#api-reference) · [Changelog](./CHANGELOG.md)

- Remember where a visitor left off across browser sessions.
- Share a center and zoom level or fit a saved area to a different screen.
- Keep search filters and other application data in the same URL hash.
- Use ES modules, a classic script or the optional React hook. TypeScript declarations are included.

## Live demo

Try [Leaflet 2](https://map-track-pos.utilmind.com/?engine=leaflet2), [Leaflet 1](https://map-track-pos.utilmind.com/?engine=leaflet), [MapLibre GL JS](https://map-track-pos.utilmind.com/?engine=maplibre) or [Mapbox GL JS](https://map-track-pos.utilmind.com/?engine=mapbox). Pan the map, switch tabs to compare the same location, then choose **Copy link**.

[Try a rotated view of Kyiv](https://map-track-pos.utilmind.com/?engine=leaflet2&rotate=1#50.45,30.52,12z,45b,25p). Drag the compass horizontally to rotate or vertically to tilt, then switch tabs to compare the same view across all four engines. **Enable rotation** applies to both Leaflet tabs and loads [leaflet-rotate](https://github.com/Raruto/leaflet-rotate) and the [adapter](#leaflet-rotation) on demand.

The demo remembers your toolbar settings in this browser. To share them along with the map view, turn on **Include filters to #hash** before choosing **Copy link**.

All four tabs share one saved view (`map-track-pos.demo.pos`). Uncheck **Show #hash** to hide coordinates from the URL. The active map still saves its position. Reopen the demo without a hash to restore it, or open a shared link to override it.

## Installation

```sh
npm install map-track-pos
```

With pnpm, run `pnpm add map-track-pos`. Supply your own map library and its CSS.

### CDN

For a classic script, load your map library and its CSS first, then add the plugin.

```html
<script src="https://cdn.jsdelivr.net/npm/map-track-pos@1.3.0/map-track-pos.js"></script>
```

The script exposes `window.MapTrackPos` and registers helpers on `window.L` and `window.mapboxgl` when present. It leaves `window.maplibregl` untouched. For native browser imports, use [map-track-pos.src.js](https://cdn.jsdelivr.net/npm/map-track-pos@1.3.0/map-track-pos.src.js).

### Requirements

Use an ES2020 browser. The demo uses Leaflet 1.9.4, Leaflet 2.0.0-beta.6, MapLibre GL JS 6.23.1 and Mapbox GL JS 1.13.3. Both GL engines require WebGL. React is optional.

## Quick start

### JavaScript and TypeScript

Pass an existing Leaflet, MapLibre GL JS or Mapbox GL JS map with an initial view.

```js
import { bindViewport } from 'map-track-pos'

const dispose = bindViewport(map)
```

This restores a saved view and tracks changes on `moveend` and `beforeunload`. Call `dispose()` to stop tracking. Removing the map also detaches the listeners. With a classic script, use `MapTrackPos.bindViewport(map)`.

By default, the plugin saves to both the URL and `localStorage`. Choose one alternative if needed.

| Goal | Replace the call above with |
| --- | --- |
| Remember the view locally and leave the URL alone | `bindViewport(map, { noHashline: true })` |
| Share the view without saving it locally | `bindViewport(map, { storageKey: false })` |
| Save the visible bounds to both destinations | `bindViewport(map, { isCenterZoom: false })` |

Use one tracker per map. If several maps share a page, give each a distinct `storageKey` and let only one use the URL hash. See [Storage and restoration](#storage-and-restoration) for which view wins on reload.

### React

Pass the native map instance as a prop or state value. It can be `null` while loading.

```jsx
'use client'

import { useMapTrackPos } from 'map-track-pos/react'

export function ViewportTracker({ map }) {
    useMapTrackPos(map, { storageKey: 'city-map' })
    return null
}
```

The hook requires React 16.8+ and handles cleanup. In a React Leaflet child, get the map with `useMap()`. If your app controls the initial view, pass `restore: false`.

## Tracking modes

| Mode | What the link preserves | Try it |
| --- | --- | --- |
| Center + zoom (default) | The same center and zoom level, even if less fits on a smaller screen | [Kyiv at zoom 12](https://map-track-pos.utilmind.com/?engine=leaflet2#50.4501,30.5234,12z) |
| Bounds | The entire saved area, with zoom adjusted to fit the screen | [Kyiv within bounds](https://map-track-pos.utilmind.com/?engine=leaflet2#50.183273282208,30.242621740935x50.654105621433,30.770688794673) |

Both formats are recognized on restore. The selected mode determines what gets saved next.

## Configuration

`bindViewport`, `useMapTrackPos` and Leaflet’s `map.restoreViewport` accept the first three options below.

| Option | Default | Effect |
| --- | --- | --- |
| `isCenterZoom` | `true` | Set to `false` to save bounds. |
| `storageKey` | `'map-pos'` | Set a custom key or pass `false` to disable local storage. |
| `noHashline` | `false` | Set to `true` to skip both reading and writing the URL hash. |
| `restore` | `true` | Set to `false` to keep the initial view when attaching `bindViewport` or the React hook. |
| `track` | `true` | Set to `false` on the first Leaflet `restoreViewport` call to restore once without attaching listeners. |

The [GL helpers](#gl-helpers) take the first three settings as positional arguments. The [manual GL API](#manual-tracking-for-maplibre-and-mapbox) uses `mode` and `syncHash` instead.

## Integration examples

### Leaflet 2

For a standalone page, load both ES modules directly. This example uses `bindViewport`, so no global registration is needed.

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@2.0.0-beta.6/dist/leaflet.css">
<div id="map" style="height: 400px"></div>
<script type="module">
    import { LeafletMap, TileLayer } from 'https://cdn.jsdelivr.net/npm/leaflet@2.0.0-beta.6/dist/leaflet.js'
    import { bindViewport } from 'https://cdn.jsdelivr.net/npm/map-track-pos@1.3.0/map-track-pos.src.js'

    const map = new LeafletMap('map').setView([50.4501, 30.5234], 12)
    bindViewport(map, { storageKey: 'city-map' })

    new TileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map)
</script>
```

To use `map.restoreViewport` with Leaflet 2 modules, import the Leaflet namespace and call `installLeaflet(Leaflet)` before creating maps. With `leaflet-global.js` and the [classic plugin](#cdn), use `new L.LeafletMap('map')`.

### Leaflet 1

After loading Leaflet and the [classic plugin](#cdn), replace your initial `setView` call with `restoreViewport`. Supply a fallback latitude, longitude and zoom.

```js
const map = L.map('map').restoreViewport([50.4501, 30.5234, 12], {
    storageKey: 'city-map'
})
```

Add your tile layer as usual. The first call starts tracking automatically. Later calls do not replace the original handlers. `map.remove()` detaches them.

### Leaflet rotation

The optional adapter saves and restores bearing and pitch on Leaflet 1 and 2. [leaflet-rotate](https://github.com/Raruto/leaflet-rotate) supplies the rotation controls. Use matching versions of the map-track-pos core and adapter.

For classic scripts, load Leaflet and its CSS first, then load these files in order.

```html
<script src="https://cdn.jsdelivr.net/npm/leaflet-rotate@0.6.2/dist/leaflet-rotate.js"></script>
<script src="https://cdn.jsdelivr.net/npm/map-track-pos@1.3.0/map-track-pos.js"></script>
<script src="https://cdn.jsdelivr.net/npm/map-track-pos@1.3.0/map-track-pos.leaflet-rotate.js"></script>
<script>
    const MapClass = L.LeafletMap || L.Map
    const map = new MapClass('map', { rotate: true })
    map.restoreViewport([50.45, 30.52, 12])
</script>
```

For ES modules, load Leaflet and leaflet-rotate as global scripts, then import the core and adapter from npm. Register the adapter on the same Leaflet namespace that leaflet-rotate extended.

```js
import { bindViewport } from 'map-track-pos'
import { installLeafletRotate } from 'map-track-pos/leaflet-rotate'

installLeafletRotate(window.L)
const MapClass = window.L.LeafletMap || window.L.Map
const map = new MapClass('map', { rotate: true }).setView([50.45, 30.52], 12)
const dispose = bindViewport(map)
```

The adapter uses the GL camera heading in URLs, storage and `getViewportInfo()`. For example, `45b` corresponds to `map.getBearing()` of 315° in leaflet-rotate and 45° in MapLibre or Mapbox. Pitch stays the same.

With React, register the adapter on the client before calling `useMapTrackPos`. Use one tracker per map. The adapter listens for `rotate` and `pitch` and saves after a 100 ms pause. Maps without `rotate: true` keep their usual behavior.

### MapLibre GL JS

Leave MapLibre’s built-in `hash` option off so only one tracker updates the URL. Given a map container and a MapLibre style, you can restore and track bounds like this.

```js
import { Map } from 'maplibre-gl'
import { bindViewport } from 'map-track-pos'

const map = new Map({
    container: 'map',
    style,
    center: [30.5234, 50.4501],
    zoom: 11
})

const dispose = bindViewport(map, {
    storageKey: 'city-map-maplibre',
    isCenterZoom: false
})
```

In React, pass the native MapLibre map to [`useMapTrackPos`](#react) instead. To parse a link and apply it once without attaching a tracker, use the [GL helpers](#gl-helpers).

```js
import { LngLatBounds } from 'maplibre-gl'
import { createGLHelpers } from 'map-track-pos'

const gl = createGLHelpers({ LngLatBounds })
const view = gl.getViewportInfo('#50.50,30.65x50.40,30.40')
if (view) {
    gl.applyViewport(map, view)
}
```

You can also pass the entire module, for example `createGLHelpers(maplibregl)` or `createGLHelpers(mapboxgl)`. Each call returns independent helpers and leaves the module untouched. With the [classic script](#cdn), call `MapTrackPos.createGLHelpers(maplibregl)`.

### Mapbox GL JS

With the [classic plugin](#cdn), restore the camera before creating the map. Leave Mapbox’s built-in `hash` option disabled so only one writer updates the URL.

```js
mapboxgl.accessToken = 'YOUR_PUBLIC_MAPBOX_TOKEN'

const key = 'city-map-mapbox'
const camera = mapboxgl.restoreViewport({
    center: [30.5234, 50.4501],
    zoom: 12
}, true, key)

const map = new mapboxgl.Map({
    container: 'map',
    style: 'mapbox://styles/mapbox/streets-v12',
    ...camera
})

map.on('moveend', () => mapboxgl.trackViewport(map, true, key))
```

<a id="mapbox-with-an-existing-map-lifecycle"></a>

### Manual tracking for MapLibre and Mapbox

If your app already handles `moveend`, restore the camera before creating the map and save the view in your handler. Neither helper attaches listeners. Use your engine’s `Map` constructor and style.

```js
import { restoreMapViewport, trackMapViewport } from 'map-track-pos'

const options = { storageKey: 'city-map-gl', mode: 'bounds' }
const camera = restoreMapViewport({ center: [30.5234, 50.4501], zoom: 12 }, options)
const map = new maplibregl.Map({ container: 'map', style, ...camera })

map.on('moveend', () => trackMapViewport(map, options))
```

For Mapbox, use `new mapboxgl.Map(...)`. Both engines expect `[longitude, latitude]` for the center. Choose `'bounds'` or `'center-zoom'` (default). In TypeScript, type `options` as `MapViewportOptions` from `map-track-pos`. Set `syncHash: false` for storage only.

## URL hash format

Every pair in the URL is `latitude,longitude`. The letter `x` separates opposite corners.

| View | Example |
| --- | --- |
| Center and zoom | `#50.4501,30.5234,12z` |
| Bearing and pitch (GL or Leaflet with the rotation adapter) | `#50.4501,30.5234,12z,45b,30p` |
| Leaflet bounds (NW × SE) | `#50.50,30.40x50.40,30.65` |
| MapLibre or Mapbox bounds (NE × SW) | `#50.50,30.65x50.40,30.40` |

MapLibre, Mapbox and the Leaflet rotation adapter append nonzero bearing (`b`) and pitch (`p`) in degrees. When sharing a storage key with Leaflet, remember which engine saved the view. The demo adjusts the zoom by one level and normalizes the corners when switching between Leaflet and GL.

The [optional Leaflet adapter](#leaflet-rotation) uses the same `b` and `p` suffixes. It stores northwest and southeast corners for a flat, north-up view, fits those bounds before restoring orientation, and treats missing angles as zero.

The plugin reads the hash on restore and does not listen for later `hashchange` events. Updates use `history.replaceState()`, preserving `history.state` without adding a history entry for every move.

### Sharing the URL hash with other plugins

The map owns the first segment. Everything from the first `&` onward stays intact when you pan or zoom.

```text
Before  #50.4501,30.5234,12z&category=cafes&open=now
After   #50.4501,30.5234,13z&category=cafes&open=now
```

### Sharing map filters with FormSaver

[FormSaver](https://github.com/utilmind/form-saver) is a companion library that saves form values in `localStorage` and restores them when you return to the page. It can also read and write form values in the URL hash so you can share a prefilled form with a link.

In the example above, FormSaver can update `category` and `open` while preserving the map coordinates. Opening the link restores both the map view and the selected filters. The [live demo](#live-demo) uses FormSaver for its toolbar, but map-track-pos works without it.

All three FormSaver packages share a TypeScript core and are available separately on npm for [React](https://www.npmjs.com/package/form-saver-react), [jQuery](https://www.npmjs.com/package/form-saver-jquery) and [Vanilla JS](https://www.npmjs.com/package/form-saver-vanilla).

## Storage and restoration

When both sources are enabled, the plugin checks them in this order.

1. A view saved in the last **five seconds** takes priority, even over a shared link. This handles quick reloads.
2. Otherwise, a nonempty URL hash takes priority.
3. If the hash is empty, the plugin uses the stored view.

If the selected value is invalid, the map keeps its initial view or uses the supplied fallback. `restoreMapViewport` also tries the other enabled source before falling back. For links that always take priority, use `storageKey: false`.

Stored values contain the serialized view, a `|` separator and a timestamp in milliseconds. Tracking skips unchanged views and zero-width containers. URL tracking still works if the browser blocks storage.

## API reference

### ES modules and React

Import from `map-track-pos` unless indicated. Imports are safe on the server. Bind maps on the client. TypeScript declarations cover the exports without modifying third-party types.

| Export | Purpose |
| --- | --- |
| `bindViewport(map, options)` | Restore and track an existing map. Returns a cleanup function. |
| `restoreMapViewport(defaultView, options)` | Return initial MapLibre or Mapbox camera options before construction. |
| `trackMapViewport(map, options)` | Save the current view once from your own handler. |
| `installLeaflet(Leaflet)` | Register the Leaflet methods below. |
| `createGLHelpers(library)` | Return [GL helpers](#gl-helpers) for MapLibre or Mapbox without modifying the library. |
| `installMapbox(mapboxgl)` | Register the Mapbox helpers on the mutable default export. |
| `useMapTrackPos(map, options)` | React hook from `map-track-pos/react`. Cleans up when the map or settings change or the component unmounts. |

### Leaflet methods

| Method or property | Purpose |
| --- | --- |
| `map.restoreViewport(defaultView, options)` | Restore and return the map. Accepts `[lat, lng, zoom]`, `{ lat, lng, zoom }`, `{ center, zoom }`, two corners or a Leaflet bounds object. Forwards options to `setView` or `fitBounds`. |
| `map.isViewportRestored` | Reports `'hash'`, `'storage'` or `false`. The older `map._viewRestored` has the same value. |
| `map.getViewportInfo(needBounds)` | Read the center and zoom. Pass `true` to include bounds. |
| `map.isVisible()` | Check for positive container width. |
| `map.latLngToStr(latLng, numClass)` | Format compass coordinates with an optional CSS class for the numbers. |

Existing apps can keep using `map.restoreViewport(center, zoom, options)` and the `storageName` alias for `storageKey`. See the [upgrade notes](./CHANGELOG.md).

<a id="mapbox-helpers"></a>

### GL helpers

These functions are available on the object returned by `createGLHelpers()` and on `mapboxgl` after classic registration. TypeScript infers the library's bounds type in `GLHelpers` and `GLView`.

| Function | Purpose |
| --- | --- |
| `restoreViewport(defaultView, isCenterZoom, storageKey, noHashline)` | Return the saved camera or the fallback. |
| `trackViewport(map, isCenterZoom, storageKey, noHashline)` | Save the current camera once. |
| `getViewportInfo(map, needBounds)` | Pass `true` for bounds or `-1` to include unrotated bounds. |
| `getViewportInfo(hash)` | Parse a viewport string with or without `#`. |
| `applyViewport(map, view, options)` | Apply a view or string to a visible, sized map. |
| `getStraightBounds(map)` | Calculate north-up, untilted bounds for a flat Web Mercator map without moving the camera or firing map events. For other reported projections or an unmeasurable canvas, return the current bounds. |
| `latLngToStr(latLng, numClass)` | Format a `{ lat, lng }` object or `[lat, lng]` pair with compass directions. |

Call `.toString()` on the result of `map.getViewportInfo()` (Leaflet) or `gl.getViewportInfo(map)` (MapLibre or Mapbox) for the center and zoom without `#`. For bounds, request them first and call `.toString(false)`.

<a id="local-tests"></a>

## Development

See [CONTRIBUTING.md](https://github.com/utilmind/map-track-pos/blob/v1.3.0/CONTRIBUTING.md) for setup, local tests, the demo build and release instructions. Run `npm run test:maplibre` for the MapLibre integration or `npm run test:demo` for browser tests of the demo.

## Author

[Oleksii Kuznietsov (utilmind)](https://github.com/utilmind) started developing the module in 2019 and used it in pasfotocabine.be[^pasfotocabine]. In November 2020, he started reusing this plugin in other applications with Leaflet.js and Mapbox GL, then published it on GitHub.

[Version 1.0.0](https://github.com/utilmind/map-track-pos/tree/c47e11efedb5d1eecbea9731b963fef3c5f9acbc) preserves the last native ES5 implementation. See the [readable ES5 source](https://github.com/utilmind/map-track-pos/blob/c47e11efedb5d1eecbea9731b963fef3c5f9acbc/map-track-pos.src.js) and [historical release notes](./CHANGELOG.md#100--final-es5-snapshot).

## License

[MIT](./LICENSE) © 2019–2026 Oleksii Kuznietsov

[^pasfotocabine]: **pasfotocabine.be** was an online service for locating photo booths across Europe. The website is no longer active. Mobile apps that turn selfies into printable ID photos have since become a convenient alternative to traditional photo booths.
