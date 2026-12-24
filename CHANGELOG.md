# Changelog

## 1.1.0 (unreleased)

### Upgrading from 1.0

- Browser and module builds now target ES2020.

- Use [map-track-pos.js](./map-track-pos.js) for classic scripts. It is now minified. Change old `map-track-pos.min.js` URLs to `map-track-pos.js`. The readable build [map-track-pos.src.js](./map-track-pos.src.js) is a native ES module.
- Existing Leaflet calls such as `map.restoreViewport([50, 30], 12, { storageName: 'city' })` still work. The equivalent new form is `map.restoreViewport([50, 30, 12], { storageKey: 'city' })`. If both keys are present, `storageKey` takes precedence.
- Existing center/zoom and bounds links, the default `map-pos` key and timestamped storage entries keep their formats. The parser now rejects malformed fields instead of interpreting them as zero.
- The [interactive demo](https://map-track-pos.utilmind.com/) replaces `demo-leaflet.html` and `demo-mapbox.html`. Update bookmarks to [demo/index.html](./demo/index.html) if you host the examples yourself.

### Added

- Mapbox helpers to restore camera options before construction and save from an existing event handler.
- A standalone `bindViewport(map, options)` API for Leaflet and Mapbox GL JS, with explicit cleanup.
- An optional `useMapTrackPos` hook in `map-track-pos/react`, server-safe imports and TypeScript declarations.
- TypeScript sources, generated declarations and local build and packaging commands. Run `npm run size` to measure the minified, gzip and Brotli sizes of the classic script.
- Leaflet 2 support through `MapTrackPos.installLeaflet(Leaflet)` for ES modules and automatic registration for the global build. Tested with 2.0.0-beta.6 and Leaflet 1.9.4.
- Leaflet and Mapbox GL JS can now share one page and one copy of the plugin.
- Leaflet accepts a default view as a center and zoom, an object, a pair of corners or a `LatLngBounds` instance. Pass `track: false` to restore once without attaching listeners.
- The demo switches between three map engines and both URL formats while preserving the active view and additional hash parameters.
- Local regression tests for the browser build, ES modules and React. See [Local tests](./README.md#local-tests).

### Fixed

- Restoring and saving coordinates on the equator or prime meridian, zoom zero and longitudes spanning multiple world copies.
- URL updates preserve the application's `history.state`.
- Leaflet avoids duplicate tracking handlers and removes them when the map is removed.
- Mapbox retains pitch after an explicit zero bearing and serializes both current and unrotated bounds. Applying a saved view without options disables animation.
- Storage errors no longer cause a custom storage key to be parsed as a viewport.
