// Shared coordinates and viewport options
// =======================================

export type Point = [number, number]

export type Corners = [Point, Point]

export type LatLng = { lat: number, lng: number }

export type StorageKey = string | boolean

export interface ViewportOptions {
    /** Defaults to 'map-pos'. Use false to disable localStorage. */
    storageKey?: string | boolean
    /** Defaults to true. Set to false to save bounds. */
    isCenterZoom?: boolean
    /** Disable reads and writes to the URL hash. */
    noHashline?: boolean
    /** Set to false to leave the initial camera to the application. */
    restore?: boolean
}

export interface MapViewport {
    center?: [number, number]
    zoom?: number
    bounds?: [[number, number], [number, number]]
    bearing?: number
    pitch?: number
}

export interface MapViewportOptions {
    storageKey?: string | boolean
    mode?: 'bounds' | 'center-zoom'
    syncHash?: boolean
}


// Shared map and tracking state
// =============================

interface BaseMap {
    getCenter(): LatLng

    getZoom(): number

    getContainer(): { offsetWidth: number }

    on(event: 'moveend' | 'unload' | 'remove', listener: () => void): unknown

    off(event: 'moveend' | 'unload' | 'remove', listener: () => void): unknown

    fitBounds(bounds: Corners, options: { animate: boolean }): unknown
}

export type ViewportMap = LeafletMap | GLMap

// Leaflet.js corners (NW+SE unlike SW+NE used in Mapbox/MapLibre)
export interface ViewInfo extends GLView<Corners | LeafletBounds | GLBounds | null> {
    latNW?: number
    lngNW?: number
    latSE?: number
    lngSE?: number
}

export type ParsedView = ViewInfo & { bounds?: Corners | GLBounds }

export interface TrackingState {
    _lastViewport?: ViewInfo
    _lastVStr?: string
}


// Leaflet.js
// ==========

export interface LeafletBounds {
    getNorthWest(): LatLng

    getSouthEast(): LatLng
}

export interface LeafletMap extends BaseMap {
    _mtpStop?: () => void

    // Optional hooks installed by the leaflet-rotate entry point.
    _mtpRead?(view: ViewInfo, straight: boolean): LeafletBounds | undefined

    _mtpApply?(view: MapViewport, options: ClassicOptions): boolean

    _mtpWatch?(save: () => void): (() => void) | undefined

    getBounds(): LeafletBounds

    setView(center: Point, zoom: number, options: { animate: boolean }): unknown
}

export type LeafletDefault = LeafletBounds | Corners | [number, number, number?]
    | (LatLng & { zoom?: number }) | { center: unknown, zoom?: number }

export interface ClassicOptions extends ViewportOptions {
    storageName?: StorageKey
    track?: boolean
    animate?: boolean | number
}

export interface ClassicLeafletMap extends LeafletMap, TrackingState {
    _viewRestored?: string | false
    isViewportRestored: string | false

    fitBounds(bounds: unknown, options: ClassicOptions): this

    setView(center: unknown, zoom: number, options: ClassicOptions): this
}

export type LeafletNamespace = { Map: unknown } | { LeafletMap: unknown }


// MapLibre GL JS and Mapbox GL JS
// ===============================

export type BoundsConstructor<B extends GLBounds = GLBounds> = new (bounds: Corners) => B

export interface GLBounds {
    toArray?(): number[][]

    getSouthWest(): LatLng

    getNorthEast(): LatLng
}

export interface GLMap<B extends GLBounds | Corners = GLBounds | Corners> extends BaseMap {
    getBounds(): B | null

    getPitch(): number

    getBearing(): number

    setPitch(value: number): unknown

    setBearing(value: number): unknown

    getCanvas?(): { clientWidth: number, clientHeight: number }

    getPadding?(): { left?: number, right?: number, top?: number, bottom?: number }

    getProjection?(): { name?: string, type?: unknown } | undefined

    jumpTo(camera: MapViewport): unknown
}

// Mapbox/MapLibre: GL view with bounds from the selected library. (SW+NE unlike NW+SE used in Leaflet.js)

export interface GLView<B = GLBounds> {
    center?: Point | LatLng
    zoom?: number
    lat?: number
    lng?: number
    bounds?: B
    straightBounds?: B
    bearing?: number
    pitch?: number

    isMoved?: boolean
    restored?: string

    latSW?: number
    lngSW?: number
    latNE?: number
    lngNE?: number
    // straight bounds, w/o bearing and pitch
    slatSW?: number
    slngSW?: number
    slatNE?: number
    slngNE?: number

    toString(isCenterZoom?: boolean): string | undefined
}

interface GLApplyOptions {
    animate?: boolean
    padding?: number
    maxZoom?: number
}

interface GLCamera<B extends GLBounds> {
    cameraForBounds?(bounds: B | Corners, options: GLApplyOptions): object | null | undefined

    fitBounds(bounds: B | Corners, options: GLApplyOptions): unknown

    easeTo(camera: { zoom?: number }): unknown
}

export interface GLHelpers<B extends GLBounds = GLBounds> {
    getViewportInfo(hash: string): GLView<B> | false

    getViewportInfo(map: GLMap<B>, needBounds?: boolean | number): GLView<B> | false

    getStraightBounds(map: GLMap<B>): B | null

    restoreViewport<T>(fallback: T, isCenterZoom?: boolean, storageKey?: StorageKey, noHashline?: boolean): GLView<B> | T

    trackViewport(map: GLMap, isCenterZoom?: boolean, storageKey?: StorageKey, noHashline?: boolean): void

    applyViewport(
        map: GLCamera<B>,
        view: GLView<B | Corners> | string | false,
        options?: GLApplyOptions
    ): void

    latLngToStr: (latLng: LatLng | Point, numClass?: string) => string
}
