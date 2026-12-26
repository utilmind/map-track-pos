/*! map-track-pos 1.3.0 | (c) github.com/utilmind/map-track-pos | MIT */

import type { MapViewport, MapViewportOptions, TrackingState, ViewportMap, ViewportOptions } from './types.js'
import { isGLMap, restoreSavedViewport, trackViewport, watchViewport } from './helpers.js'
import { applyLeafletView } from './leaflet.js'

export type { GLBounds, GLHelpers, GLMap, GLView, MapViewport, MapViewportOptions, ViewportMap, ViewportOptions } from './types.js'
export { installLeaflet } from './leaflet.js'
export { createGLHelpers, installMapbox } from './gl.js'


// Manual tracking
// ===============

// Read the camera before constructing a GL map. Return only constructor options.
export function restoreMapViewport(
    defaultView: MapViewport, { mode, storageKey, syncHash = true }: MapViewportOptions = {}
): MapViewport {
    if (typeof window === 'undefined') {
        return { ...defaultView }
    }

    const view = restoreSavedViewport(null, mode !== 'bounds', storageKey, !syncHash, false, undefined, true)
    if (!view) {
        return { ...defaultView }
    }

    // Without a bounds constructor the parser always returns coordinate arrays.
    const { center, zoom, bounds, bearing, pitch } = view as MapViewport
    return bounds ? { bounds, bearing, pitch } : { center, zoom, bearing, pitch }
}

const manualStates = new WeakMap<ViewportMap, TrackingState>()

// For applications that already own the moveend listener.
export function trackMapViewport(map: ViewportMap, { mode, storageKey, syncHash = true }: MapViewportOptions = {}): void {
    if (typeof window === 'undefined') {
        return
    }

    let state = manualStates.get(map)
    if (!state) {
        state = {}
        manualStates.set(map, state)
    }

    trackViewport(map, mode !== 'bounds', storageKey, !syncHash, state)
}


// Automatic tracking
// ==================

// Attach to an existing map without installing methods on its prototype.
// Each subscription owns its last saved value, including after a React remount.
export function bindViewport(map: ViewportMap, options: ViewportOptions = {}): () => void {
    const { isCenterZoom = true, storageKey, noHashline = false, restore = true } = options
    const leaflet = !isGLMap(map)
    const state = {}
    const view = restore && restoreSavedViewport(
        null, isCenterZoom, storageKey, noHashline, leaflet
    ) as MapViewport | null

    if (view) {
        if (leaflet) {
            applyLeafletView(map, view, { animate: false })
        } else if (view.bounds) {
            map.fitBounds(view.bounds, { animate: false })
            map.jumpTo({ bearing: view.bearing, pitch: view.pitch })
        } else {
            map.jumpTo(view)
        }
    }

    return watchViewport(map, () => trackViewport(map, isCenterZoom, storageKey, noHashline, state))
}
