import type { ClassicOptions, LatLng, LeafletBounds, LeafletNamespace, MapViewport, ViewInfo } from './types.js'

interface Pixel {
    divideBy(scale: number): Pixel

    add(offset: Pixel): Pixel

    subtract(offset: Pixel): Pixel
}

interface RotateMap {
    options: { rotate?: boolean }

    getBearing(): number

    getPitch(): number

    setBearing(angle: number): void

    setPitch(angle: number): void

    project(center: LatLng): Pixel

    unproject(point: Pixel): LatLng

    getSize(): Pixel

    fitBounds(bounds: NonNullable<MapViewport['bounds']>, options: ClassicOptions): void

    setView(center: NonNullable<MapViewport['center']>, zoom: number, options: ClassicOptions): void

    on(events: string, handler: () => void): void

    off(events: string, handler: () => void): void
}

type MapClass = { include(methods: object): void, prototype: Partial<RotateMap> }

// Leaflet rotates the map clockwise in [0, 360). GL measures the camera heading.
function heading(map: RotateMap) {
    const angle = map.getBearing()
    return angle > 180 ? 360 - angle : -angle || 0
}

function orient(map: RotateMap, bearing = 0, pitch = 0) {
    if (heading(map) !== bearing) {
        map.setBearing(-bearing)
    }
    if (map.getPitch() !== pitch) {
        map.setPitch(pitch)
    }
}

/** Install after leaflet-rotate on the same Leaflet namespace as the map. */
export function installLeafletRotate(namespace: LeafletNamespace): void {
    const L = namespace as {
        LeafletMap?: MapClass
        Map: MapClass
        LatLngBounds: new (nw: LatLng, se: LatLng) => LeafletBounds
    }
    const MapClass = L.LeafletMap || L.Map
    const proto = MapClass.prototype
    if (!proto.getPitch || !proto.getBearing || !proto.setPitch || !proto.setBearing) {
        throw new Error('Load leaflet-rotate before installing map-track-pos/leaflet-rotate')
    }

    MapClass.include({
        _mtpRead(this: RotateMap, view: ViewInfo, straight: boolean) {
            if (!this.options.rotate) {
                return
            }
            view.bearing = heading(this)
            view.pitch = this.getPitch()
            if (straight && (view.bearing || view.pitch)) {
                // A rotated bounding box grows on every round trip. Use the map's own CRS
                // to measure a flat viewport without changing the camera or firing events.
                const center = this.project(view.center as LatLng)
                const half = this.getSize().divideBy(2)
                return new L.LatLngBounds(this.unproject(center.subtract(half)), this.unproject(center.add(half)))
            }
        },

        _mtpApply(this: RotateMap, view: MapViewport, options: ClassicOptions) {
            if (!this.options.rotate) {
                return false
            }
            if (view.bounds) {
                orient(this)
                this.fitBounds(view.bounds, { ...options, animate: false })
            } else if (view.center) {
                this.setView(view.center, view.zoom ?? 0, options)
            }
            orient(this, view.bearing, view.pitch)
            return true
        },

        _mtpWatch(this: RotateMap, save: () => void) {
            if (!this.options.rotate) {
                return
            }
            // One gesture can emit both events repeatedly without a moveend.
            let timer: number | undefined
            function schedule() {
                window.clearTimeout(timer)
                timer = window.setTimeout(save, 100)
            }

            this.on('rotate pitch', schedule)
            return () => {
                window.clearTimeout(timer)
                this.off('rotate pitch', schedule)
            }
        }
    })
}
