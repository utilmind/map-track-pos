/*!
 * map-track-pos 1.2.0 | https://github.com/utilmind/map-track-pos
 * Copyright (c) 2019-2026 Oleksii Kuznietsov | MIT License
 */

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

type Point = [number, number]
type Corners = [Point, Point]
type LatLng = { lat: number, lng: number }
type StorageKey = string | boolean
type BoundsConstructor<B extends GLBounds = GLBounds> = new (bounds: Corners) => B

export interface GLBounds {
    toArray?(): number[][]

    getSouthWest(): LatLng

    getNorthEast(): LatLng
}

interface LeafletBounds {
    getNorthWest(): LatLng

    getSouthEast(): LatLng
}

interface BaseMap {
    getCenter(): LatLng

    getZoom(): number

    getContainer(): { offsetWidth: number }

    on(event: 'moveend' | 'unload' | 'remove', listener: () => void): unknown

    off(event: 'moveend' | 'unload' | 'remove', listener: () => void): unknown

    fitBounds(bounds: Corners, options: { animate: boolean }): unknown
}

interface LeafletMap extends BaseMap {
    getPitch?: never

    getBounds(): LeafletBounds

    setView(center: Point, zoom: number, options: { animate: boolean }): unknown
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

export type ViewportMap = LeafletMap | GLMap

/** GL view with bounds from the selected library. */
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
    slatSW?: number
    slngSW?: number
    slatNE?: number
    slngNE?: number

    toString(isCenterZoom?: boolean): string | undefined
}

// Leaflet.js corners (NW+SE unlike SW+NE used in Mapbox/MapLibre)
interface ViewInfo extends GLView<Corners | LeafletBounds | GLBounds | null> {
    latNW?: number
    lngNW?: number
    latSE?: number
    lngSE?: number
}

interface TrackingState {
    _lastViewport?: ViewInfo
    _lastVStr?: string
}

type LeafletDefault = LeafletBounds | Corners | [number, number, number?]
    | (LatLng & { zoom?: number }) | { center: unknown, zoom?: number }

interface ClassicOptions extends ViewportOptions {
    storageName?: StorageKey
    track?: boolean
    animate?: boolean | number
}

interface ClassicLeafletMap extends LeafletMap, TrackingState {
    _mapTrackPosHandler?: () => void
    _viewRestored?: string | false
    isViewportRestored: string | false

    once(event: 'unload', listener: () => void): unknown

    fitBounds(bounds: unknown, options: ClassicOptions): this

    setView(center: unknown, zoom: number, options: ClassicOptions): this
}

type LeafletNamespace = { Map: unknown } | { LeafletMap: unknown }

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

    latLngToStr: typeof latLngToStr
}

const defStorageKey = 'map-pos'
const defIsCenterZoom = true
const hashDelimiter = '&'
// A quick reload can leave the URL one move behind the stored view.
const storagePriorityMs = 5000

// Hidden map tabs must not overwrite the visible map's position.
function isVisible(el: { offsetWidth: number } | null) {
    return !!el && el.offsetWidth > 0
}

function updateHash(hash: string | undefined, noHashline?: boolean) {
    if (hash && !noHashline) {
        // FormSaver and other tools can use the rest of the hash.
        const { hash: current, href } = window.location
        const suffix = current.indexOf(hashDelimiter)
        if (suffix !== -1) {
            hash += current.slice(suffix)
        }

        // Preserve the query and router state without adding a history entry.
        if ('#' + hash !== current) {
            window.history.replaceState(window.history.state, '', href.split('#', 1)[0] + '#' + hash)
        }
    }
}

// Measure a north-up, untilted GL viewport without moving the live camera.
function getStraightBounds(map: GLMap, Bounds?: BoundsConstructor, current = map.getBounds()) {
    if (!current || (!map.getBearing() && !map.getPitch())) {
        return current
    }

    const { clientWidth: width, clientHeight: height } = map.getCanvas?.() ?? {}
    const projection = map.getProjection?.()
    const kind = projection?.name ?? projection?.type
    if (!width || !height || (kind && kind !== 'mercator')) {
        return current
    }

    // GL uses a 512 CSS pixel world at zoom zero. Padding shifts the center
    // within the full canvas, independently of the device pixel ratio.
    const { lat, lng } = map.getCenter()
    const { left = 0, right = 0, top = 0, bottom = 0 } = map.getPadding?.() ?? {}
    const x = (width + left - right) / 2
    const y = (height + top - bottom) / 2
    const scale = 360 / (512 * 2 ** map.getZoom())
    const radians = Math.PI / 180
    const northing = Math.asinh(Math.tan(lat * radians))

    function latitude(offset: number) {
        return Math.atan(Math.sinh(northing + offset * scale * radians)) / radians
    }

    // Keep longitudes continuous across the antimeridian.
    const corners: Corners = [
        [lng - x * scale, latitude(y - height)],
        [lng + (width - x) * scale, latitude(y)]
    ]
    return Bounds ? new Bounds(corners) : corners
}

function boundsArray(bounds: GLBounds | Corners) {
    if (Array.isArray(bounds)) {
        return bounds
    }
    if (bounds.toArray) {
        return bounds.toArray()
    }

    const sw = bounds.getSouthWest()
    const ne = bounds.getNorthEast()
    return [[sw.lng, sw.lat], [ne.lng, ne.lat]]
}

function parseNumber(value: string) {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) {
        return NaN
    }

    const n = Number(value)
    return isFinite(n) ? n : NaN
}

function parseLongitude(value: string, manual?: boolean) {
    const raw = parseNumber(value)
    if (manual && Math.abs(raw) > 180) {
        return ((raw + 180) % 360 + 360) % 360 - 180
    }

    const lng = raw % 360
    if (lng > 180) {
        return lng - 360
    }
    if (lng < -180) {
        return lng + 360
    }

    return lng === 0 ? 0 : lng
}

type ParsedView = ViewInfo & { bounds?: Corners | GLBounds }

// Read the first hash segment. Each coordinate pair is latitude first.
function parseViewport(hash: string, leaflet?: boolean, Bounds?: BoundsConstructor, manual?: boolean): ParsedView | false {
    const segment = hash.split(hashDelimiter, 1)[0]
    const parts = segment.replace(/^#/, '').split(/,|%2c/i)
    const lat = parseNumber(parts[0])
    let view: ParsedView
    let bearing = 0
    let pitch = 0

    if (parts.length < 3 || !isFinite(lat) || Math.abs(lat) > 86) {
        return false
    }

    // The manual GL API accepts older links with pitch before bearing.
    let lastTag = ''
    for (let i = 3; i < parts.length; ++i) {
        const token = parts[i].trim()
        const tag = token.slice(-1).toLowerCase()
        const value = parseNumber(token.slice(0, -1).trim())
        if (!isFinite(value)) {
            return false
        }
        if (!manual && (lastTag === 'p' || lastTag === tag)) {
            return false
        }

        if (tag === 'b') {
            bearing = value
        } else if (tag === 'p') {
            pitch = value
        } else {
            return false
        }
        lastTag = tag
    }

    const pair = parts[1].split('x')
    const lng = parseLongitude(pair[0], manual)
    if (!isFinite(lng)) {
        return false
    }

    if (pair.length === 1) {
        if (!/z$/i.test(parts[2])) {
            return false
        }
        const zoom = parseNumber(parts[2].slice(0, -1))
        if (!isFinite(zoom)) {
            return false
        }
        view = { center: leaflet ? [lat, lng] : [lng, lat], zoom: zoom, lat: lat, lng: lng }
    } else {
        if (pair.length !== 2) {
            return false
        }
        const south = parseNumber(pair[1])
        const oppositeLng = parseLongitude(parts[2], manual)
        if (!isFinite(south) || Math.abs(south) > 86 || !isFinite(oppositeLng)) {
            return false
        }
        // Leaflet uses NW/SE in the hash. GL maps use NE/SW and expect [lng, lat].
        if (leaflet) {
            view = {
                bounds: [[lat, lng], [south, oppositeLng]],
                latNW: lat, lngNW: lng, latSE: south, lngSE: oppositeLng
            }
        } else {
            const bounds: Corners = [[oppositeLng, south], [lng, lat]]
            view = { bounds: Bounds ? new Bounds(bounds) : bounds }
        }
    }

    if (!leaflet) {
        view.bearing = bearing
        view.pitch = pitch
    }
    return view
}

function formatBounds(lat: number, lng?: number, oppositeLat?: number, oppositeLng?: number) {
    if (lng !== undefined && oppositeLat !== undefined && oppositeLng !== undefined) {
        return lat + ',' + lng + 'x' + oppositeLat + ',' + oppositeLng
    }
}

// For a map, pass true for bounds or -1 for unrotated GL bounds.
// For a hash string, the second argument selects Leaflet coordinate order.
function getViewportInfo(
    map: (ViewportMap & TrackingState) | string,
    needBounds?: boolean | number,
    Bounds?: BoundsConstructor,
    manual?: boolean
): ViewInfo | false {
    let view: ViewInfo
    let glMap: GLMap | undefined
    let bounds: GLBounds | Corners | null | undefined

    const isRecover = 'string' === typeof map

    if (isRecover) {
        const isLeaflet = !!needBounds
        const parsed = parseViewport(map, isLeaflet, Bounds, manual)
        if (!parsed) {
            return false
        }
        view = parsed
        if (!isLeaflet) {
            bounds = parsed.bounds
        }
    } else {
        const center = map.getCenter()
        const zoom = map.getZoom()
        const lastView = map._lastViewport

        view = {
            zoom,
            center,
            lat: center.lat,
            lng: center.lng,

            // Resizing a GL container can fire moveend without moving the camera.
            isMoved: lastView && (center.lat !== lastView.lat || center.lng !== lastView.lng || zoom !== lastView.zoom),
        }

        if (map.getPitch !== undefined) {
            glMap = map
            if (needBounds) {
                bounds = view.bounds = map.getBounds()
                if (!bounds) {
                    return false
                }
            }
            view.bearing = map.getBearing()
            view.pitch = map.getPitch()
        } else if (needBounds) {
            const corners = map.getBounds()
            const nw = corners.getNorthWest()
            const se = corners.getSouthEast()

            view.bounds = corners
            view.latNW = nw.lat
            view.lngNW = nw.lng
            view.latSE = se.lat
            view.lngSE = se.lng
        }
    }

    if (bounds) {
        // GL maps return [southwest, northeast], each in longitude-first order.
        let boundsArr = boundsArray(bounds)
        view.latSW = boundsArr[0][1]
        view.lngSW = boundsArr[0][0]
        view.latNE = boundsArr[1][1]
        view.lngNE = boundsArr[1][0]

        if (isRecover || (typeof needBounds === 'number' && needBounds < 0)) {
            if (glMap && (view.bearing || view.pitch)) {
                bounds = getStraightBounds(glMap, Bounds, bounds)
                if (!bounds) {
                    return false
                }
                boundsArr = boundsArray(bounds)
            }

            view.straightBounds = bounds
            view.slatSW = boundsArr[0][1]
            view.slngSW = boundsArr[0][0]
            view.slatNE = boundsArr[1][1]
            view.slngNE = boundsArr[1][0]
        }
    }

    // Return the viewport segment without the leading # or any form fields.
    view.toString = function (isCenterZoom) {
        const viewport = this
        let value: string | undefined
        if ((isCenterZoom || !viewport.bounds) && viewport.lat !== undefined
                && viewport.lng !== undefined && viewport.zoom !== undefined) {
            value = viewport.lat + ',' + viewport.lng + ',' + viewport.zoom + 'z'
        } else if (viewport.latNW !== undefined) {
            value = formatBounds(viewport.latNW, viewport.lngNW, viewport.latSE, viewport.lngSE)
        } else if (viewport.slatNE !== undefined) {
            value = formatBounds(viewport.slatNE, viewport.slngNE, viewport.slatSW, viewport.slngSW)
        } else if (viewport.latNE !== undefined) {
            value = formatBounds(viewport.latNE, viewport.lngNE, viewport.latSW, viewport.lngSW)
        }
        if (!value) {
            return
        }
        if (viewport.bearing) {
            value += ',' + viewport.bearing + 'b'
        }
        if (viewport.pitch) {
            value += ',' + viewport.pitch + 'p'
        }
        return value
    }

    return view
}

function selectStorageKey(storageKey?: StorageKey) {
    return storageKey && 'string' === typeof storageKey ? storageKey : defStorageKey
}

// Call once per moveend. Skip hidden maps.
function trackViewport(
    map: ViewportMap & TrackingState,
    isCenterZoom: boolean = defIsCenterZoom,
    storageKey?: StorageKey,
    noHashline?: boolean,
    state: TrackingState = map
) {
    if (!isVisible(map.getContainer())) {
        return
    }

    const view = getViewportInfo(map, isCenterZoom ? 0 : -1)
    if (!view) {
        return
    }

    const hash = view.toString(isCenterZoom)
    if (!hash) {
        return
    }

    if (hash !== state._lastVStr) {
        updateHash(hash, noHashline)
        if (storageKey === undefined || storageKey) {
            try {
                // The timestamp lets a recent save take precedence during a reload.
                window.localStorage.setItem(selectStorageKey(storageKey), hash + '|' + Date.now())
            } catch {
                // Storage may be blocked or full. URL tracking still works.
            }
        }

        state._lastViewport = view
        state._lastVStr = hash
    }

    return view
}

function readStoredViewport(key?: StorageKey) {
    if (key !== undefined && !key) {
        return null
    }

    try {
        const value = window.localStorage.getItem(selectStorageKey(key))
        if (!value) {
            return null
        }
        const [hash, timestamp] = value.split('|')
        return { hash, recent: parseInt(timestamp, 10) + storagePriorityMs >= Date.now() }
    } catch {
        return null
    }
}

// The classic API uses the default when the preferred source is malformed.
// The manual GL API tries the other source first.
function restoreSavedViewport<T>(
    defViewport: T,
    isCenterZoom?: boolean,
    storageKey?: StorageKey,
    noHashline?: boolean,
    isLeaflet?: boolean,
    Bounds?: BoundsConstructor,
    manual = false
): ViewInfo | T {
    const stored = readStoredViewport(storageKey)
    const hash = noHashline ? '' : window.location.hash
    const sources = stored?.recent || !hash ? ['storage', 'hash'] : ['hash', 'storage']
    for (const source of sources) {
        const value = source === 'hash' ? hash : stored?.hash
        const view = value && getViewportInfo(value, isLeaflet, Bounds, manual)
        if (view) {
            view.restored = source
            if (source === 'storage') {
                updateHash(view.toString(isCenterZoom ?? defIsCenterZoom), noHashline)
            }
            return view
        }
        if (!manual) {
            break
        }
    }
    return defViewport
}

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
    if (!manualStates.has(map)) {
        manualStates.set(map, {})
    }

    trackViewport(map, mode !== 'bounds', storageKey, !syncHash, manualStates.get(map))
}

function latLngToStr(latLng: LatLng | Point, numClass?: string) {
    const array = Array.isArray(latLng)
    const lat = array ? latLng[0] : latLng.lat
    const lng = array ? latLng[1] : latLng.lng

    const start = numClass ? '<span class="' + numClass + '">' : ''
    const end = numClass ? '</span>' : ''

    return start + Math.abs(+lat.toFixed(3)) + end + '°' + (lat > 0 ? 'N' : 'S') + ' / '
        + start + Math.abs(+lng.toFixed(3)) + end + '°' + (lng > 0 ? 'E' : 'W')
}

export function installLeaflet(namespace: LeafletNamespace): void {
    const L = namespace as {
        LeafletMap?: { include(methods: object): void }
        Map: { include(methods: object): void }
        LatLngBounds: new (...args: never[]) => LeafletBounds
    }
    const MapClass = L.LeafletMap || L.Map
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
                defViewport = { center: defViewport, zoom: typeof options === 'number' ? options : undefined }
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

/** Create independent helpers for a MapLibre or Mapbox module, including read-only ES modules. */
export function createGLHelpers<B extends GLBounds>({ LngLatBounds }: {
    LngLatBounds: BoundsConstructor<B>
}): GLHelpers<B> {
    const read = (map: GLMap<B> | string, bounds?: boolean | number) =>
        getViewportInfo(map, bounds, LngLatBounds) as GLView<B> | false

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

// Attach to an existing map without installing methods on its prototype.
// Each subscription owns its last saved value, including after a React remount.
export function bindViewport(map: ViewportMap, options: ViewportOptions = {}): () => void {
    const { isCenterZoom = true, storageKey, noHashline = false, restore = true } = options
    const leaflet = typeof map.getPitch !== 'function'
    const state = {}
    const view = restore && restoreSavedViewport(
        null, isCenterZoom, storageKey, noHashline, leaflet
    ) as MapViewport | null

    if (view) {
        if (view.bounds) {
            map.fitBounds(view.bounds, { animate: false })
            if (!leaflet) {
                map.jumpTo({ bearing: view.bearing, pitch: view.pitch })
            }
        } else if (leaflet) {
            if (view.center && view.zoom !== undefined) {
                map.setView(view.center, view.zoom, { animate: false })
            }
        } else {
            map.jumpTo(view)
        }
    }

    const save = () => trackViewport(map, isCenterZoom, storageKey, noHashline, state)
    const endEvent = leaflet ? 'unload' : 'remove'

    function dispose() {
        map.off('moveend', save)
        map.off(endEvent, dispose)
        window.removeEventListener('beforeunload', save)
    }

    map.on('moveend', save)
    map.on(endEvent, dispose)
    window.addEventListener('beforeunload', save)
    return dispose
}
