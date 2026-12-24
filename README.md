# map-track-pos 1.0.0

**Historical snapshot · Last native ES5 version**

Share a Leaflet 1 or Mapbox GL JS view through the URL hash and restore the last
view from `localStorage`. This snapshot is preserved for applications that still
use the original browser script.

Oleksii Kuznietsov first used the module in *pasfotocabine* in 2019 and published
it as a reusable plugin on GitHub in November 2020. The ES5 version went on to
serve more than a dozen projects.

## Using this snapshot

Load your map library first, then include [map-track-pos.js](./map-track-pos.js)
once. The script uses the global `L` if present. Otherwise it expects `mapboxgl`.
Each page gets one integration.

```html
<script src="map-track-pos.js"></script>
```

For Leaflet 1, call `restoreViewport` in place of the initial `setView`. The supplied
view is the fallback when no saved position is available.

```js
var map = L.map('map');
map.restoreViewport([50.4501, 30.5234, 12], {
    storageKey: 'city-map',
    isCenterZoom: true
});
```

For Mapbox GL JS, use `mapboxgl.restoreViewport` to read the initial view and
call `mapboxgl.trackViewport` from your map event handlers.

## Archive notes

- [map-track-pos.src.js](./map-track-pos.src.js) contains the readable source.
  Both scripts use ES5 syntax and require no build step. Browser support also
  depends on the map library and browser APIs used by the application.
- The original demo pages use earlier API signatures. Refer to the source for
  the calling conventions of this snapshot.
- See the [1.0.0 changelog](./CHANGELOG.md) for tracking behavior and filename changes.
