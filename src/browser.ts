import * as MapTrackPos from './map-track-pos.js';

declare const window: {
    MapTrackPos: typeof MapTrackPos;
    L?: { Map: unknown; LeafletMap?: unknown } | { Map?: unknown; LeafletMap: unknown };
    mapboxgl?: { LngLatBounds: unknown };
};

window.MapTrackPos = MapTrackPos;
if (window.L && (window.L.LeafletMap || window.L.Map)) {
    MapTrackPos.installLeaflet(window.L);
}
if (window.mapboxgl) {
    MapTrackPos.installMapbox(window.mapboxgl);
}
