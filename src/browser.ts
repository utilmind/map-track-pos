import type * as MapTrackPos from './map-track-pos.js'
import {
    bindViewport,
    createGLHelpers,
    installLeaflet,
    installMapbox,
    restoreMapViewport,
    trackMapViewport
} from './map-track-pos.js'

declare const window: {
    MapTrackPos: typeof MapTrackPos
    L?: { Map: unknown, LeafletMap?: unknown } | { Map?: unknown, LeafletMap: unknown }
    mapboxgl?: { LngLatBounds: unknown }
}

window.MapTrackPos = Object.freeze({
    bindViewport,
    createGLHelpers,
    installLeaflet,
    installMapbox,
    restoreMapViewport,
    trackMapViewport
})

if (window.L && (window.L.LeafletMap || window.L.Map)) {
    installLeaflet(window.L)
}

if (window.mapboxgl) {
    installMapbox(window.mapboxgl)
}
