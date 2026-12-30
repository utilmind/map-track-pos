# Changelog

## Unreleased

- The demo loads FormSaver Vanilla Full 0.2.0 from jsDelivr to remember toolbar settings locally. Enable **Include filters to #hash** to share toolbar values alongside map coordinates.

## 1.3.0 — 2026-12-26

### Added

- The optional `map-track-pos/leaflet-rotate` adapter saves and restores bearing and pitch on Leaflet 1 and 2 with either center and zoom or north-up bounds. It uses the same bearing convention as MapLibre and Mapbox. The classic script is `map-track-pos.leaflet-rotate.js`.
- Enable rotation on either Leaflet tab in the demo or use `rotate=1` in a shared link to preserve the viewing direction across all four tabs.

### Fixed

- Leaflet maps now keep Leaflet coordinate order and bounds even when they expose `getPitch()` and `getBearing()`.

## 1.2.1 — 2026-12-26

### Changed

- The classic script exposes the same six functions on a plain `window.MapTrackPos` object. Custom extensions can still add methods. Built-in methods are now writable and configurable.
- View objects share a single `toString` function. Manual tracking reuses the result of each map state lookup.
- Split the TypeScript source into shared helpers and map integrations. Both the classic script and the ES module remain standalone files.

## 1.2.0 — 2026-12-26

### Added

- MapLibre GL JS support for `bindViewport`, the `useMapTrackPos` React hook and the manual `restoreMapViewport` and `trackMapViewport` functions.
- `createGLHelpers(library)` creates independent helpers for MapLibre or Mapbox without modifying the library. Parsed bounds use the supplied library’s `LngLatBounds` class. TypeScript users can import `GLMap`, `GLBounds`, `GLView` and `GLHelpers`.
- A MapLibre GL JS tab between Leaflet 1 and Mapbox GL JS in the demo. Switching between the two GL tabs preserves bearing and pitch.
- Local TypeScript, ES module and WebGL regression tests with MapLibre GL JS 6.23.1. Run `npm run test:maplibre` to check the integration and `npm run test:demo` to test the demo in Chromium.

### Changed

- On flat Web Mercator maps, MapLibre and Mapbox now calculate north-up bounds at zero pitch without moving the camera or firing extra map events. The calculation accounts for canvas size and padding. For other reported projections or an unmeasurable canvas, the plugin uses the current bounds.
- Existing Mapbox registrations, URL formats and stored views remain compatible. MapLibre and Mapbox use the same viewport format.
- The demo selects the initial tab before loading the map. Each engine’s JavaScript and CSS load only when its tab first opens.
- All four demo tabs share one saved view. **Show #hash** controls URL sharing independently of storage. Shared links always take priority in the demo.

### Fixed

- Switching tabs while the first map is loading now restores the requested view and scale instead of opening the default location.
- Toggling **Show #hash** preserves the original bounds of a shared link or city until the map moves.

## 1.1.1 — 2026-12-25

- Reorganized the README around installation, examples and the API reference. Moved development and release instructions to [CONTRIBUTING.md](https://github.com/utilmind/map-track-pos/blob/v1.1.1/CONTRIBUTING.md).
- Added a storage-only mode and city links to the interactive demo. Uncheck **Show #hash** to try saving the map view without coordinates in the URL.
- Simplified URL hash parsing and viewport serialization. The public API, shared links and storage format remain unchanged.
- Added ESLint checks for TypeScript, JavaScript and React Hooks to the local development workflow.

## 1.1.0 — 2026-12-24

### Upgrading from 1.0.0

- Browser and module builds now target ES2020. In a Git checkout, run `npm ci` and `npm run build` to generate `dist/` before using the demo. The npm package serves these files at its root.
- Keep using `map-track-pos.js` for classic scripts. The readable file `map-track-pos.src.js` is now an ES module. If you loaded it with a classic script tag in 1.0.0, switch to `map-track-pos.js` or use a module import.
- Existing Leaflet calls such as `map.restoreViewport([50, 30], 12, { storageName: 'city' })` still work. The equivalent new form is `map.restoreViewport([50, 30, 12], { storageKey: 'city' })`. If both keys are present, `storageKey` takes precedence.
- Existing center/zoom and bounds links, the default `map-pos` key and timestamped storage entries keep their formats. The parser now rejects malformed fields instead of interpreting them as zero.
- The [interactive demo](https://map-track-pos.utilmind.com/) replaces `demo-leaflet.html` and `demo-mapbox.html`. For static hosting, upload the contents of `dist/demo/`. The demo uses the package version in local script and stylesheet URLs.

### Added

- Mapbox helpers to restore camera options before construction and save from an existing event handler.
- A standalone `bindViewport(map, options)` API for Leaflet and Mapbox GL JS, with explicit cleanup.
- An optional `useMapTrackPos` hook in `map-track-pos/react`, server-safe imports and TypeScript declarations.
- TypeScript sources, generated declarations and local build and packaging commands. Run `npm run size` to measure the minified, gzip and Brotli sizes of the classic script.
- Leaflet 2 support through `MapTrackPos.installLeaflet(Leaflet)` for ES modules and automatic registration for the global build. Tested with 2.0.0-beta.6 and Leaflet 1.9.4.
- Leaflet and Mapbox GL JS can now share one page and one copy of the plugin.
- Pass `track: false` to Leaflet’s `restoreViewport()` to restore once without attaching listeners.
- The demo switches between three map engines and both URL formats while preserving the active view and additional hash parameters.
- Optional Leaflet peer dependency for Leaflet 1.9 and 2, including the 2.0 beta. Mapbox-only projects can omit Leaflet.
- Local regression tests for the browser build, ES modules and React, plus integration tests with Leaflet 1.9.4 and 2.0.0-beta.6. The suite runs before publishing from the repository. See [Local tests](./README.md#local-tests).

### Fixed

- Restoring and saving coordinates on the equator or prime meridian, zoom zero and longitudes spanning multiple world copies.
- URL updates preserve the application's `history.state`.
- Leaflet avoids duplicate tracking handlers and removes them when the map is removed.
- Mapbox retains pitch after an explicit zero bearing and serializes both current and unrotated bounds. Applying a saved view without options disables animation.
- Storage errors no longer cause a custom storage key to be parsed as a viewport. Leaflet falls back to the default view even if the browser refuses to delete a rejected saved view.

## 1.0.0 — Final ES5 snapshot

This entry records the last native ES5 implementation of map-track-pos. It preserves
the version used in more than a dozen projects before the move to TypeScript and ES2020.

### Viewport tracking

- Save the map center and zoom or the visible bounds in the first segment of the URL hash.
  Preserve application parameters from the first `&` onward.
- Remember the last view in `localStorage` under `map-pos` or a custom key. Give a view
  saved within the last five seconds priority over the URL during a quick reload.
- Skip updates from maps in zero-width containers so a hidden map cannot overwrite the visible view.

### Browser integrations

- The Leaflet 1 integration adds `restoreViewport()` to the map and tracks changes on `moveend` and `beforeunload`.
- The Mapbox GL JS integration exposes helpers on `mapboxgl` for reading, applying and saving the camera,
  including bearing and pitch.

### Archived files

The readable source is `map-track-pos.src.js`. The minified script previously named
`map-track-pos.min.js` is now `map-track-pos.js`. Existing pages that load the old
minified filename need to update their script URL or keep the old filename when deploying.
