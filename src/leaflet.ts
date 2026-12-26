import type {
    BoundsConstructor,
    ClassicLeafletMap,
    ClassicOptions,
    LeafletBounds,
    LeafletDefault,
    LeafletNamespace
} from './types.js'
import {
    getViewportInfo,
    isVisible,
    latLngToStr,
    restoreSavedViewport,
    selectStorageKey,
    trackViewport
} from './helpers.js'

// Leaflet integration
// ===================

export function installLeaflet(namespace: LeafletNamespace): void {
    const L = namespace as {
        LeafletMap?: { include(methods: object): void }
        Map: { include(methods: object): void }
        LatLngBounds: new (...args: never[]) => LeafletBounds
    }
    const MapClass = L.LeafletMap || L.Map

    // Export to L.LeafletMap or L.Map depending on which is available
    MapClass.include({

        // Set after restoration to "hash", "storage" or false for the default view.
        _viewRestored: undefined,
        isViewportRestored: false,

        isVisible(this: ClassicLeafletMap) {
            return isVisible(this.getContainer())
        },

        getViewportInfo(this: ClassicLeafletMap, needBounds?: boolean | number, bounds?: BoundsConstructor) {
            return getViewportInfo(this, needBounds, bounds)
        },

        // Restore a center or bounds and return the map for chaining.
        // Set track to false to manage moveend events in the application.
        restoreViewport(
            this: ClassicLeafletMap,
            defViewport?: LeafletDefault,
            options?: ClassicOptions | number,
            ...legacy: [ClassicOptions?]
        ) {
            // In map-track-pos 1.0, callers passed the zoom as a separate argument.
            if (typeof options === 'number' || legacy.length > 0) {
                defViewport = {
                    center: defViewport,
                    zoom: typeof options === 'number' ? options : undefined,
                }
                options = legacy[0]
            }
            if (!options) {
                options = { animate: 0 }
            }

            const map = this
            const { isCenterZoom, noHashline, storageKey = options.storageName } = options
            const vi = restoreSavedViewport(undefined, isCenterZoom, storageKey, noHashline, true)
            const isRestored = vi?.restored || false

            if (options.track !== false && !map._mapTrackPosHandler
                    && (!noHashline || storageKey || storageKey === undefined)) {

                const trackViewportChanges = () => {
                    trackViewport(map, isCenterZoom, storageKey, noHashline)
                }

                map._mapTrackPosHandler = trackViewportChanges
                map.on('moveend', trackViewportChanges)
                // Capture the current view if the page closes during an animation.
                window.addEventListener('beforeunload', trackViewportChanges)

                map.once('unload', () => {
                    map.off('moveend', trackViewportChanges)
                    window.removeEventListener('beforeunload', trackViewportChanges)
                    delete map._mapTrackPosHandler
                })
            }

            map.isViewportRestored = map._viewRestored = isRestored
            if (vi) {
                try {
                    if (vi.bounds) {
                        return map.fitBounds(vi.bounds, options)
                    }

                    if (vi.center) {
                        return map.setView(vi.center, vi.zoom || 0, options)
                    }
                } catch {
                    // The map rejected the saved view. Try the supplied default below.
                }

                map.isViewportRestored = map._viewRestored = false
                if ('storage' === isRestored) {
                    try {
                        window.localStorage.removeItem(selectStorageKey(storageKey))
                    } catch {
                        // A failed cleanup must not prevent the default view from loading.
                    }
                }
            }

            if (defViewport) {
                try {
                    if (defViewport instanceof L.LatLngBounds
                            || (Array.isArray(defViewport) && defViewport.length === 2 && Array.isArray(defViewport[1]))) {
                        return map.fitBounds(defViewport, options)
                    }

                    if ('center' in defViewport) {
                        if (defViewport.center) {
                            map.setView(defViewport.center, defViewport.zoom || 0, options)
                        }
                    } else if ('lat' in defViewport && 'lng' in defViewport) {
                        map.setView([defViewport.lat, defViewport.lng], defViewport.zoom || 0, options)
                    } else if (Array.isArray(defViewport) && defViewport.length >= 2) {
                        const zoom = defViewport.length === 3 ? defViewport[2] ?? 0 : 0
                        map.setView(defViewport.slice(0, 2), zoom, options)
                    }

                } catch {
                    console.error('Invalid default map bounds', defViewport)
                }
            }

            return map
        },

        latLngToStr

    })

}
