import * as MapTrackPos from '../map-track-pos.src.js';

window.MapTrackPos = MapTrackPos;
if (window.L && (window.L.LeafletMap || window.L.Map)) {
    MapTrackPos.installLeaflet(window.L);
}
if (window.mapboxgl) {
    MapTrackPos.installMapbox(window.mapboxgl);
}
