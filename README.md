# map-track-pos

[![Leaflet 1.9.4 and 2.0.0-beta.6](https://img.shields.io/badge/Leaflet-1.9.4%20%7C%202.0.0--beta.6-199900)](#requirements)
[![MIT license](https://img.shields.io/badge/license-MIT-00765f)](./LICENSE)

Share a Leaflet or Mapbox GL JS view through the URL hash and restore the last view from `localStorage`.

[Live demo](https://map-track-pos.utilmind.com/) · [Quick start](#quick-start) · [API reference](#api-reference) · [Changelog](./CHANGELOG.md)

Pan or zoom the map, then copy the URL. A visitor opening the link can see the same area, including any search filters saved alongside the map by [FormSaver](#sharing-the-hash-with-formsaver).

```text
https://example.com/map/#50.4501,30.5234,12z&category=cafes
```

The map uses the first part of the hash. Everything from the first `&` onward belongs to the application.

## Interactive demo

Try [Leaflet 2](https://map-track-pos.utilmind.com/?engine=leaflet2), [Leaflet 1](https://map-track-pos.utilmind.com/?engine=leaflet) or [Mapbox GL JS](https://map-track-pos.utilmind.com/?engine=mapbox).

To run [the demo](./demo/index.html) locally, use a web server. From the repository root, run `python -m http.server 8000` and visit [localhost:8000/demo/](http://localhost:8000/demo/).

The demo opens with Leaflet 2.0.0-beta.6. Pan the map, switch to Leaflet 1.9.4 or Mapbox GL JS, then copy the link. The URL selects the active tab with `?engine=leaflet2`, `?engine=leaflet` or `?engine=mapbox`. The demo keeps the same center and ground scale. Leaflet's zoom reads one level higher because the engines use different world sizes at zoom zero. The demo uses URL tracking only, so a shared link always wins over local history.

Select **Center + zoom** to share a fixed zoom level or **Bounds** to fit the saved area on a different screen. The demo detects the format from the first hash segment when you open a link. Switching formats updates the URL without moving the map.

All three tabs use OpenStreetMap raster tiles. The demo uses Mapbox GL JS 1.13.3 with a custom style, so no Mapbox token is required. For static hosting, keep the `demo/` directory next to `map-track-pos.js`.

## Requirements

Use one of the map libraries listed above. The plugin has no other runtime dependencies. The demo was tested in desktop Chrome at desktop and mobile viewport widths. The Leaflet 2 module example requires native ES modules. The Mapbox tab also requires WebGL.

## Quick start

Copy [map-track-pos.js](./map-track-pos.js) or [map-track-pos.min.js](./map-track-pos.min.js) into your project. Use the matching filename in the script tag. For classic scripts, load your map library and its CSS first. The plugin automatically registers with both `window.L` and `window.mapboxgl` when available. For ES modules, register Leaflet explicitly as shown below.

```html
<div id="map" style="height: 400px"></div>
<script src="./map-track-pos.js"></script>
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

Run the following command from the repository root with Node.js 20 or later.

```sh
node --test
```

The tests use Node's built-in test runner and small stand-ins for the browser and map APIs. No install, network access or API token is required. For a rendering check, run the [interactive demo](#interactive-demo) in a browser.

To test the minified build in PowerShell, run the following commands from the same directory.

```powershell
$env:TEST_MINIFIED = '1'
try { node --test } finally { Remove-Item Env:TEST_MINIFIED }
```

To regenerate the minified file with Terser 5.44.1, run `terser map-track-pos.js --compress --mangle --comments some -o map-track-pos.min.js`.

## Known limitations

- The plugin reads the hash on restoration. It does not listen for later `hashchange` events.

## Author

Created by [Oleksii Kuznietsov (utilmind)](https://github.com/utilmind) in 2020 and used in multiple Leaflet and Mapbox GL JS projects.

## License

[MIT](./LICENSE) © 2020–2026 Oleksii Kuznietsov
