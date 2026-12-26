import type { BoundsConstructor, GLBounds, GLHelpers, GLMap, GLView, StorageKey } from './types.js'
import { getStraightBounds, getViewportInfo, latLngToStr, restoreSavedViewport, trackViewport } from './helpers.js'

// MapLibre GL JS and Mapbox GL JS integration
// ===========================================

/** Create independent helpers for a MapLibre or Mapbox module, including read-only ES modules. */
export function createGLHelpers<B extends GLBounds>({ LngLatBounds }: {
    LngLatBounds: BoundsConstructor<B>
}): GLHelpers<B> {
    const read = (map: GLMap<B> | string, bounds?: boolean | number) =>
        getViewportInfo(map, bounds, LngLatBounds) as GLView<B> | false

    // Export to the GLHelpers interface (Mapbox / MapLibre)
    return {
        getViewportInfo: read,
        getStraightBounds: map => getStraightBounds(map, LngLatBounds) as B | null,
        trackViewport,
        latLngToStr,

        restoreViewport<T>(fallback: T, centerZoom?: boolean, key?: StorageKey, noHash?: boolean, leaflet?: boolean) {
            return restoreSavedViewport(fallback, centerZoom, key, noHash, leaflet, LngLatBounds) as GLView<B> | T
        },

        applyViewport(map, view, options = { animate: false }) {
            if (typeof view === 'string') {
                view = read(view)
            }
            if (!view) {
                return
            }

            const camera = { ...options, ...view }
            if (view.bounds) {
                // Parsed bounds are already north-up. Fit them before applying the saved orientation.
                const flat = view.straightBounds === view.bounds && (view.bearing || view.pitch)
                    && map.cameraForBounds?.(view.bounds, options)
                if (flat) {
                    map.easeTo({ ...flat, ...camera })
                } else {
                    map.fitBounds(view.bounds, camera)
                }
            } else if (view.zoom !== undefined) {
                map.easeTo(camera)
            }
        }
    }
}

// Preserve registration on the mutable Mapbox global used by classic scripts.
export function installMapbox(namespace: { LngLatBounds: unknown }): void {
    Object.assign(namespace, createGLHelpers(namespace as { LngLatBounds: BoundsConstructor }))
}
