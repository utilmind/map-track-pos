// Compile against the package exports consumers receive, including the React entry point.
import * as gl from 'maplibre-gl'
import { bindViewport, createGLHelpers, restoreMapViewport, trackMapViewport } from 'map-track-pos'
import { useMapTrackPos } from 'map-track-pos/react'

export function checkMapLibre(map: gl.Map) {
    const helpers = createGLHelpers(gl)
    const view = helpers.getViewportInfo(map, -1)
    if (view && view.straightBounds) {
        map.fitBounds(view.straightBounds)
    }
    const saved = helpers.restoreViewport(null, false)
    if (saved) {
        helpers.applyViewport(map, saved)
    }
    const camera = restoreMapViewport({ center: [0, 0], zoom: 5 })
    map.jumpTo(camera)
    trackMapViewport(map, { mode: 'bounds' })
    return bindViewport(map)
}

export function useMapLibreTracking(map: gl.Map | null) {
    useMapTrackPos(map)
}
