# Changelog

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
