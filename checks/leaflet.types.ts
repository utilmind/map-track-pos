import * as L from 'leaflet'
import type { LeafletMap } from 'leaflet'
import { installLeafletRotate } from 'map-track-pos/leaflet-rotate'
import { bindViewport, trackMapViewport } from 'map-track-pos'
import { useMapTrackPos } from 'map-track-pos/react'

interface RotatableMap extends LeafletMap {
    getPitch(): number

    getBearing(): number
}

export function checkLeaflet(map: RotatableMap) {
    installLeafletRotate(L)
    trackMapViewport(map, { mode: 'bounds' })
    return bindViewport(map)
}

export function useLeafletTracking(map: RotatableMap | null) {
    useMapTrackPos(map)
}
